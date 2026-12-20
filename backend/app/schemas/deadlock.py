"""Deadlock detection and Banker's algorithm schemas."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import StrictRequest

ResourceAmount = Annotated[int, Field(ge=0, le=1_000_000_000_000)]


class DeadlockBase(StrictRequest):
    processes: list[str] = Field(min_length=1, max_length=100)
    resources: list[str] = Field(min_length=1, max_length=100)
    allocation: list[list[ResourceAmount]]
    available: list[ResourceAmount]

    @field_validator("processes", "resources")
    @classmethod
    def validate_names(cls, names: list[str]) -> list[str]:
        for name in names:
            if not name or len(name) > 64:
                raise ValueError("Each name must be between 1 and 64 characters.")
        if len(names) != len(set(names)):
            raise ValueError("Names must be unique.")
        return names

    @model_validator(mode="after")
    def validate_common_dimensions(self) -> "DeadlockBase":
        process_count = len(self.processes)
        resource_count = len(self.resources)
        if len(self.allocation) != process_count:
            raise ValueError("allocation must have one row per process.")
        for row in self.allocation:
            if len(row) != resource_count:
                raise ValueError("Each allocation row must have one column per resource.")
        if len(self.available) != resource_count:
            raise ValueError("available must have one entry per resource.")
        return self


class DeadlockDetectionRequest(DeadlockBase):
    request: list[list[ResourceAmount]]

    @model_validator(mode="after")
    def validate_request_dimensions(self) -> "DeadlockDetectionRequest":
        if len(self.request) != len(self.processes):
            raise ValueError("request must have one row per process.")
        for row in self.request:
            if len(row) != len(self.resources):
                raise ValueError("Each request row must have one column per resource.")
        return self


class BankersRequest(DeadlockBase):
    maximum: list[list[ResourceAmount]]

    @model_validator(mode="after")
    def validate_maximum_dimensions(self) -> "BankersRequest":
        if len(self.maximum) != len(self.processes):
            raise ValueError("maximum must have one row per process.")
        for row in self.maximum:
            if len(row) != len(self.resources):
                raise ValueError("Each maximum row must have one column per resource.")
        return self


class DeadlockGraphEdge(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    from_node: str = Field(alias="from")
    to: str
    type: str
    units: int


class DetectionStep(BaseModel):
    step: int
    process: str
    work_before: list[int]
    work_after: list[int]
    request: list[int]
    allocation: list[int]


class DeadlockDetectionResult(BaseModel):
    deadlocked: bool
    deadlocked_processes: list[str]
    completed_sequence: list[str]
    work_trace: list[DetectionStep]
    graph_edges: list[DeadlockGraphEdge]
    cycles: list[list[str]]
    explanation: str


class DeadlockDetectionResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    result: DeadlockDetectionResult


class BankerStep(BaseModel):
    step: int
    process: str
    work_before: list[int]
    work_after: list[int]
    need: list[int]


class BankersResult(BaseModel):
    safe: bool
    safe_sequence: list[str]
    need: list[list[int]]
    work_trace: list[BankerStep]
    unfinished_processes: list[str]
    explanation: str


class BankersResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    result: BankersResult
