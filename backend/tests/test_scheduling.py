"""CPU scheduling API tests against the real C++ engine."""

from __future__ import annotations

import pytest

PROCESSES = [
    {"id": "P1", "arrival_time": 0, "burst_time": 5, "priority": 3},
    {"id": "P2", "arrival_time": 1, "burst_time": 3, "priority": 1},
    {"id": "P3", "arrival_time": 2, "burst_time": 8, "priority": 2},
]


def _run(client, algorithm, processes=None, quantum=2):
    return client.post(
        "/api/scheduling/run",
        json={
            "algorithm": algorithm,
            "quantum": quantum,
            "processes": processes if processes is not None else PROCESSES,
        },
    )


def test_fcfs_run_returns_real_metrics_and_gantt(client):
    response = _run(client, "fcfs")
    assert response.status_code == 200
    body = response.json()
    assert body["simulation_id"]
    assert body["duration_ms"] >= 0
    result = body["result"]
    assert result["algorithm"] == "fcfs"
    assert result["quantum"] == 0
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 5},
        {"process_id": "P2", "start": 5, "end": 8},
        {"process_id": "P3", "start": 8, "end": 16},
    ]
    by_id = {process["id"]: process for process in result["processes"]}
    assert by_id["P1"]["waiting_time"] == 0
    assert by_id["P2"]["waiting_time"] == 4
    assert by_id["P3"]["waiting_time"] == 6
    assert by_id["P3"]["completion_time"] == 16
    assert result["metrics"]["average_waiting_time"] == pytest.approx(10 / 3)
    assert result["metrics"]["average_turnaround_time"] == pytest.approx(26 / 3)
    assert result["metrics"]["cpu_utilization"] == pytest.approx(1.0)
    assert result["metrics"]["context_switches"] == 2


def test_round_robin_uses_quantum_and_requeues(client):
    response = _run(
        client,
        "round_robin",
        processes=[
            {"id": "P1", "arrival_time": 0, "burst_time": 5},
            {"id": "P2", "arrival_time": 1, "burst_time": 3},
            {"id": "P3", "arrival_time": 2, "burst_time": 1},
        ],
        quantum=2,
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["algorithm"] == "round_robin"
    assert result["quantum"] == 2
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 2},
        {"process_id": "P2", "start": 2, "end": 4},
        {"process_id": "P3", "start": 4, "end": 5},
        {"process_id": "P1", "start": 5, "end": 7},
        {"process_id": "P2", "start": 7, "end": 8},
        {"process_id": "P1", "start": 8, "end": 9},
    ]
    by_id = {process["id"]: process for process in result["processes"]}
    assert by_id["P1"]["completion_time"] == 9
    assert by_id["P2"]["completion_time"] == 8
    assert by_id["P3"]["completion_time"] == 5
    assert by_id["P2"]["response_time"] == 1
    assert by_id["P3"]["response_time"] == 2
    assert result["metrics"]["context_switches"] == 5


def test_srtf_preempts_running_process(client):
    response = _run(
        client,
        "srtf",
        processes=[
            {"id": "P1", "arrival_time": 0, "burst_time": 8},
            {"id": "P2", "arrival_time": 1, "burst_time": 4},
            {"id": "P3", "arrival_time": 2, "burst_time": 9},
            {"id": "P4", "arrival_time": 3, "burst_time": 5},
        ],
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 1},
        {"process_id": "P2", "start": 1, "end": 5},
        {"process_id": "P4", "start": 5, "end": 10},
        {"process_id": "P1", "start": 10, "end": 17},
        {"process_id": "P3", "start": 17, "end": 26},
    ]
    assert result["metrics"]["average_waiting_time"] == pytest.approx(6.5)
    assert result["metrics"]["context_switches"] == 4


def test_priority_preemptive_preempts_for_lower_numeric_priority(client):
    response = _run(
        client,
        "priority_preemptive",
        processes=[
            {"id": "P1", "arrival_time": 0, "burst_time": 5, "priority": 3},
            {"id": "P2", "arrival_time": 1, "burst_time": 2, "priority": 1},
            {"id": "P3", "arrival_time": 2, "burst_time": 4, "priority": 2},
        ],
    )
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["gantt"] == [
        {"process_id": "P1", "start": 0, "end": 1},
        {"process_id": "P2", "start": 1, "end": 3},
        {"process_id": "P3", "start": 3, "end": 7},
        {"process_id": "P1", "start": 7, "end": 11},
    ]
    by_id = {process["id"]: process for process in result["processes"]}
    assert by_id["P1"]["waiting_time"] == 6
    assert by_id["P2"]["waiting_time"] == 0
    assert by_id["P3"]["waiting_time"] == 1


def test_compare_runs_every_algorithm_on_identical_input(client):
    algorithms = [
        "fcfs",
        "sjf",
        "srtf",
        "round_robin",
        "priority_non_preemptive",
        "priority_preemptive",
    ]
    response = client.post(
        "/api/scheduling/compare",
        json={"algorithms": algorithms, "quantum": 2, "processes": PROCESSES},
    )
    assert response.status_code == 200
    body = response.json()
    assert [item["algorithm"] for item in body["results"]] == algorithms
    assert len(body["results"]) == 6
    for item in body["results"]:
        assert len(item["processes"]) == len(PROCESSES)
        assert item["metrics"]["total_time"] >= 1
        assert item["gantt"]
    # The same input must produce the same FCFS result as a standalone run.
    standalone = _run(client, "fcfs").json()["result"]
    assert body["results"][0] == standalone

    history = client.get("/api/simulations", params={"kind": "schedule_compare"}).json()
    assert history["total"] == 1
    summary = history["items"][0]["summary"]
    assert summary["algorithms"] == algorithms
    assert len(summary["results"]) == 6


def test_algorithms_endpoint_lists_all_six_algorithms(client):
    response = client.get("/api/scheduling/algorithms")
    assert response.status_code == 200
    items = response.json()
    assert len(items) == 6
    assert {item["id"] for item in items} == {
        "fcfs",
        "sjf",
        "srtf",
        "round_robin",
        "priority_non_preemptive",
        "priority_preemptive",
    }
    for item in items:
        assert item["name"]
        assert item["description"]
        assert item["time_complexity"]


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "fcfs", "processes": []},
        {
            "algorithm": "fcfs",
            "processes": [
                {"id": "P1", "arrival_time": 0, "burst_time": 2},
                {"id": "P1", "arrival_time": 1, "burst_time": 2},
            ],
        },
        {"algorithm": "fcfs", "processes": [{"id": "P1", "arrival_time": 0, "burst_time": 0}]},
        {"algorithm": "fcfs", "processes": [{"id": "P1", "arrival_time": -1, "burst_time": 2}]},
        {"algorithm": "fcfs", "quantum": 0, "processes": [{"id": "P1", "arrival_time": 0, "burst_time": 2}]},
        {"algorithm": "magic", "processes": [{"id": "P1", "arrival_time": 0, "burst_time": 2}]},
        {"algorithm": "fcfs", "processes": [{"id": "P1", "arrival_time": 0, "burst_time": "2"}]},
        {"algorithm": "fcfs", "processes": [{"id": "P1", "arrival_time": 0, "burst_time": 2}], "extra": True},
    ],
)
def test_schedule_validation_rejects_bad_requests(client, payload):
    response = client.post("/api/scheduling/run", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "validation_error"
    assert body["error"]["details"]


def test_compare_validation_rejects_duplicate_algorithms(client):
    response = client.post(
        "/api/scheduling/compare",
        json={"algorithms": ["fcfs", "fcfs"], "processes": PROCESSES},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_schedule_history_records_summary(client):
    run = _run(client, "fcfs").json()
    history = client.get("/api/simulations", params={"kind": "schedule"}).json()
    assert history["total"] == 1
    item = history["items"][0]
    assert item["id"] == run["simulation_id"]
    assert item["kind"] == "schedule"
    assert item["summary"]["algorithm"] == "fcfs"
    assert item["summary"]["process_count"] == 3
    assert item["summary"]["average_waiting_time"] == pytest.approx(10 / 3)
    assert item["engine_version"] == "1.0.0"
