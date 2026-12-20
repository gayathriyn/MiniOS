"""Simulation history, retrieval and export routes."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.services.simulation_service import (
    get_simulation,
    list_simulations,
    simulation_to_detail,
    simulation_to_summary,
)
from app.schemas.simulation import SimulationDetail, SimulationListResponse
from app.services.export_service import export_history, export_simulation

router = APIRouter(prefix="/simulations", tags=["simulations"])


def _export_response(content: str, media_type: str, filename: str) -> Response:
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("", response_model=SimulationListResponse)
def list_history(
    kind: str | None = Query(default=None, max_length=40),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    rows, total = list_simulations(db, kind=kind, limit=limit, offset=offset)
    return {
        "items": [simulation_to_summary(row) for row in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/export")
def export_history_route(
    format: Literal["json", "csv"] = Query(default="json"),
    kind: str | None = Query(default=None, max_length=40),
    db: Session = Depends(get_db),
) -> Response:
    content, media_type, filename = export_history(db, format, kind=kind)
    return _export_response(content, media_type, filename)


@router.get("/{simulation_id}", response_model=SimulationDetail)
def get_simulation_route(simulation_id: str, db: Session = Depends(get_db)) -> dict:
    return simulation_to_detail(get_simulation(db, simulation_id))


@router.get("/{simulation_id}/export")
def export_simulation_route(
    simulation_id: str,
    format: Literal["json", "csv"] = Query(default="json"),
    db: Session = Depends(get_db),
) -> Response:
    content, media_type, filename = export_simulation(db, simulation_id, format)
    return _export_response(content, media_type, filename)
