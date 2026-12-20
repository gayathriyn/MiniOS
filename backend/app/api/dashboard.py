"""Dashboard aggregate route."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.dependencies import get_db
from app.schemas.simulation import DashboardResponse
from app.services.dashboard_service import build_dashboard

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard", response_model=DashboardResponse)
def dashboard(request: Request, db: Session = Depends(get_db)) -> dict:
    engine = request.app.state.engine
    info = engine.health()
    request.app.state.engine_info = info
    return build_dashboard(db, engine, info)
