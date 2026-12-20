"""Persistence helpers for simulation history."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import NotFoundError
from app.core.timeutils import utcnow_iso
from app.models.simulation import Simulation


def json_dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def json_loads_object(raw: str) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        return {}
    return value if isinstance(value, dict) else {}


def record_simulation(
    db: Session,
    *,
    kind: str,
    title: str,
    input_data: dict[str, Any],
    result_data: dict[str, Any],
    summary: dict[str, Any],
    duration_ms: float,
    engine_version: str | None = None,
) -> Simulation:
    simulation = Simulation(
        kind=kind,
        title=title,
        input_json=json_dumps(input_data),
        result_json=json_dumps(result_data),
        summary_json=json_dumps(summary),
        duration_ms=round(float(duration_ms), 3),
        engine_version=engine_version,
        created_at=utcnow_iso(),
    )
    db.add(simulation)
    db.commit()
    db.refresh(simulation)
    return simulation


def simulation_to_summary(simulation: Simulation) -> dict[str, Any]:
    return {
        "id": simulation.id,
        "kind": simulation.kind,
        "title": simulation.title,
        "summary": json_loads_object(simulation.summary_json),
        "duration_ms": simulation.duration_ms,
        "engine_version": simulation.engine_version,
        "created_at": simulation.created_at,
    }


def simulation_to_detail(simulation: Simulation) -> dict[str, Any]:
    detail = simulation_to_summary(simulation)
    detail["input"] = json_loads_object(simulation.input_json)
    detail["result"] = json_loads_object(simulation.result_json)
    return detail


def list_simulations(
    db: Session,
    *,
    kind: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Simulation], int]:
    count_statement = select(func.count()).select_from(Simulation)
    statement = select(Simulation)
    if kind:
        count_statement = count_statement.where(Simulation.kind == kind)
        statement = statement.where(Simulation.kind == kind)
    total = int(db.scalar(count_statement) or 0)
    statement = (
        statement.order_by(Simulation.created_at.desc(), Simulation.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(statement).scalars().all())
    return rows, total


def get_simulation(db: Session, simulation_id: str) -> Simulation:
    simulation = db.get(Simulation, simulation_id)
    if simulation is None:
        raise NotFoundError("simulation_not_found", f"Simulation '{simulation_id}' was not found.")
    return simulation
