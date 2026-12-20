"""Virtual memory API tests against the real C++ page replacement engine."""

from __future__ import annotations

import pytest

CLASSIC_REFERENCES = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1]


def run_vm(client, algorithm, frames=3, references=None):
    return client.post(
        "/api/virtual-memory/run",
        json={
            "algorithm": algorithm,
            "frames": frames,
            "references": CLASSIC_REFERENCES if references is None else references,
        },
    )


def test_fifo_classic_reference_string(client):
    response = run_vm(client, "fifo")
    assert response.status_code == 200
    body = response.json()
    result = body["result"]
    assert result["algorithm"] == "fifo"
    assert result["frames"] == 3
    assert result["hits"] == 5
    assert result["faults"] == 15
    assert result["hit_ratio"] == pytest.approx(0.25)
    assert result["fault_ratio"] == pytest.approx(0.75)
    assert len(result["steps"]) == 20

    first = result["steps"][0]
    assert first["step"] == 1
    assert first["page"] == 7
    assert first["fault"] is True
    assert first["hit"] is False
    assert first["frame_index"] == 0
    assert first["replaced_page"] is None
    assert first["frames_before"] == [None, None, None]
    assert first["frames_after"] == [7, None, None]

    fourth = result["steps"][3]
    assert fourth["page"] == 2
    assert fourth["fault"] is True
    assert fourth["replaced_page"] == 7
    assert fourth["frames_after"] == [2, 0, 1]

    fifth = result["steps"][4]
    assert fifth["page"] == 0
    assert fifth["hit"] is True
    assert fifth["frame_index"] == 1
    assert fifth["replaced_page"] is None
    assert fifth["frames_after"] == [2, 0, 1]


def test_lru_classic_reference_string(client):
    response = run_vm(client, "lru")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["hits"] == 8
    assert result["faults"] == 12
    assert result["hit_ratio"] == pytest.approx(0.4)
    assert result["fault_ratio"] == pytest.approx(0.6)

    sixth = result["steps"][5]
    assert sixth["page"] == 3
    assert sixth["fault"] is True
    assert sixth["replaced_page"] == 1
    assert sixth["frame_index"] == 2
    assert sixth["frames_after"] == [2, 0, 3]

    fourteenth = result["steps"][13]
    assert fourteenth["page"] == 1
    assert fourteenth["fault"] is True
    assert fourteenth["replaced_page"] == 0
    assert fourteenth["frame_index"] == 0


def test_optimal_classic_reference_string(client):
    response = run_vm(client, "optimal")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["hits"] == 11
    assert result["faults"] == 9
    assert result["hit_ratio"] == pytest.approx(0.55)
    assert result["fault_ratio"] == pytest.approx(0.45)

    fourth = result["steps"][3]
    assert fourth["page"] == 2
    assert fourth["fault"] is True
    assert fourth["replaced_page"] == 7
    assert fourth["frame_index"] == 0

    sixth = result["steps"][5]
    assert sixth["page"] == 3
    assert sixth["fault"] is True
    assert sixth["replaced_page"] == 1
    assert sixth["frame_index"] == 2


def test_fifo_beladys_anomaly_is_visible(client):
    references = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5]
    three = run_vm(client, "fifo", frames=3, references=references).json()["result"]
    four = run_vm(client, "fifo", frames=4, references=references).json()["result"]
    assert three["faults"] == 9
    assert four["faults"] == 10


def test_virtual_memory_history_summary(client):
    run = run_vm(client, "lru").json()
    history = client.get("/api/simulations", params={"kind": "virtual_memory"}).json()
    assert history["total"] == 1
    item = history["items"][0]
    assert item["id"] == run["simulation_id"]
    assert item["summary"]["algorithm"] == "lru"
    assert item["summary"]["reference_count"] == 20
    assert item["summary"]["hits"] == 8
    assert item["summary"]["faults"] == 12
    assert item["summary"]["hit_ratio"] == pytest.approx(0.4)


def test_virtual_memory_algorithms_endpoint(client):
    response = client.get("/api/virtual-memory/algorithms")
    assert response.status_code == 200
    items = response.json()
    assert {item["id"] for item in items} == {"fifo", "lru", "optimal"}
    for item in items:
        assert item["name"]
        assert item["description"]
        assert item["time_complexity"]
        assert item["characteristics"]


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "fifo", "frames": 0, "references": [1, 2]},
        {"algorithm": "fifo", "frames": 1001, "references": [1, 2]},
        {"algorithm": "fifo", "frames": 3, "references": []},
        {"algorithm": "fifo", "frames": 3, "references": [1, -1]},
        {"algorithm": "fifo", "frames": 3, "references": [1, "2"]},
        {"algorithm": "clock", "frames": 3, "references": [1, 2]},
        {"algorithm": "fifo", "frames": 3, "references": [1, 2], "extra": True},
        {"algorithm": "fifo", "frames": 3, "references": [0] * 10001},
    ],
)
def test_virtual_memory_validation_rejects_bad_requests(client, payload):
    response = client.post("/api/virtual-memory/run", json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
