"""Deadlock detection and Banker's algorithm services."""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy.orm import Session

from app.engine.client import EngineClient
from app.schemas.deadlock import BankersRequest, DeadlockDetectionRequest
from app.services.simulation_service import record_simulation


def run_detection(
    db: Session,
    engine: EngineClient,
    payload: DeadlockDetectionRequest,
) -> dict[str, Any]:
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "deadlock",
            "mode": "detect",
            **payload.model_dump(),
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    summary = {
        "mode": "detect",
        "process_count": len(payload.processes),
        "resource_count": len(payload.resources),
        "deadlocked": data["deadlocked"],
        "deadlocked_processes": data["deadlocked_processes"],
        "cycle_count": len(data["cycles"]),
    }
    simulation = record_simulation(
        db,
        kind="deadlock_detect",
        title=f"Deadlock detection for {len(payload.processes)} processes and {len(payload.resources)} resources",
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


def run_bankers(
    db: Session,
    engine: EngineClient,
    payload: BankersRequest,
) -> dict[str, Any]:
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "deadlock",
            "mode": "bankers",
            **payload.model_dump(),
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    summary = {
        "mode": "bankers",
        "process_count": len(payload.processes),
        "resource_count": len(payload.resources),
        "safe": data["safe"],
        "safe_sequence": data["safe_sequence"],
        "unfinished_processes": data["unfinished_processes"],
    }
    simulation = record_simulation(
        db,
        kind="bankers",
        title=f"Banker's safety check for {len(payload.processes)} processes and {len(payload.resources)} resources",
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
