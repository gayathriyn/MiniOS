"""Deadlock analysis routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, get_engine
from app.engine.client import EngineClient
from app.schemas.deadlock import (
    BankersRequest,
    BankersResponse,
    DeadlockDetectionRequest,
    DeadlockDetectionResponse,
)
from app.services import deadlock_service

router = APIRouter(prefix="/deadlock", tags=["deadlock"])


@router.post("/detect", response_model=DeadlockDetectionResponse)
def detect_deadlock(
    payload: DeadlockDetectionRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return deadlock_service.run_detection(db, engine, payload)


@router.post("/bankers", response_model=BankersResponse)
def run_bankers(
    payload: BankersRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return deadlock_service.run_bankers(db, engine, payload)
