"""Regression tests for specific behaviours fixed during development."""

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


def _allocate(client, pool_id, process_id, size, strategy="first_fit"):
    response = client.post(
        f"/api/memory/pools/{pool_id}/allocate",
        json={"process_id": process_id, "size": size, "strategy": strategy},
    )
    assert response.status_code == 200
    return response.json()["result"]


def _release(client, pool_id, process_id):
    response = client.post(
        f"/api/memory/pools/{pool_id}/release", json={"process_id": process_id}
    )
    assert response.status_code == 200
    return response.json()["result"]


def test_round_robin_requeues_expired_process_behind_boundary_arrivals(client):
    response = client.post(
        "/api/scheduling/run",
        json={
            "algorithm": "round_robin",
            "quantum": 2,
            "processes": [
                {"id": "P1", "arrival_time": 0, "burst_time": 5},
                {"id": "P2", "arrival_time": 1, "burst_time": 3},
                {"id": "P3", "arrival_time": 2, "burst_time": 1},
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 2},
        {"process_id": "P2", "start": 2, "end": 4},
        {"process_id": "P3", "start": 4, "end": 5},
        {"process_id": "P1", "start": 5, "end": 7},
        {"process_id": "P2", "start": 7, "end": 8},
        {"process_id": "P1", "start": 8, "end": 9},
    ]
    by_id = {process["id"]: process for process in result["processes"]}
    # Response time is first dispatch minus arrival, not waiting time.
    assert by_id["P2"]["response_time"] == 1
    assert by_id["P3"]["response_time"] == 2
    assert by_id["P2"]["waiting_time"] == 4


def test_srtf_does_not_preempt_when_remaining_time_is_equal(client):
    response = client.post(
        "/api/scheduling/run",
        json={
            "algorithm": "srtf",
            "processes": [
                {"id": "P1", "arrival_time": 0, "burst_time": 5},
                {"id": "P2", "arrival_time": 1, "burst_time": 5},
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 5},
        {"process_id": "P2", "start": 5, "end": 10},
    ]
    assert result["metrics"]["context_switches"] == 1
    by_id = {process["id"]: process for process in result["processes"]}
    assert by_id["P2"]["waiting_time"] == 4
    assert by_id["P2"]["response_time"] == 4


def test_release_coalesces_newly_adjacent_free_blocks_in_one_pass(client):
    pool = client.post(
        "/api/memory/pools",
        json={"name": "coalesce", "total_size": 300, "allocation_unit": 1},
    ).json()
    pool_id = pool["id"]
    assert _allocate(client, pool_id, "A", 100)["success"] is True
    assert _allocate(client, pool_id, "B", 100)["success"] is True
    assert _allocate(client, pool_id, "C", 100)["success"] is True

    first = _release(client, pool_id, "A")
    assert first["state"]["blocks"] == [
        {"start": 0, "size": 100, "process_id": None, "requested_size": 0},
        {"start": 100, "size": 100, "process_id": "B", "requested_size": 100},
        {"start": 200, "size": 100, "process_id": "C", "requested_size": 100},
    ]

    second = _release(client, pool_id, "B")
    assert second["state"]["blocks"] == [
        {"start": 0, "size": 200, "process_id": None, "requested_size": 0},
        {"start": 200, "size": 100, "process_id": "C", "requested_size": 100},
    ]

    third = _release(client, pool_id, "C")
    assert third["state"]["blocks"] == [
        {"start": 0, "size": 300, "process_id": None, "requested_size": 0}
    ]
    assert third["metrics"]["free"] == 300
    assert third["metrics"]["largest_free_block"] == 300
    assert third["metrics"]["external_fragmentation"] == 0
    assert third["metrics"]["free_block_count"] == 1


def test_failed_allocation_preserves_state_for_later_release(client):
    pool = client.post(
        "/api/memory/pools",
        json={"name": "retry", "total_size": 300, "allocation_unit": 1},
    ).json()
    pool_id = pool["id"]
    for process_id in ("A", "B", "C"):
        assert _allocate(client, pool_id, process_id, 100)["success"] is True
    assert _release(client, pool_id, "A")["success"] is True
    assert _release(client, pool_id, "C")["success"] is True

    before = client.get(f"/api/memory/pools/{pool_id}").json()
    failed = _allocate(client, pool_id, "D", 150)
    assert failed["success"] is False
    assert failed["error_code"] == "no_contiguous_block"
    after_failure = client.get(f"/api/memory/pools/{pool_id}").json()
    assert after_failure["blocks"] == before["blocks"]

    released = _release(client, pool_id, "B")
    assert released["success"] is True
    assert released["state"]["blocks"] == [
        {"start": 0, "size": 300, "process_id": None, "requested_size": 0}
    ]
    assert released["metrics"]["free"] == 300
    assert released["metrics"]["external_fragmentation"] == 0


def test_bankers_safe_sequence_is_stable_across_repeated_runs(client):
    first = client.post("/api/deadlock/bankers", json=CLASSIC_SAFE)
    second = client.post("/api/deadlock/bankers", json=CLASSIC_SAFE)
    assert first.status_code == 200
    assert second.status_code == 200
    first_result = first.json()["result"]
    second_result = second.json()["result"]
    expected = ["P1", "P3", "P0", "P2", "P4"]
    assert first_result["safe_sequence"] == expected
    assert second_result["safe_sequence"] == expected
    assert [step["process"] for step in first_result["work_trace"]] == expected
    assert first_result["work_trace"] == second_result["work_trace"]
    assert first_result["need"] == second_result["need"]


def test_round_robin_large_quantum_matches_shortest_arrival_order(client):
    response = client.post(
        "/api/scheduling/run",
        json={
            "algorithm": "round_robin",
            "quantum": 1000,
            "processes": [
                {"id": "P1", "arrival_time": 0, "burst_time": 2},
                {"id": "P2", "arrival_time": 0, "burst_time": 3},
                {"id": "P3", "arrival_time": 1, "burst_time": 1},
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 2},
        {"process_id": "P2", "start": 2, "end": 5},
        {"process_id": "P3", "start": 5, "end": 6},
    ]
    by_id = {process["id"]: process for process in result["processes"]}
    assert by_id["P2"]["waiting_time"] == 2
    assert by_id["P3"]["waiting_time"] == 4
    assert result["metrics"]["context_switches"] == 2
