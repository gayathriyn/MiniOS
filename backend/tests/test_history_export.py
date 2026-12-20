"""Simulation history, retrieval and export tests."""

from __future__ import annotations

import csv
import io
import json
import re

SCHEDULE_PAYLOAD = {
    "algorithm": "fcfs",
    "processes": [
        {"id": "P1", "arrival_time": 0, "burst_time": 5},
        {"id": "P2", "arrival_time": 1, "burst_time": 3},
    ],
}
VM_PAYLOAD = {"algorithm": "fifo", "frames": 3, "references": [7, 0, 1, 2, 0, 3, 0, 4]}


def run_schedule(client):
    response = client.post("/api/scheduling/run", json=SCHEDULE_PAYLOAD)
    assert response.status_code == 200
    return response.json()


def run_vm(client):
    response = client.post("/api/virtual-memory/run", json=VM_PAYLOAD)
    assert response.status_code == 200
    return response.json()


def test_list_history_pagination_and_filter(client):
    schedule = run_schedule(client)
    run_vm(client)
    created = client.post("/api/processes", json={"name": "worker", "priority": 1})
    assert created.status_code == 201

    listing = client.get("/api/simulations")
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 3
    assert len(body["items"]) == 3
    assert body["limit"] == 20
    assert body["offset"] == 0
    assert {item["kind"] for item in body["items"]} == {
        "schedule",
        "virtual_memory",
        "process_create",
    }

    page = client.get("/api/simulations", params={"limit": 2, "offset": 0}).json()
    assert page["total"] == 3
    assert len(page["items"]) == 2
    second_page = client.get("/api/simulations", params={"limit": 2, "offset": 2}).json()
    assert len(second_page["items"]) == 1
    assert second_page["items"][0]["id"] not in {item["id"] for item in page["items"]}

    filtered = client.get("/api/simulations", params={"kind": "schedule"}).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["id"] == schedule["simulation_id"]

    empty = client.get("/api/simulations", params={"kind": "unknown_kind"}).json()
    assert empty["total"] == 0
    assert empty["items"] == []

    for params in ({"limit": 0}, {"limit": 101}, {"offset": -1}):
        response = client.get("/api/simulations", params=params)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "validation_error"


def test_get_simulation_detail_and_404(client):
    run = run_schedule(client)
    response = client.get(f"/api/simulations/{run['simulation_id']}")
    assert response.status_code == 200
    detail = response.json()
    assert detail["id"] == run["simulation_id"]
    assert detail["kind"] == "schedule"
    assert detail["input"]["algorithm"] == "fcfs"
    assert len(detail["input"]["processes"]) == 2
    assert detail["result"]["metrics"]["average_waiting_time"] == 2.0
    assert detail["summary"]["algorithm"] == "fcfs"
    assert detail["engine_version"] == "1.0.0"

    missing = client.get("/api/simulations/does-not-exist")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "simulation_not_found"


def test_export_single_simulation_as_json(client):
    run = run_schedule(client)
    simulation_id = run["simulation_id"]
    response = client.get(f"/api/simulations/{simulation_id}/export", params={"format": "json"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    disposition = response.headers["content-disposition"]
    match = re.search(r'filename="([^"]+)"', disposition)
    assert match is not None
    filename = match.group(1)
    assert re.fullmatch(r"minios-schedule-[A-Za-z0-9_-]+\.json", filename)
    assert simulation_id in filename

    exported = json.loads(response.text)
    assert exported["id"] == simulation_id
    assert exported["kind"] == "schedule"
    assert exported["input"]["algorithm"] == "fcfs"
    assert exported["result"]["metrics"]["average_waiting_time"] == 2.0
    assert exported["summary"]["process_count"] == 2


def test_export_single_simulation_as_csv(client):
    run = run_schedule(client)
    simulation_id = run["simulation_id"]
    response = client.get(f"/api/simulations/{simulation_id}/export", params={"format": "csv"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    disposition = response.headers["content-disposition"]
    match = re.search(r'filename="([^"]+)"', disposition)
    assert match is not None
    assert re.fullmatch(r"minios-schedule-[A-Za-z0-9_-]+\.csv", match.group(1))

    rows = list(csv.reader(io.StringIO(response.text)))
    assert rows[0] == ["section", "path", "value"]
    values = {(row[0], row[1]): row[2] for row in rows[1:]}
    assert values[("metadata", "id")] == simulation_id
    assert values[("metadata", "kind")] == "schedule"
    assert values[("summary", "algorithm")] == "fcfs"
    assert values[("result", "metrics.average_waiting_time")] == "2.0"
    assert values[("result", "processes[0].id")] == "P1"
    assert values[("result", "gantt[0].process_id")] == "P1"


def test_export_history_json_and_csv(client):
    schedule = run_schedule(client)
    vm = run_vm(client)

    json_response = client.get("/api/simulations/export", params={"format": "json"})
    assert json_response.status_code == 200
    assert json_response.headers["content-type"].startswith("application/json")
    assert 'filename="minios-simulation-history.json"' in json_response.headers["content-disposition"]
    payload = json.loads(json_response.text)
    assert payload["count"] == 2
    assert payload["total"] == 2
    assert {item["id"] for item in payload["items"]} == {
        schedule["simulation_id"],
        vm["simulation_id"],
    }
    assert payload["exported_at"]

    filtered = client.get(
        "/api/simulations/export", params={"format": "json", "kind": "virtual_memory"}
    ).json()
    assert filtered["count"] == 1
    assert filtered["items"][0]["id"] == vm["simulation_id"]

    csv_response = client.get("/api/simulations/export", params={"format": "csv"})
    assert csv_response.status_code == 200
    assert csv_response.headers["content-type"].startswith("text/csv")
    rows = list(csv.reader(io.StringIO(csv_response.text)))
    assert rows[0] == [
        "id",
        "kind",
        "title",
        "created_at",
        "duration_ms",
        "engine_version",
        "summary_json",
    ]
    assert len(rows) == 3
    assert {row[1] for row in rows[1:]} == {"schedule", "virtual_memory"}


def test_export_unknown_simulation_and_invalid_format(client):
    missing = client.get("/api/simulations/missing/export", params={"format": "json"})
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "simulation_not_found"

    run = run_schedule(client)
    invalid = client.get(f"/api/simulations/{run['simulation_id']}/export", params={"format": "xml"})
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "validation_error"

    invalid_history = client.get("/api/simulations/export", params={"format": "yaml"})
    assert invalid_history.status_code == 422
    assert invalid_history.json()["error"]["code"] == "validation_error"
