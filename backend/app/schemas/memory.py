"""Memory management request and response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import StrictRequest

AllocationStrategy = Literal["first_fit", "best_fit", "worst_fit"]


class MemoryPoolCreate(StrictRequest):
    name: str = Field(min_length=1, max_length=64)
    total_size: int = Field(ge=1, le=1_000_000_000)
    allocation_unit: int = Field(default=1, ge=1, le=1_000_000)

    @model_validator(mode="after")
    def validate_unit(self) -> "MemoryPoolCreate":
        if self.allocation_unit > self.total_size:
            raise ValueError("allocation_unit must not exceed total_size.")
        return self


class MemoryAllocateRequest(StrictRequest):
    process_id: str = Field(min_length=1, max_length=64)
    size: int = Field(ge=1, le=1_000_000_000)
    strategy: AllocationStrategy = "first_fit"


class MemoryReleaseRequest(StrictRequest):
    process_id: str = Field(min_length=1, max_length=64)


class MemoryBlock(BaseModel):
    start: int
    size: int
    process_id: str | None
    requested_size: int


class MemoryState(BaseModel):
    total_size: int
    allocation_unit: int
    blocks: list[MemoryBlock]


class MemoryMetrics(BaseModel):
    allocated: int
    free: int
    internal_fragmentation: int
    external_fragmentation: int
    largest_free_block: int
    free_block_count: int
    allocated_block_count: int
    utilization: float


class MemoryOperationResult(BaseModel):
    success: bool
    error_code: str
    message: str
    state: MemoryState
    metrics: MemoryMetrics
    allocation: MemoryBlock | None
    released_size: int


class MemoryPoolResponse(BaseModel):
    id: str
    name: str
    total_size: int
    allocation_unit: int
    blocks: list[MemoryBlock]
    metrics: MemoryMetrics
    created_at: str
    updated_at: str


class MemoryOperationResponse(BaseModel):
    simulation_id: str
    pool_id: str
    created_at: str
    duration_ms: float
    result: MemoryOperationResult


class MemoryStrategyInfo(BaseModel):
    id: str
    name: str
    description: str
    tradeoff: str
