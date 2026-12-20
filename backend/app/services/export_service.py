"""Safe result export as downloadable JSON or CSV content.

Exports are returned as response bodies. No user-controlled path is ever
written to disk, and filenames are built only from known kinds and sanitized
identifiers.
"""

from __future__ import annotations

import csv
import io
import json
from typing import Any

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.timeutils import utcnow_iso
from app.models.simulation import Simulation
from app.services.catalog import KNOWN_SIMULATION_KINDS
from app.services.simulation_service import (
    get_simulation,
    list_simulations,
    simulation_to_detail,
)


def _safe_base_filename(simulation: Simulation) -> str:
    kind = simulation.kind if simulation.kind in KNOWN_SIMULATION_KINDS else "simulation"
    safe_id = "".join(
        character for character in simulation.id if character.isalnum() or character in "-_"
    )[:64] or "result"
    return f"minios-{kind}-{safe_id}"


def _flatten(value: Any, prefix: str, section: str, rows: list[list[str]]) -> None:
    if isinstance(value, dict):
        for key, child in value.items():
            child_prefix = f"{prefix}.{key}" if prefix else str(key)
            _flatten(child, child_prefix, section, rows)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            _flatten(child, f"{prefix}[{index}]", section, rows)
    else:
        rows.append([section, prefix, "" if value is None else str(value)])


def export_simulation(
    db: Session,
    simulation_id: str,
    export_format: str,
) -> tuple[str, str, str]:
    simulation = get_simulation(db, simulation_id)
    detail = simulation_to_detail(simulation)
    base = _safe_base_filename(simulation)

    if export_format == "json":
        content = json.dumps(detail, indent=2, ensure_ascii=False)
        return content, "application/json", f"{base}.json"

    if export_format == "csv":
        rows: list[list[str]] = []
        for key in ("id", "kind", "title", "created_at", "duration_ms", "engine_version"):
            value = detail.get(key)
            rows.append(["metadata", key, "" if value is None else str(value)])
        for key, value in detail["summary"].items():
            _flatten(value, str(key), "summary", rows)
        for key, value in detail["result"].items():
            _flatten(value, str(key), "result", rows)

        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="\n")
        writer.writerow(["section", "path", "value"])
        writer.writerows(rows)
        return buffer.getvalue(), "text/csv; charset=utf-8", f"{base}.csv"

    raise AppError(400, "unsupported_export_format", "Export format must be 'json' or 'csv'.")


def export_history(
    db: Session,
    export_format: str,
    *,
    kind: str | None = None,
) -> tuple[str, str, str]:
    rows, total = list_simulations(db, kind=kind, limit=1000, offset=0)

    if export_format == "json":
        payload = {
            "exported_at": utcnow_iso(),
            "count": len(rows),
            "total": total,
            "items": [simulation_to_detail(row) for row in rows],
        }
        content = json.dumps(payload, indent=2, ensure_ascii=False)
        return content, "application/json", "minios-simulation-history.json"

    if export_format == "csv":
        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="\n")
        writer.writerow(
            [
                "id",
                "kind",
                "title",
                "created_at",
                "duration_ms",
                "engine_version",
                "summary_json",
            ]
        )
        for row in rows:
            writer.writerow(
                [
                    row.id,
                    row.kind,
                    row.title,
                    row.created_at,
                    row.duration_ms,
                    row.engine_version or "",
                    row.summary_json,
                ]
            )
        return buffer.getvalue(), "text/csv; charset=utf-8", "minios-simulation-history.csv"

    raise AppError(400, "unsupported_export_format", "Export format must be 'json' or 'csv'.")
