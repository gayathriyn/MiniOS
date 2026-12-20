"""Simulation history schemas."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from app.schemas.common import ErrorDetail


class SimulationSummary(BaseModel):
    id: str
    kind: str
    title: str
    summary: dict[str, Any]
    duration_ms: float
    engine_version: str | None
    created_at: str


class SimulationDetail(SimulationSummary):
    input: dict[str, Any]
    result: dict[str, Any]


class SimulationListResponse(BaseModel):
    items: list[SimulationSummary]
    total: int
    limit: int
    offset: int


class DashboardResponse(BaseModel):
    total_simulations: int
    simulations_by_kind: dict[str, int]
    recent_simulations: list[SimulationSummary]
    scheduling: dict[str, Any]
    memory: dict[str, Any]
    virtual_memory: dict[str, Any]
    processes: dict[str, Any]
    deadlock: dict[str, Any]
    engine: dict[str, Any]
    generated_at: str


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    database: dict[str, Any]
    engine: dict[str, Any]
    time: str


class ErrorEnvelope(BaseModel):
    error: ErrorDetail
