"""Virtual memory routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_db, get_engine
from app.engine.client import EngineClient
from app.schemas.virtual_memory import (
    VirtualMemoryAlgorithmInfo,
    VirtualMemoryRequest,
    VirtualMemoryRunResponse,
)
from app.services import virtual_memory_service
from app.services.catalog import VIRTUAL_MEMORY_ALGORITHMS

router = APIRouter(prefix="/virtual-memory", tags=["virtual-memory"])


@router.get("/algorithms", response_model=list[VirtualMemoryAlgorithmInfo])
def list_algorithms() -> list[dict[str, str]]:
    return VIRTUAL_MEMORY_ALGORITHMS


@router.post("/run", response_model=VirtualMemoryRunResponse)
def run_virtual_memory(
    payload: VirtualMemoryRequest,
    db: Session = Depends(get_db),
    engine: EngineClient = Depends(get_engine),
) -> dict:
    return virtual_memory_service.run_virtual_memory(db, engine, payload)
