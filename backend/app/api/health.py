"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.core.timeutils import utcnow_iso
from app.schemas.simulation import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health(request: Request, db: Session = Depends(get_db)) -> dict:
    database_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_ok = False

    info = request.app.state.engine.health()
    request.app.state.engine_info = info
    status = "ok" if database_ok and info.get("available") else "degraded"
    return {
        "status": status,
        "service": "minios-backend",
        "version": "1.0.0",
        "database": {"ok": database_ok},
        "engine": info,
        "time": utcnow_iso(),
    }
