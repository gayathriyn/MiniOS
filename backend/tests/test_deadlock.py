"""Deadlock detection and Banker's algorithm API tests."""

from __future__ import annotations

import pytest

CLASSIC_SAFE = {
    "processes": ["P0", "P1", "P2", "P3", "P4"],
    "resources": ["A", "B", "C"],
    "allocation": [
        [0, 1, 0],
        [2, 0, 0],
        [3, 0, 2],
        [2, 1, 1],
        [0, 0, 2],
    ],
    "maximum": [
        [7, 5, 3],
        [3, 2, 2],
        [9, 0, 2],
        [2, 2, 2],
        [4, 3, 3],
    ],
    "available": [3, 3, 2],
}


def test_detection_finds_deadlock_and_graph_cycle(client):
    payload = {
        "processes": ["P0", "P1"],
        "resources": ["R0", "R1"],
        "allocation": [[1, 0], [0, 1]],
        "request": [[0, 1], [1, 0]],
        "available": [0, 0],
    }
    response = client.post("/api/deadlock/detect", json=payload)
    assert response.status_code == 200
    body = response.json()
    result = body["result"]
    assert result["deadlocked"] is True
    assert result["deadlocked_processes"] == ["P0", "P1"]
    assert result["completed_sequence"] == []
    assert len(result["graph_edges"]) == 4
    assert result["cycles"]
    assert "Deadlock detected" in result["explanation"]

    history = client.get("/api/simulations", params={"kind": "deadlock_detect"}).json()
    assert history["total"] == 1
    assert history["items"][0]["id"] == body["simulation_id"]
    assert history["items"][0]["summary"]["deadlocked"] is True
    assert history["items"][0]["summary"]["cycle_count"] >= 1


def test_detection_finds_no_deadlock_when_process_can_finish(client):
    payload = {
        "processes": ["P0", "P1"],
        "resources": ["R0", "R1"],
        "allocation": [[1, 0], [0, 1]],
        "request": [[0, 1], [0, 0]],
        "available": [0, 0],
    }
    response = client.post("/api/deadlock/detect", json=payload)
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["deadlocked"] is False
    assert result["deadlocked_processes"] == []
    assert result["completed_sequence"] == ["P1", "P0"]
    assert len(result["work_trace"]) == 2
    assert "No deadlock detected" in result["explanation"]


def test_bankers_classic_safe_state(client):
    response = client.post("/api/deadlock/bankers", json=CLASSIC_SAFE)
    assert response.status_code == 200
    body = response.json()
    result = body["result"]
    assert result["safe"] is True
    assert result["safe_sequence"] == ["P1", "P3", "P0", "P2", "P4"]
    assert result["unfinished_processes"] == []
    assert result["need"] == [
        [7, 4, 3],
        [1, 2, 2],
        [6, 0, 0],
        [0, 1, 1],
        [4, 3, 1],
    ]
    assert len(result["work_trace"]) == 5
    assert result["work_trace"][0]["work_before"] == [3, 3, 2]
    assert result["work_trace"][0]["work_after"] == [5, 3, 2]
    assert result["work_trace"][-1]["work_after"] == [10, 5, 7]

    history = client.get("/api/simulations", params={"kind": "bankers"}).json()
    assert history["total"] == 1
    assert history["items"][0]["summary"]["safe"] is True
    assert history["items"][0]["summary"]["safe_sequence"] == ["P1", "P3", "P0", "P2", "P4"]


def test_bankers_unsafe_state_is_not_the_same_as_a_deadlock(client):
    payload = {
        "processes": ["P0", "P1"],
        "resources": ["A", "B"],
        "allocation": [[1, 0], [0, 1]],
        "maximum": [[2, 1], [1, 1]],
        "available": [0, 0],
    }
    bankers = client.post("/api/deadlock/bankers", json=payload)
    assert bankers.status_code == 200
    bankers_result = bankers.json()["result"]
    assert bankers_result["safe"] is False
    assert bankers_result["safe_sequence"] == []
    assert bankers_result["unfinished_processes"] == ["P0", "P1"]
    assert "does not by itself prove a deadlock" in bankers_result["explanation"]

    detection_payload = {
        "processes": ["P0", "P1"],
        "resources": ["A", "B"],
        "allocation": [[1, 0], [0, 1]],
        "request": [[0, 0], [0, 0]],
        "available": [0, 0],
    }
    detection = client.post("/api/deadlock/detect", json=detection_payload)
    assert detection.status_code == 200
    assert detection.json()["result"]["deadlocked"] is False
    assert detection.json()["result"]["completed_sequence"] == ["P0", "P1"]


def test_engine_rejects_allocation_above_maximum(client):
    payload = {
        **CLASSIC_SAFE,
        "allocation": [[8, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
    }
    response = client.post("/api/deadlock/bankers", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "allocation_exceeds_maximum"
    assert "P0" in body["error"]["message"]


@pytest.mark.parametrize(
    "path,payload",
    [
        (
            "/api/deadlock/detect",
            {
                "processes": ["P0"],
                "resources": ["R0"],
                "allocation": [[1, 0]],
                "request": [[0]],
                "available": [0],
            },
        ),
        (
            "/api/deadlock/detect",
            {
                "processes": ["P0"],
                "resources": ["R0"],
                "allocation": [[1]],
                "request": [[0]],
                "available": [0, 1],
            },
        ),
        (
            "/api/deadlock/bankers",
            {
                "processes": ["P0"],
                "resources": ["R0"],
                "allocation": [[1]],
                "maximum": [[1, 2]],
                "available": [0],
            },
        ),
        (
            "/api/deadlock/bankers",
            {
                "processes": ["P0", "P0"],
                "resources": ["R0"],
                "allocation": [[1], [0]],
                "maximum": [[1], [0]],
                "available": [0],
            },
        ),
        (
            "/api/deadlock/detect",
            {
                "processes": ["P0"],
                "resources": ["R0"],
                "allocation": [[-1]],
                "request": [[0]],
                "available": [0],
            },
        ),
        (
            "/api/deadlock/detect",
            {
                "processes": [],
                "resources": ["R0"],
                "allocation": [],
                "request": [],
                "available": [0],
            },
        ),
    ],
)
def test_deadlock_validation_rejects_bad_requests(client, path, payload):
    response = client.post(path, json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_detection_handles_multiple_resource_units(client):
    payload = {
        "processes": ["P0", "P1", "P2"],
        "resources": ["R0", "R1"],
        "allocation": [[1, 0], [0, 1], [0, 0]],
        "request": [[0, 1], [1, 0], [0, 0]],
        "available": [0, 0],
    }
    response = client.post("/api/deadlock/detect", json=payload)
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["deadlocked"] is True
    assert result["completed_sequence"] == ["P2"]
    assert result["deadlocked_processes"] == ["P0", "P1"]
