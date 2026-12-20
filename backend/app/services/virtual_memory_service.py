"""Virtual memory service: FIFO, LRU and Optimal page replacement."""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy.orm import Session

from app.engine.client import EngineClient
from app.schemas.virtual_memory import VirtualMemoryRequest
from app.services.catalog import VIRTUAL_MEMORY_ALGORITHMS
from app.services.simulation_service import record_simulation

_VM_LABELS = {item["id"]: item["name"] for item in VIRTUAL_MEMORY_ALGORITHMS}


def run_virtual_memory(
    db: Session,
    engine: EngineClient,
    payload: VirtualMemoryRequest,
) -> dict[str, Any]:
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "virtual_memory",
            "algorithm": payload.algorithm,
            "frames": payload.frames,
            "references": payload.references,
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    summary = {
        "algorithm": data["algorithm"],
        "frames": data["frames"],
        "reference_count": len(data["references"]),
        "hits": data["hits"],
        "faults": data["faults"],
        "hit_ratio": data["hit_ratio"],
        "fault_ratio": data["fault_ratio"],
    }
    label = _VM_LABELS.get(payload.algorithm, payload.algorithm)
    simulation = record_simulation(
        db,
        kind="virtual_memory",
        title=f"{label} with {payload.frames} frames and {len(payload.references)} references",
        input_data=payload.model_dump(),
        result_data=data,
        summary=summary,
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "result": data,
    }
