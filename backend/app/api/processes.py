"""Simulated process management routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, get_engine
from app.engine.client import EngineClient
from app.schemas.process import (
    ProcessCreateRequest,
    ProcessDetail,
    ProcessMutationResponse,
    ProcessSummary,
    ProcessTransitionRequest,
)
from app.services import process_service

router = APIRouter(prefix="/processes", tags=["processes"])


@router.get("", response_model=list[ProcessSummary])
def list_processes(db: Session = Depends(get_db)) -> list[dict]:
    return process_service.list_processes(db)


@router.post(
    "",
    response_model=ProcessMutationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_process(
    payload: ProcessCreateRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return process_service.create_process(db, engine, payload)


@router.get("/{process_id}", response_model=ProcessDetail)
def get_process(process_id: str, db: Session = Depends(get_db)) -> dict:
    return process_service.get_process(db, process_id)


@router.post("/{process_id}/transition", response_model=ProcessMutationResponse)
def transition_process(
    process_id: str,
    payload: ProcessTransitionRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return process_service.transition_process(db, engine, process_id, payload)
