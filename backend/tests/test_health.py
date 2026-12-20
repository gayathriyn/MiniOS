"""Health, routing and CORS tests."""

from __future__ import annotations


def test_health_reports_database_and_engine(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "minios-backend"
    assert body["database"]["ok"] is True
    assert body["engine"]["available"] is True
    assert body["engine"]["version"] == "1.0.0"
    assert "schedule" in body["engine"]["commands"]
    assert body["time"]


def test_health_is_degraded_when_engine_is_missing(no_engine_client):
    response = no_engine_client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "degraded"
    assert body["database"]["ok"] is True
    assert body["engine"]["available"] is False
    assert body["engine"]["error"]["code"] == "engine_unavailable"


def test_root_returns_service_metadata(client):
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["service"] == "MiniOS API"
    assert body["health"] == "/api/health"


def test_unknown_route_returns_structured_404(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert body["error"]["message"]


def test_method_not_allowed_returns_structured_405(client):
    response = client.delete("/api/health")
    assert response.status_code == 405
    body = response.json()
    assert body["error"]["code"] == "method_not_allowed"


def test_cors_allows_configured_frontend_origin(client):
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_cors_does_not_allow_unknown_origin(client):
    response = client.options(
        "/api/health",
        headers={
            "Origin": "http://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.headers.get("access-control-allow-origin") is None
