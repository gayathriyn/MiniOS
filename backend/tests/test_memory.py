"""Memory management API tests against the real C++ allocator."""

from __future__ import annotations


def create_pool(client, name="main", total_size=1000, allocation_unit=1):
    response = client.post(
        "/api/memory/pools",
        json={"name": name, "total_size": total_size, "allocation_unit": allocation_unit},
    )
    assert response.status_code == 201, response.text
    return response.json()


def allocate(client, pool_id, process_id, size, strategy="first_fit"):
    return client.post(
        f"/api/memory/pools/{pool_id}/allocate",
        json={"process_id": process_id, "size": size, "strategy": strategy},
    )


def release(client, pool_id, process_id):
    return client.post(
        f"/api/memory/pools/{pool_id}/release",
        json={"process_id": process_id},
    )


def block_tuples(blocks):
    return [
        (block["start"], block["size"], block["process_id"], block["requested_size"])
        for block in blocks
    ]


def build_fragmented_pool(client, name):
    pool = create_pool(client, name=name, total_size=1000)
    for process_id, size in (("A", 400), ("G1", 50), ("B", 200), ("G2", 50), ("C", 300)):
        response = allocate(client, pool["id"], process_id, size)
        assert response.status_code == 200
        assert response.json()["result"]["success"] is True
    for process_id in ("A", "B", "C"):
        response = release(client, pool["id"], process_id)
        assert response.status_code == 200
        assert response.json()["result"]["success"] is True
    detail = client.get(f"/api/memory/pools/{pool['id']}").json()
    assert block_tuples(detail["blocks"]) == [
        (0, 400, None, 0),
        (400, 50, "G1", 50),
        (450, 200, None, 0),
        (650, 50, "G2", 50),
        (700, 300, None, 0),
    ]
    return pool


def test_create_and_get_pool(client):
    pool = create_pool(client, name="primary", total_size=1024, allocation_unit=8)
    assert pool["name"] == "primary"
    assert pool["total_size"] == 1024
    assert pool["allocation_unit"] == 8
    assert block_tuples(pool["blocks"]) == [(0, 1024, None, 0)]
    assert pool["metrics"]["allocated"] == 0
    assert pool["metrics"]["free"] == 1024
    assert pool["metrics"]["largest_free_block"] == 1024
    assert pool["metrics"]["free_block_count"] == 1
    assert pool["metrics"]["allocated_block_count"] == 0

    listing = client.get("/api/memory/pools")
    assert listing.status_code == 200
    assert [item["id"] for item in listing.json()] == [pool["id"]]

    detail = client.get(f"/api/memory/pools/{pool['id']}")
    assert detail.status_code == 200
    assert detail.json()["id"] == pool["id"]
    assert detail.json()["metrics"]["free"] == 1024


def test_duplicate_pool_name_is_rejected(client):
    create_pool(client, name="main")
    response = client.post(
        "/api/memory/pools",
        json={"name": "main", "total_size": 500, "allocation_unit": 1},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "pool_name_exists"


def test_first_fit_allocation_and_release_update_metrics(client):
    pool = create_pool(client)
    pool_id = pool["id"]

    response = allocate(client, pool_id, "A", 200)
    assert response.status_code == 200
    body = response.json()
    assert body["result"]["success"] is True
    assert body["result"]["allocation"]["start"] == 0
    assert body["result"]["allocation"]["size"] == 200

    assert allocate(client, pool_id, "B", 300).json()["result"]["success"] is True
    assert allocate(client, pool_id, "C", 100).json()["result"]["success"] is True

    detail = client.get(f"/api/memory/pools/{pool_id}").json()
    assert block_tuples(detail["blocks"]) == [
        (0, 200, "A", 200),
        (200, 300, "B", 300),
        (500, 100, "C", 100),
        (600, 400, None, 0),
    ]
    assert detail["metrics"]["allocated"] == 600
    assert detail["metrics"]["free"] == 400
    assert detail["metrics"]["external_fragmentation"] == 0

    released = release(client, pool_id, "B")
    assert released.status_code == 200
    released_body = released.json()["result"]
    assert released_body["success"] is True
    assert released_body["released_size"] == 300
    assert released_body["state"]["blocks"] == [
        {"start": 0, "size": 200, "process_id": "A", "requested_size": 200},
        {"start": 200, "size": 300, "process_id": None, "requested_size": 0},
        {"start": 500, "size": 100, "process_id": "C", "requested_size": 100},
        {"start": 600, "size": 400, "process_id": None, "requested_size": 0},
    ]
    assert released_body["metrics"]["free"] == 700
    assert released_body["metrics"]["largest_free_block"] == 400
    assert released_body["metrics"]["external_fragmentation"] == 300
    assert released_body["metrics"]["free_block_count"] == 2

    response = allocate(client, pool_id, "D", 150, "first_fit")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["success"] is True
    assert result["allocation"] == {
        "start": 200,
        "size": 150,
        "process_id": "D",
        "requested_size": 150,
    }
    assert block_tuples(result["state"]["blocks"]) == [
        (0, 200, "A", 200),
        (200, 150, "D", 150),
        (350, 150, None, 0),
        (500, 100, "C", 100),
        (600, 400, None, 0),
    ]
    assert result["metrics"]["allocated"] == 450
    assert result["metrics"]["free"] == 550
    assert result["metrics"]["external_fragmentation"] == 150
    assert result["metrics"]["free_block_count"] == 2

    history = client.get("/api/simulations").json()
    assert history["total"] == 5
    kinds = [item["kind"] for item in history["items"]]
    assert kinds.count("memory_allocate") == 4
    assert kinds.count("memory_release") == 1


def test_best_fit_chooses_smallest_sufficient_hole(client):
    pool = build_fragmented_pool(client, "best")
    response = allocate(client, pool["id"], "X", 150, "best_fit")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["success"] is True
    assert result["allocation"]["start"] == 450
    assert result["allocation"]["size"] == 150
    assert block_tuples(result["state"]["blocks"]) == [
        (0, 400, None, 0),
        (400, 50, "G1", 50),
        (450, 150, "X", 150),
        (600, 50, None, 0),
        (650, 50, "G2", 50),
        (700, 300, None, 0),
    ]


def test_worst_fit_chooses_largest_sufficient_hole(client):
    pool = build_fragmented_pool(client, "worst")
    response = allocate(client, pool["id"], "X", 150, "worst_fit")
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["success"] is True
    assert result["allocation"]["start"] == 0
    assert result["allocation"]["size"] == 150
    assert block_tuples(result["state"]["blocks"]) == [
        (0, 150, "X", 150),
        (150, 250, None, 0),
        (400, 50, "G1", 50),
        (450, 200, None, 0),
        (650, 50, "G2", 50),
        (700, 300, None, 0),
    ]


def test_allocation_unit_creates_internal_fragmentation(client):
    pool = create_pool(client, name="unit", total_size=1000, allocation_unit=16)
    response = allocate(client, pool["id"], "A", 20)
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["success"] is True
    assert result["allocation"] == {
        "start": 0,
        "size": 32,
        "process_id": "A",
        "requested_size": 20,
    }
    assert result["metrics"]["internal_fragmentation"] == 12
    assert result["metrics"]["allocated"] == 32
    assert result["metrics"]["free"] == 968
    assert result["state"]["blocks"] == [
        {"start": 0, "size": 32, "process_id": "A", "requested_size": 20},
        {"start": 32, "size": 968, "process_id": None, "requested_size": 0},
    ]

    second = allocate(client, pool["id"], "B", 1).json()["result"]
    assert second["allocation"]["size"] == 16
    assert second["metrics"]["internal_fragmentation"] == 27
    assert second["metrics"]["allocated"] == 48

    detail = client.get(f"/api/memory/pools/{pool['id']}").json()
    assert detail["metrics"]["internal_fragmentation"] == 27


def test_allocation_failure_leaves_pool_unchanged(client):
    pool = create_pool(client, name="fragmented", total_size=300)
    pool_id = pool["id"]
    for process_id, size in (("A", 100), ("B", 100), ("C", 100)):
        assert allocate(client, pool_id, process_id, size).json()["result"]["success"] is True
    assert release(client, pool_id, "A").json()["result"]["success"] is True
    assert release(client, pool_id, "C").json()["result"]["success"] is True

    before = client.get(f"/api/memory/pools/{pool_id}").json()
    response = allocate(client, pool_id, "D", 150)
    assert response.status_code == 200
    result = response.json()["result"]
    assert result["success"] is False
    assert result["error_code"] == "no_contiguous_block"
    assert result["allocation"] is None
    assert result["state"]["blocks"] == before["blocks"]
    assert result["metrics"]["free"] == 200
    assert result["metrics"]["largest_free_block"] == 100
    assert result["metrics"]["external_fragmentation"] == 100

    after = client.get(f"/api/memory/pools/{pool_id}").json()
    assert after["blocks"] == before["blocks"]
    assert after["metrics"] == before["metrics"]

    history = client.get("/api/simulations", params={"kind": "memory_allocate"}).json()
    assert history["total"] == 4
    assert history["items"][0]["summary"]["success"] is False
    assert history["items"][0]["summary"]["error_code"] == "no_contiguous_block"


def test_release_unknown_process_returns_404_and_records_attempt(client):
    pool = create_pool(client)
    response = release(client, pool["id"], "ghost")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "process_not_found"
    assert body["error"]["details"]["pool_id"] == pool["id"]
    assert body["error"]["details"]["process_id"] == "ghost"
    assert body["error"]["details"]["simulation_id"]

    detail = client.get(f"/api/memory/pools/{pool['id']}").json()
    assert detail["metrics"]["free"] == 1000
    assert detail["blocks"] == [{"start": 0, "size": 1000, "process_id": None, "requested_size": 0}]

    history = client.get("/api/simulations", params={"kind": "memory_release"}).json()
    assert history["total"] == 1
    assert history["items"][0]["summary"]["success"] is False


def test_release_frees_every_block_owned_by_process(client):
    pool = create_pool(client, name="multi", total_size=300)
    pool_id = pool["id"]
    assert allocate(client, pool_id, "A", 50).json()["result"]["success"] is True
    assert allocate(client, pool_id, "A", 50).json()["result"]["success"] is True
    assert allocate(client, pool_id, "B", 100).json()["result"]["success"] is True

    result = release(client, pool_id, "A").json()["result"]
    assert result["success"] is True
    assert result["released_size"] == 100
    assert block_tuples(result["state"]["blocks"]) == [
        (0, 100, None, 0),
        (100, 100, "B", 100),
        (200, 100, None, 0),
    ]
    assert result["metrics"]["allocated"] == 100
    assert result["metrics"]["free"] == 200
    assert result["metrics"]["external_fragmentation"] == 100


def test_unknown_pool_returns_404(client):
    assert client.get("/api/memory/pools/missing").json()["error"]["code"] == "memory_pool_not_found"
    response = allocate(client, "missing", "A", 10)
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "memory_pool_not_found"
    response = release(client, "missing", "A")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "memory_pool_not_found"


def test_memory_strategies_endpoint(client):
    response = client.get("/api/memory/strategies")
    assert response.status_code == 200
    items = response.json()
    assert {item["id"] for item in items} == {"first_fit", "best_fit", "worst_fit"}
    for item in items:
        assert item["name"]
        assert item["description"]
        assert item["tradeoff"]


def test_memory_validation_rejects_bad_requests(client):
    for payload in (
        {"name": "", "total_size": 100, "allocation_unit": 1},
        {"name": "x", "total_size": 0, "allocation_unit": 1},
        {"name": "x", "total_size": 100, "allocation_unit": 0},
        {"name": "x", "total_size": 100, "allocation_unit": 101},
        {"name": "x", "total_size": 100, "allocation_unit": 1, "extra": "no"},
    ):
        response = client.post("/api/memory/pools", json=payload)
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "validation_error"

    pool = create_pool(client)
    for payload in (
        {"process_id": "A", "size": 0, "strategy": "first_fit"},
        {"process_id": "A", "size": 1_000_000_001, "strategy": "first_fit"},
        {"process_id": "A", "size": 10, "strategy": "random_fit"},
        {"process_id": "", "size": 10, "strategy": "first_fit"},
        {"process_id": "A", "size": 10, "strategy": "first_fit", "extra": "no"},
    ):
        response = client.post(
            f"/api/memory/pools/{pool['id']}/allocate", json=payload
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "validation_error"

    response = client.post(f"/api/memory/pools/{pool['id']}/release", json={"process_id": ""})
    assert response.status_code == 422
