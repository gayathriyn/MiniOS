"""Memory management routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, get_engine
from app.engine.client import EngineClient
from app.schemas.memory import (
    MemoryAllocateRequest,
    MemoryOperationResponse,
    MemoryPoolCreate,
    MemoryPoolResponse,
    MemoryReleaseRequest,
    MemoryStrategyInfo,
)
from app.services import memory_service
from app.services.catalog import MEMORY_STRATEGIES

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("/strategies", response_model=list[MemoryStrategyInfo])
def list_strategies() -> list[dict[str, str]]:
    return MEMORY_STRATEGIES


@router.post(
    "/pools",
    response_model=MemoryPoolResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_pool(
    payload: MemoryPoolCreate,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return memory_service.create_pool(db, engine, payload)


@router.get("/pools", response_model=list[MemoryPoolResponse])
def list_pools(
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> list[dict]:
    return memory_service.list_pools(db, engine)


@router.get("/pools/{pool_id}", response_model=MemoryPoolResponse)
def get_pool(
    pool_id: str,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return memory_service.get_pool(db, engine, pool_id)


@router.post("/pools/{pool_id}/allocate", response_model=MemoryOperationResponse)
def allocate(
    pool_id: str,
    payload: MemoryAllocateRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return memory_service.allocate(db, engine, pool_id, payload)


@router.post("/pools/{pool_id}/release", response_model=MemoryOperationResponse)
def release(
    pool_id: str,
    payload: MemoryReleaseRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return memory_service.release(db, engine, pool_id, payload)
