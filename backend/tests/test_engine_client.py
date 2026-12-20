"""Engine client, subprocess safety and error-mapping tests."""

from __future__ import annotations

import json
import subprocess
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from app.core.errors import (
    AppError,
    EngineProtocolError,
    EngineTimeoutError,
    EngineUnavailableError,
    EngineValidationError,
)
from app.engine.client import EngineClient
from app.main import create_app

SCHEDULE_PAYLOAD = {
    "algorithm": "fcfs",
    "processes": [
        {"id": "P1", "arrival_time": 0, "burst_time": 5},
        {"id": "P2", "arrival_time": 1, "burst_time": 3},
    ],
}


def test_real_engine_health_and_schedule(engine_client):
    health = engine_client.health()
    assert health["available"] is True
    assert health["version"] == "1.0.0"
    assert health["protocol_version"] == 1
    assert "schedule" in health["commands"]

    data = engine_client.execute(
        {
            "command": "schedule",
            "algorithm": "fcfs",
            "processes": SCHEDULE_PAYLOAD["processes"],
        }
    )
    assert data["algorithm"] == "fcfs"
    assert data["metrics"]["average_waiting_time"] == 2.0
    assert len(data["gantt"]) == 2


def test_missing_explicit_engine_path_is_unavailable(tmp_path):
    client = EngineClient(engine_path=str(tmp_path / "missing-engine"))
    health = client.health()
    assert health["available"] is False
    assert health["error"]["code"] == "engine_unavailable"
    with pytest.raises(EngineUnavailableError):
        client.execute({"command": "health"})


def test_request_size_limit_is_enforced_before_subprocess(engine_path):
    client = EngineClient(engine_path=engine_path, max_request_bytes=16)
    with pytest.raises(AppError) as exc_info:
        client.execute({"command": "health"})
    assert exc_info.value.status_code == 413
    assert exc_info.value.code == "request_too_large"


def test_subprocess_is_started_without_a_shell(engine_path, monkeypatch):
    captured = {}

    def fake_run(args, **kwargs):
        captured["args"] = args
        captured["kwargs"] = kwargs
        return subprocess.CompletedProcess(
            args=args,
            returncode=0,
            stdout=json.dumps({"ok": True, "data": {"engine": "minios-engine"}}).encode(),
            stderr=b"",
        )

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path)
    data = client.execute({"command": "health"})
    assert data["engine"] == "minios-engine"
    assert captured["args"] == [engine_path]
    assert captured["kwargs"]["shell"] is False
    assert captured["kwargs"]["timeout"] == 5.0


def test_timeout_is_mapped_to_engine_timeout(engine_path, monkeypatch):
    def fake_run(args, **kwargs):
        raise subprocess.TimeoutExpired(cmd=args, timeout=kwargs.get("timeout"))

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path, timeout=0.5)
    with pytest.raises(EngineTimeoutError) as exc_info:
        client.execute({"command": "health"})
    assert exc_info.value.status_code == 504
    assert exc_info.value.code == "engine_timeout"


def test_invalid_engine_json_is_a_protocol_error(engine_path, monkeypatch):
    def fake_run(args, **kwargs):
        return subprocess.CompletedProcess(args=args, returncode=0, stdout=b"not json", stderr=b"")

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path)
    with pytest.raises(EngineProtocolError) as exc_info:
        client.execute({"command": "health"})
    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "engine_protocol_error"


def test_nonzero_engine_exit_is_a_protocol_error(engine_path, monkeypatch):
    def fake_run(args, **kwargs):
        return subprocess.CompletedProcess(args=args, returncode=1, stdout=b"", stderr=b"boom")

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path)
    with pytest.raises(EngineProtocolError):
        client.execute({"command": "health"})


def test_engine_validation_error_preserves_code_and_message(engine_path, monkeypatch):
    def fake_run(args, **kwargs):
        payload = {"ok": False, "error": {"code": "bad_thing", "message": "Bad thing happened."}}
        return subprocess.CompletedProcess(
            args=args, returncode=0, stdout=json.dumps(payload).encode(), stderr=b""
        )

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path)
    with pytest.raises(EngineValidationError) as exc_info:
        client.execute({"command": "schedule"})
    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "bad_thing"
    assert exc_info.value.message == "Bad thing happened."


def test_success_without_data_is_a_protocol_error(engine_path, monkeypatch):
    def fake_run(args, **kwargs):
        return subprocess.CompletedProcess(
            args=args, returncode=0, stdout=b'{"ok": true}', stderr=b""
        )

    monkeypatch.setattr(subprocess, "run", fake_run)
    client = EngineClient(engine_path=engine_path)
    with pytest.raises(EngineProtocolError):
        client.execute({"command": "health"})


def test_api_returns_503_when_engine_is_unavailable(no_engine_client):
    response = no_engine_client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 503
    body = response.json()
    assert body["error"]["code"] == "engine_unavailable"
    assert "not found" in body["error"]["message"].lower()

    history = no_engine_client.get("/api/simulations").json()
    assert history["total"] == 0
    assert history["items"] == []


def test_api_maps_engine_timeout_to_504(client, app, monkeypatch):
    def fake_execute(payload, timeout=None):
        raise EngineTimeoutError("simulated timeout")

    monkeypatch.setattr(app.state.engine, "execute", fake_execute)
    response = client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 504
    assert response.json()["error"]["code"] == "engine_timeout"
    assert client.get("/api/simulations").json()["total"] == 0


def test_api_maps_engine_protocol_error_to_502(client, app, monkeypatch):
    def fake_execute(payload, timeout=None):
        raise EngineProtocolError("simulated protocol failure")

    monkeypatch.setattr(app.state.engine, "execute", fake_execute)
    response = client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "engine_protocol_error"


def test_api_maps_engine_validation_error_to_422(client, app, monkeypatch):
    def fake_execute(payload, timeout=None):
        raise EngineValidationError("allocation_exceeds_maximum", "Allocation is too large.")

    monkeypatch.setattr(app.state.engine, "execute", fake_execute)
    response = client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "allocation_exceeds_maximum"
    assert body["error"]["message"] == "Allocation is too large."


def test_api_maps_unexpected_error_to_structured_500(app, monkeypatch):
    def fake_execute(payload, timeout=None):
        raise RuntimeError("boom")

    monkeypatch.setattr(app.state.engine, "execute", fake_execute)
    with TestClient(app, raise_server_exceptions=False) as test_client:
        response = test_client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 500
    body = response.json()
    assert body["error"]["code"] == "internal_error"
    assert "boom" not in body["error"]["message"]


def test_request_size_limit_returns_413_with_cors_header(settings, engine_path):
    small_settings = replace(settings, max_request_bytes=1024)
    small_app = create_app(small_settings)
    with TestClient(small_app) as test_client:
        response = test_client.post(
            "/api/scheduling/run",
            content=b"x" * 2048,
            headers={
                "Content-Type": "application/json",
                "Origin": "http://localhost:3000",
            },
        )
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "request_too_large"
        assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
    small_app.state.db.dispose()
