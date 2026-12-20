"""Virtual memory request and response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import StrictRequest

VirtualMemoryAlgorithm = Literal["fifo", "lru", "optimal"]


class VirtualMemoryRequest(StrictRequest):
    algorithm: VirtualMemoryAlgorithm
    frames: int = Field(ge=1, le=1000)
    references: list[int] = Field(min_length=1, max_length=10000)

    @field_validator("references")
    @classmethod
    def validate_references(cls, references: list[int]) -> list[int]:
        for page in references:
            if page < 0 or page > 1_000_000_000_000:
                raise ValueError("Each page number must be between 0 and 1000000000000.")
        return references


class VirtualMemoryStep(BaseModel):
    step: int
    page: int
    hit: bool
    fault: bool
    replaced_page: int | None
    frame_index: int
    frames_before: list[int | None]
    frames_after: list[int | None]


class VirtualMemoryResult(BaseModel):
    algorithm: str
    frames: int
    references: list[int]
    steps: list[VirtualMemoryStep]
    hits: int
    faults: int
    hit_ratio: float
    fault_ratio: float


class VirtualMemoryRunResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    result: VirtualMemoryResult


class VirtualMemoryAlgorithmInfo(BaseModel):
    id: str
    name: str
    description: str
    time_complexity: str
    characteristics: str
