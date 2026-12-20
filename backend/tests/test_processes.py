"""Simulated process lifecycle API tests."""

from __future__ import annotations

import pytest


def create_process(client, name="worker", priority=1):
    response = client.post("/api/processes", json={"name": name, "priority": priority})
    assert response.status_code == 201, response.text
    return response.json()


def transition(client, process_id, action):
    return client.post(f"/api/processes/{process_id}/transition", json={"action": action})


def test_create_process_starts_in_new_with_event_history(client):
    body = create_process(client, name="renderer", priority=-5)
    assert body["simulation_id"]
    process = body["process"]
    assert process["name"] == "renderer"
    assert process["state"] == "NEW"
    assert process["priority"] == -5
    assert len(process["events"]) == 1
    event = process["events"][0]
    assert event["action"] == "create"
    assert event["from_state"] == ""
    assert event["to_state"] == "NEW"
    assert event["note"]

    listing = client.get("/api/processes")
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()] == [process["id"]]

    detail = client.get(f"/api/processes/{process['id']}")
    assert detail.status_code == 200
    assert detail.json()["events"] == process["events"]

    history = client.get("/api/simulations", params={"kind": "process_create"}).json()
    assert history["total"] == 1
    assert history["items"][0]["summary"]["to_state"] == "NEW"


def test_full_lifecycle_records_every_transition(client):
    process = create_process(client)["process"]
    process_id = process["id"]
    steps = [
        ("admit", "READY"),
        ("dispatch", "RUNNING"),
        ("block", "WAITING"),
        ("unblock", "READY"),
        ("dispatch", "RUNNING"),
        ("preempt", "READY"),
        ("dispatch", "RUNNING"),
        ("terminate", "TERMINATED"),
    ]
    previous_state = "NEW"
    for index, (action, expected_state) in enumerate(steps, start=1):
        response = transition(client, process_id, action)
        assert response.status_code == 200, response.text
        body = response.json()
        updated = body["process"]
        assert updated["state"] == expected_state
        assert len(updated["events"]) == index + 1
        event = updated["events"][-1]
        assert event["action"] == action
        assert event["from_state"] == previous_state
        assert event["to_state"] == expected_state
        assert event["note"]
        previous_state = expected_state

    detail = client.get(f"/api/processes/{process_id}").json()
    assert detail["state"] == "TERMINATED"
    assert len(detail["events"]) == 9
    assert [event["action"] for event in detail["events"]] == ["create"] + [step[0] for step in steps]

    history = client.get("/api/simulations", params={"kind": "process_transition"}).json()
    assert history["total"] == 8
    assert history["items"][0]["summary"]["to_state"] == "TERMINATED"


def test_invalid_transition_is_rejected_without_mutating_state(client):
    process = create_process(client)["process"]
    process_id = process["id"]
    assert transition(client, process_id, "admit").status_code == 200

    response = transition(client, process_id, "terminate")
    assert response.status_code == 409
    body = response.json()
    assert body["error"]["code"] == "invalid_transition"
    assert body["error"]["details"] == {
        "process_id": process_id,
        "from_state": "READY",
        "action": "terminate",
    }

    detail = client.get(f"/api/processes/{process_id}").json()
    assert detail["state"] == "READY"
    assert len(detail["events"]) == 2
    history = client.get("/api/simulations", params={"kind": "process_transition"}).json()
    # Only the valid admit transition is recorded; the rejected terminate is not.
    assert history["total"] == 1
    assert history["items"][0]["summary"]["action"] == "admit"
    assert history["items"][0]["summary"]["to_state"] == "READY"


def test_terminated_process_rejects_every_action(client):
    process = create_process(client)["process"]
    process_id = process["id"]
    for action in ("admit", "dispatch", "terminate"):
        assert transition(client, process_id, action).status_code == 200

    for action in ("admit", "dispatch", "preempt", "block", "unblock", "terminate"):
        response = transition(client, process_id, action)
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "invalid_transition"

    detail = client.get(f"/api/processes/{process_id}").json()
    assert detail["state"] == "TERMINATED"
    assert len(detail["events"]) == 4


def test_unknown_process_returns_404(client):
    response = client.get("/api/processes/missing")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "process_not_found"

    response = transition(client, "missing", "admit")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "process_not_found"


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "", "priority": 0},
        {"name": "x" * 65, "priority": 0},
        {"name": "worker", "priority": 1_000_000_001},
        {"name": "worker", "priority": "high"},
        {"name": "worker", "priority": 0, "extra": True},
    ],
)
def test_create_process_validation(client, payload):
    response = client.post("/api/processes", json=payload)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_transition_validation(client):
    process = create_process(client)["process"]
    for payload in ({"action": "explode"}, {}, {"action": "admit", "extra": True}):
        response = client.post(f"/api/processes/{process['id']}/transition", json=payload)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "validation_error"
