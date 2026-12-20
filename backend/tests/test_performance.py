"""Larger reproducible workloads with generous completion-time guards.

These tests catch algorithmic blowups and integration regressions. They are
not used as benchmark measurements; scripts/benchmark.py records those.
"""

from __future__ import annotations

import pytest


@pytest.mark.performance
def test_large_round_robin_workload(client):
    processes = [
        {
            "id": f"P{i}",
            "arrival_time": (i * 7) % 50,
            "burst_time": 1 + (i * 13) % 40,
            "priority": (i * 5) % 10,
        }
        for i in range(500)
    ]
    response = client.post(
        "/api/scheduling/run",
        json={"algorithm": "round_robin", "quantum": 3, "processes": processes},
    )
    assert response.status_code == 200, response.text[:500]
    body = response.json()
    result = body["result"]
    assert len(result["processes"]) == 500
    assert len(result["gantt"]) > 500
    assert all(process["remaining_time"] == 0 for process in result["processes"])
    assert all(process["waiting_time"] >= 0 for process in result["processes"])
    assert result["metrics"]["busy_time"] == sum(process["burst_time"] for process in processes)
    assert result["metrics"]["cpu_utilization"] == pytest.approx(1.0)
    assert body["duration_ms"] < 5000


@pytest.mark.performance
def test_large_page_reference_string(client):
    references = [(i * 37 + (i // 11) * 13) % 128 for i in range(5000)]
    response = client.post(
        "/api/virtual-memory/run",
        json={"algorithm": "fifo", "frames": 64, "references": references},
    )
    assert response.status_code == 200, response.text[:500]
    body = response.json()
    result = body["result"]
    assert len(result["steps"]) == 5000
    assert result["hits"] + result["faults"] == 5000
    assert result["faults"] >= 64
    assert body["duration_ms"] < 5000


@pytest.mark.performance
def test_large_memory_allocation_workload(client):
    pool_response = client.post(
        "/api/memory/pools",
        json={"name": "large", "total_size": 1_000_000, "allocation_unit": 8},
    )
    assert pool_response.status_code == 201
    pool_id = pool_response.json()["id"]
    strategies = ("first_fit", "best_fit", "worst_fit")
    for index in range(80):
        response = client.post(
            f"/api/memory/pools/{pool_id}/allocate",
            json={
                "process_id": f"P{index}",
                "size": 500 + (index * 97) % 4000,
                "strategy": strategies[index % 3],
            },
        )
        assert response.status_code == 200
        if index % 3 == 0:
            released = client.post(
                f"/api/memory/pools/{pool_id}/release",
                json={"process_id": f"P{index}"},
            )
            assert released.status_code == 200

    detail = client.get(f"/api/memory/pools/{pool_id}").json()
    metrics = detail["metrics"]
    assert metrics["allocated"] + metrics["free"] == 1_000_000
    assert metrics["internal_fragmentation"] >= 0
    assert metrics["external_fragmentation"] >= 0
    cursor = 0
    for block in detail["blocks"]:
        assert block["start"] == cursor
        assert block["size"] > 0
        cursor += block["size"]
    assert cursor == 1_000_000


@pytest.mark.performance
def test_large_bankers_matrix(client):
    process_count = 60
    resource_count = 30
    allocation = [[0 for _ in range(resource_count)] for _ in range(process_count)]
    maximum = [
        [(i + j) % 4 for j in range(resource_count)] for i in range(process_count)
    ]
    available = [10 for _ in range(resource_count)]
    response = client.post(
        "/api/deadlock/bankers",
        json={
            "processes": [f"P{i}" for i in range(process_count)],
            "resources": [f"R{j}" for j in range(resource_count)],
            "allocation": allocation,
            "maximum": maximum,
            "available": available,
        },
    )
    assert response.status_code == 200, response.text[:500]
    body = response.json()
    result = body["result"]
    assert result["safe"] is True
    assert len(result["safe_sequence"]) == process_count
    assert len(result["need"]) == process_count
    assert body["duration_ms"] < 5000
