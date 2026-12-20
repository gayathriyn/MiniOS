"""Dashboard aggregation tests."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

CLASSIC_REFERENCES = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1]


def seed_activity(client):
    schedule = client.post(
        "/api/scheduling/run",
        json={
            "algorithm": "fcfs",
            "processes": [
                {"id": "P1", "arrival_time": 0, "burst_time": 5},
                {"id": "P2", "arrival_time": 1, "burst_time": 3},
            ],
        },
    )
    assert schedule.status_code == 200

    vm = client.post(
        "/api/virtual-memory/run",
        json={"algorithm": "fifo", "frames": 3, "references": CLASSIC_REFERENCES},
    )
    assert vm.status_code == 200

    pool = client.post(
        "/api/memory/pools",
        json={"name": "main", "total_size": 1000, "allocation_unit": 1},
    )
    assert pool.status_code == 201
    pool_id = pool.json()["id"]
    assert client.post(
        f"/api/memory/pools/{pool_id}/allocate",
        json={"process_id": "A", "size": 200, "strategy": "first_fit"},
    ).status_code == 200
    assert client.post(
        f"/api/memory/pools/{pool_id}/allocate",
        json={"process_id": "B", "size": 300, "strategy": "first_fit"},
    ).status_code == 200
    assert client.post(
        f"/api/memory/pools/{pool_id}/release", json={"process_id": "A"}
    ).status_code == 200

    detect = client.post(
        "/api/deadlock/detect",
        json={
            "processes": ["P0", "P1"],
            "resources": ["R0", "R1"],
            "allocation": [[1, 0], [0, 1]],
            "request": [[0, 1], [1, 0]],
            "available": [0, 0],
        },
    )
    assert detect.status_code == 200

    bankers = client.post(
        "/api/deadlock/bankers",
        json={
            "processes": ["P0", "P1"],
            "resources": ["A", "B"],
            "allocation": [[1, 0], [0, 1]],
            "maximum": [[2, 1], [1, 2]],
            "available": [1, 1],
        },
    )
    assert bankers.status_code == 200

    created = client.post("/api/processes", json={"name": "worker", "priority": 1})
    assert created.status_code == 201
    process_id = created.json()["process"]["id"]
    assert client.post(
        f"/api/processes/{process_id}/transition", json={"action": "admit"}
    ).status_code == 200


def test_empty_dashboard_has_zero_values_and_no_fake_activity(client):
    response = client.get("/api/dashboard")
    assert response.status_code == 200
    body = response.json()
    assert body["total_simulations"] == 0
    assert body["recent_simulations"] == []
    assert set(body["simulations_by_kind"]) == {
        "schedule",
        "schedule_compare",
        "memory_allocate",
        "memory_release",
        "virtual_memory",
        "process_create",
        "process_transition",
        "deadlock_detect",
        "bankers",
    }
    assert all(value == 0 for value in body["simulations_by_kind"].values())
    assert body["scheduling"]["runs"] == 0
    assert body["scheduling"]["average_waiting_time"] == 0.0
    assert body["memory"]["pools"] == 0
    assert body["memory"]["pool_summaries"] == []
    assert body["memory"]["allocated_memory"] == 0
    assert body["virtual_memory"]["runs"] == 0
    assert body["virtual_memory"]["overall_fault_ratio"] == 0.0
    assert body["processes"]["total"] == 0
    assert body["processes"]["by_state"] == {
        "NEW": 0,
        "READY": 0,
        "RUNNING": 0,
        "WAITING": 0,
        "TERMINATED": 0,
    }
    assert body["deadlock"]["detection_runs"] == 0
    assert body["engine"]["available"] is True
    assert body["engine"]["version"] == "1.0.0"
    assert body["generated_at"]


def test_dashboard_aggregates_real_activity(client):
    seed_activity(client)
    response = client.get("/api/dashboard")
    assert response.status_code == 200
    body = response.json()

    assert body["total_simulations"] == 9
    assert body["simulations_by_kind"] == {
        "schedule": 1,
        "schedule_compare": 0,
        "memory_allocate": 2,
        "memory_release": 1,
        "virtual_memory": 1,
        "process_create": 1,
        "process_transition": 1,
        "deadlock_detect": 1,
        "bankers": 1,
    }
    assert len(body["recent_simulations"]) == 8
    assert body["recent_simulations"][0]["kind"] == "process_transition"

    scheduling = body["scheduling"]
    assert scheduling["runs"] == 1
    assert scheduling["comparisons"] == 0
    assert scheduling["total_processes"] == 2
    assert scheduling["average_waiting_time"] == 2.0
    assert scheduling["average_turnaround_time"] == 6.0
    assert scheduling["average_response_time"] == 2.0
    assert scheduling["average_cpu_utilization"] == 1.0
    assert scheduling["average_context_switches"] == 1.0
    assert scheduling["algorithm_runs"] == {"fcfs": 1}

    memory = body["memory"]
    assert memory["pools"] == 1
    assert memory["total_memory"] == 1000
    assert memory["allocated_memory"] == 300
    assert memory["free_memory"] == 700
    assert memory["internal_fragmentation"] == 0
    assert memory["external_fragmentation"] == 200
    assert memory["allocation_attempts"] == 2
    assert memory["allocation_failures"] == 0
    assert memory["releases"] == 1
    assert memory["release_failures"] == 0
    assert len(memory["pool_summaries"]) == 1
    pool = memory["pool_summaries"][0]
    assert pool["name"] == "main"
    assert pool["allocated"] == 300
    assert pool["free"] == 700
    assert pool["largest_free_block"] == 500
    assert pool["free_block_count"] == 2
    assert pool["allocated_block_count"] == 1
    assert pool["utilization"] == 0.3

    vm = body["virtual_memory"]
    assert vm["runs"] == 1
    assert vm["total_references"] == 20
    assert vm["total_hits"] == 5
    assert vm["total_faults"] == 15
    assert vm["overall_hit_ratio"] == 0.25
    assert vm["overall_fault_ratio"] == 0.75
    assert vm["average_hit_ratio"] == 0.25
    assert vm["average_fault_ratio"] == 0.75
    assert vm["algorithm_runs"] == {"fifo": 1}

    assert body["processes"]["total"] == 1
    assert body["processes"]["by_state"] == {
        "NEW": 0,
        "READY": 1,
        "RUNNING": 0,
        "WAITING": 0,
        "TERMINATED": 0,
    }

    deadlock = body["deadlock"]
    assert deadlock["detection_runs"] == 1
    assert deadlock["deadlocks_found"] == 1
    assert deadlock["bankers_runs"] == 1
    assert deadlock["safe_states"] == 1
    assert deadlock["unsafe_states"] == 0


def test_dashboard_reports_engine_unavailable_without_pools(no_engine_client):
    response = no_engine_client.get("/api/dashboard")
    assert response.status_code == 200
    body = response.json()
    assert body["total_simulations"] == 0
    assert body["engine"]["available"] is False
    assert body["engine"]["error"]["code"] == "engine_unavailable"


def test_dashboard_returns_503_when_pool_metrics_need_missing_engine(settings, tmp_path):
    first_app = create_app(settings)
    with TestClient(first_app) as first_client:
        created = first_client.post(
            "/api/memory/pools",
            json={"name": "persisted", "total_size": 512, "allocation_unit": 1},
        )
        assert created.status_code == 201
    first_app.state.db.dispose()

    broken_settings = Settings(
        database_url=settings.database_url,
        engine_path=str(tmp_path / "missing-engine"),
        engine_timeout=1.0,
        max_request_bytes=settings.max_request_bytes,
        cors_origins=settings.cors_origins,
    )
    second_app = create_app(broken_settings)
    with TestClient(second_app, raise_server_exceptions=False) as second_client:
        response = second_client.get("/api/dashboard")
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "engine_unavailable"
    second_app.state.db.dispose()
