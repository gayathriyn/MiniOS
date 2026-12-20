"""Process lifecycle request and response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import StrictRequest

ProcessAction = Literal["admit", "dispatch", "preempt", "block", "unblock", "terminate"]


class ProcessCreateRequest(StrictRequest):
    name: str = Field(min_length=1, max_length=64)
    priority: int = Field(default=0, ge=-1_000_000_000, le=1_000_000_000)


class ProcessTransitionRequest(StrictRequest):
    action: ProcessAction


class ProcessEventResponse(BaseModel):
    id: int
    action: str
    from_state: str
    to_state: str
    timestamp: str
    note: str


class ProcessSummary(BaseModel):
    id: str
    name: str
    state: str
    priority: int
    created_at: str
    updated_at: str


class ProcessDetail(ProcessSummary):
    events: list[ProcessEventResponse]


class ProcessMutationResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    process: ProcessDetail
