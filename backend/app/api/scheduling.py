"""CPU scheduling routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, get_engine
from app.engine.client import EngineClient
from app.schemas.scheduling import (
    AlgorithmInfo,
    ScheduleCompareRequest,
    ScheduleComparisonResponse,
    ScheduleRequest,
    ScheduleRunResponse,
)
from app.services import scheduling_service
from app.services.catalog import ALGORITHM_INFO

router = APIRouter(prefix="/scheduling", tags=["scheduling"])


@router.get("/algorithms", response_model=list[AlgorithmInfo])
def list_algorithms() -> list[dict[str, object]]:
    return ALGORITHM_INFO


@router.post("/run", response_model=ScheduleRunResponse)
def run_schedule(
    payload: ScheduleRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return scheduling_service.run_schedule(db, engine, payload)


@router.post("/compare", response_model=ScheduleComparisonResponse)
def compare_algorithms(
    payload: ScheduleCompareRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return scheduling_service.run_comparison(db, engine, payload)
