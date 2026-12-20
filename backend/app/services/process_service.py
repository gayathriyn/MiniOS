"""Simulated process lifecycle service.

This service only manipulates database rows that represent simulated
processes. It never touches real operating-system processes.
"""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import ConflictError, EngineProtocolError, NotFoundError
from app.core.timeutils import utcnow_iso
from app.engine.client import EngineClient
from app.models.process import Process, ProcessEvent
from app.schemas.process import ProcessCreateRequest, ProcessTransitionRequest
from app.services.simulation_service import record_simulation


def _event_dict(event: ProcessEvent) -> dict[str, Any]:
    return {
        "id": event.id,
        "action": event.action,
        "from_state": event.from_state,
        "to_state": event.to_state,
        "timestamp": event.timestamp,
        "note": event.note,
    }


def _process_summary(process: Process) -> dict[str, Any]:
    return {
        "id": process.id,
        "name": process.name,
        "state": process.state,
        "priority": process.priority,
        "created_at": process.created_at,
        "updated_at": process.updated_at,
    }


def _process_detail(process: Process) -> dict[str, Any]:
    detail = _process_summary(process)
    detail["events"] = [_event_dict(event) for event in process.events]
    return detail


def _get_process_row(db: Session, process_id: str) -> Process:
    statement = (
        select(Process)
        .options(selectinload(Process.events))
        .where(Process.id == process_id)
    )
    process = db.scalar(statement)
    if process is None:
        raise NotFoundError("process_not_found", f"Process '{process_id}' was not found.")
    return process


def list_processes(db: Session) -> list[dict[str, Any]]:
    rows = db.execute(
        select(Process).order_by(Process.created_at.desc(), Process.id.desc())
    ).scalars().all()
    return [_process_summary(process) for process in rows]


def get_process(db: Session, process_id: str) -> dict[str, Any]:
    return _process_detail(_get_process_row(db, process_id))


def create_process(
    db: Session,
    engine: EngineClient,
    payload: ProcessCreateRequest,
) -> dict[str, Any]:
    started = time.perf_counter()
    data = engine.execute({"command": "process", "operation": "create"})
    duration_ms = (time.perf_counter() - started) * 1000.0
    if not data.get("valid") or data.get("to_state") != "NEW":
        raise EngineProtocolError("The C++ engine did not create a process in NEW state.")

    now = utcnow_iso()
    process = Process(
        name=payload.name,
        state="NEW",
        priority=payload.priority,
        created_at=now,
        updated_at=now,
    )
    process.events.append(
        ProcessEvent(
            action="create",
            from_state="",
            to_state="NEW",
            timestamp=now,
            note=str(data.get("message") or "Process created."),
        )
    )
    db.add(process)
    db.flush()

    simulation = record_simulation(
        db,
        kind="process_create",
        title=f"Create process {payload.name}",
        input_data=payload.model_dump(),
        result_data=data,
        summary={
            "process_id": process.id,
            "name": process.name,
            "priority": process.priority,
            "action": "create",
            "from_state": "",
            "to_state": "NEW",
        },
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "process": _process_detail(process),
    }


def transition_process(
    db: Session,
    engine: EngineClient,
    process_id: str,
    payload: ProcessTransitionRequest,
) -> dict[str, Any]:
    process = _get_process_row(db, process_id)
    previous_state = process.state
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "process",
            "operation": "transition",
            "current_state": previous_state,
            "action": payload.action,
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0

    if not data.get("valid"):
        raise ConflictError(
            "invalid_transition",
            str(data.get("message") or f"Action '{payload.action}' is not allowed from state {previous_state}."),
            details={
                "process_id": process.id,
                "from_state": previous_state,
                "action": payload.action,
            },
        )

    to_state = data.get("to_state")
    if not isinstance(to_state, str) or not to_state:
        raise EngineProtocolError("The C++ engine returned a valid transition without a target state.")

    now = utcnow_iso()
    process.state = to_state
    process.updated_at = now
    process.events.append(
        ProcessEvent(
            action=payload.action,
            from_state=str(data.get("from_state") or previous_state),
            to_state=to_state,
            timestamp=now,
            note=str(data.get("message") or ""),
        )
    )
    db.flush()

    simulation = record_simulation(
        db,
        kind="process_transition",
        title=f"{payload.action.capitalize()} process {process.name}",
        input_data={
            "process_id": process.id,
            "name": process.name,
            "action": payload.action,
        },
        result_data=data,
        summary={
            "process_id": process.id,
            "name": process.name,
            "action": payload.action,
            "from_state": data.get("from_state") or previous_state,
            "to_state": to_state,
        },
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "process": _process_detail(process),
    }
