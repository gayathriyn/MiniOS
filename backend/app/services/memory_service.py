"""Memory management service backed by the C++ allocator."""

from __future__ import annotations

import json
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError, ConflictError, EngineProtocolError, NotFoundError
from app.core.timeutils import utcnow_iso
from app.engine.client import EngineClient
from app.models.memory import MemoryPool
from app.schemas.memory import MemoryAllocateRequest, MemoryPoolCreate, MemoryReleaseRequest
from app.services.simulation_service import json_dumps, record_simulation


def _pool_blocks(pool: MemoryPool) -> list[dict[str, Any]]:
    try:
        blocks = json.loads(pool.blocks_json)
    except (TypeError, json.JSONDecodeError) as exc:
        raise EngineProtocolError("Stored memory pool state is not valid JSON.") from exc
    if not isinstance(blocks, list):
        raise EngineProtocolError("Stored memory pool state is not a block list.")
    return blocks


def snapshot_pool(pool: MemoryPool, engine: EngineClient) -> dict[str, Any]:
    data = engine.execute(
        {
            "command": "memory",
            "total_size": pool.total_size,
            "allocation_unit": pool.allocation_unit,
            "blocks": _pool_blocks(pool),
            "operation": {"type": "snapshot"},
        }
    )
    if not data.get("success"):
        raise EngineProtocolError("The C++ engine could not snapshot the memory pool.")
    return data


def _pool_response(pool: MemoryPool, engine: EngineClient) -> dict[str, Any]:
    snapshot = snapshot_pool(pool, engine)
    return {
        "id": pool.id,
        "name": pool.name,
        "total_size": pool.total_size,
        "allocation_unit": pool.allocation_unit,
        "blocks": snapshot["state"]["blocks"],
        "metrics": snapshot["metrics"],
        "created_at": pool.created_at,
        "updated_at": pool.updated_at,
    }


def _get_pool_row(db: Session, pool_id: str) -> MemoryPool:
    pool = db.get(MemoryPool, pool_id)
    if pool is None:
        raise NotFoundError("memory_pool_not_found", f"Memory pool '{pool_id}' was not found.")
    return pool


def create_pool(
    db: Session,
    engine: EngineClient,
    payload: MemoryPoolCreate,
) -> dict[str, Any]:
    existing = db.scalar(select(MemoryPool).where(MemoryPool.name == payload.name))
    if existing is not None:
        raise ConflictError(
            "pool_name_exists", f"A memory pool named '{payload.name}' already exists."
        )

    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "memory",
            "total_size": payload.total_size,
            "allocation_unit": payload.allocation_unit,
            "operation": {"type": "init"},
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    if not data.get("success"):
        raise EngineProtocolError("The C++ engine failed to initialize the memory pool.")

    now = utcnow_iso()
    pool = MemoryPool(
        name=payload.name,
        total_size=payload.total_size,
        allocation_unit=payload.allocation_unit,
        blocks_json=json_dumps(data["state"]["blocks"]),
        created_at=now,
        updated_at=now,
    )
    db.add(pool)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "pool_name_exists", f"A memory pool named '{payload.name}' already exists."
        ) from exc
    db.refresh(pool)

    return {
        "id": pool.id,
        "name": pool.name,
        "total_size": pool.total_size,
        "allocation_unit": pool.allocation_unit,
        "blocks": data["state"]["blocks"],
        "metrics": data["metrics"],
        "created_at": pool.created_at,
        "updated_at": pool.updated_at,
    }


def list_pools(db: Session, engine: EngineClient) -> list[dict[str, Any]]:
    rows = db.execute(
        select(MemoryPool).order_by(MemoryPool.created_at.desc(), MemoryPool.id.desc())
    ).scalars().all()
    return [_pool_response(pool, engine) for pool in rows]


def get_pool(db: Session, engine: EngineClient, pool_id: str) -> dict[str, Any]:
    return _pool_response(_get_pool_row(db, pool_id), engine)


def allocate(
    db: Session,
    engine: EngineClient,
    pool_id: str,
    payload: MemoryAllocateRequest,
) -> dict[str, Any]:
    pool = _get_pool_row(db, pool_id)
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "memory",
            "total_size": pool.total_size,
            "allocation_unit": pool.allocation_unit,
            "blocks": _pool_blocks(pool),
            "operation": {
                "type": "allocate",
                "process_id": payload.process_id,
                "size": payload.size,
                "strategy": payload.strategy,
            },
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0

    if data.get("success"):
        pool.blocks_json = json_dumps(data["state"]["blocks"])
        pool.updated_at = utcnow_iso()

    metrics = data["metrics"]
    summary = {
        "pool_id": pool.id,
        "pool_name": pool.name,
        "process_id": payload.process_id,
        "size": payload.size,
        "strategy": payload.strategy,
        "success": bool(data.get("success")),
        "error_code": data.get("error_code", ""),
        "allocated": metrics["allocated"],
        "free": metrics["free"],
        "internal_fragmentation": metrics["internal_fragmentation"],
        "external_fragmentation": metrics["external_fragmentation"],
        "largest_free_block": metrics["largest_free_block"],
        "free_block_count": metrics["free_block_count"],
        "allocated_block_count": metrics["allocated_block_count"],
        "utilization": metrics["utilization"],
    }
    simulation = record_simulation(
        db,
        kind="memory_allocate",
        title=f"Allocate {payload.size} bytes to {payload.process_id} with {payload.strategy.replace('_', ' ')}",
        input_data={
            "pool_id": pool.id,
            "pool_name": pool.name,
            "total_size": pool.total_size,
            "allocation_unit": pool.allocation_unit,
            **payload.model_dump(),
        },
        result_data=data,
        summary=summary,
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "pool_id": pool.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "result": data,
    }


def release(
    db: Session,
    engine: EngineClient,
    pool_id: str,
    payload: MemoryReleaseRequest,
) -> dict[str, Any]:
    pool = _get_pool_row(db, pool_id)
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "memory",
            "total_size": pool.total_size,
            "allocation_unit": pool.allocation_unit,
            "blocks": _pool_blocks(pool),
            "operation": {"type": "release", "process_id": payload.process_id},
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0

    if data.get("success"):
        pool.blocks_json = json_dumps(data["state"]["blocks"])
        pool.updated_at = utcnow_iso()

    metrics = data["metrics"]
    summary = {
        "pool_id": pool.id,
        "pool_name": pool.name,
        "process_id": payload.process_id,
        "success": bool(data.get("success")),
        "error_code": data.get("error_code", ""),
        "released_size": data.get("released_size", 0),
        "allocated": metrics["allocated"],
        "free": metrics["free"],
        "internal_fragmentation": metrics["internal_fragmentation"],
        "external_fragmentation": metrics["external_fragmentation"],
        "largest_free_block": metrics["largest_free_block"],
        "free_block_count": metrics["free_block_count"],
        "allocated_block_count": metrics["allocated_block_count"],
        "utilization": metrics["utilization"],
    }
    simulation = record_simulation(
        db,
        kind="memory_release",
        title=f"Release blocks owned by {payload.process_id}",
        input_data={
            "pool_id": pool.id,
            "pool_name": pool.name,
            "total_size": pool.total_size,
            "allocation_unit": pool.allocation_unit,
            **payload.model_dump(),
        },
        result_data=data,
        summary=summary,
        duration_ms=duration_ms,
        engine_version=engine.version,
    )

    if not data.get("success"):
        code = str(data.get("error_code") or "release_failed")
        message = str(data.get("message") or "The release operation failed.")
        status = 404 if code == "process_not_found" else 409
        raise AppError(
            status,
            code,
            message,
            details={
                "pool_id": pool.id,
                "process_id": payload.process_id,
                "simulation_id": simulation.id,
            },
        )

    return {
        "simulation_id": simulation.id,
        "pool_id": pool.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "result": data,
    }
