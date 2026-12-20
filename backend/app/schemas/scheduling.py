"""CPU scheduling request and response schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import StrictRequest

SchedulingAlgorithm = Literal[
    "fcfs",
    "sjf",
    "srtf",
    "round_robin",
    "priority_non_preemptive",
    "priority_preemptive",
]


class ProcessInput(StrictRequest):
    id: str = Field(min_length=1, max_length=64)
    arrival_time: int = Field(ge=0, le=1_000_000_000_000)
    burst_time: int = Field(ge=1, le=1_000_000_000)
    priority: int = Field(default=0, ge=-1_000_000_000, le=1_000_000_000)


def _check_unique_process_ids(processes: list[ProcessInput]) -> None:
    ids = [process.id for process in processes]
    if len(ids) != len(set(ids)):
        raise ValueError("Process ids must be unique.")


class ScheduleRequest(StrictRequest):
    algorithm: SchedulingAlgorithm
    quantum: int = Field(default=2, ge=1, le=1_000_000_000)
    processes: list[ProcessInput] = Field(min_length=1, max_length=1000)

    @model_validator(mode="after")
    def validate_processes(self) -> "ScheduleRequest":
        _check_unique_process_ids(self.processes)
        return self


class ScheduleCompareRequest(StrictRequest):
    algorithms: list[SchedulingAlgorithm] = Field(min_length=1, max_length=6)
    quantum: int = Field(default=2, ge=1, le=1_000_000_000)
    processes: list[ProcessInput] = Field(min_length=1, max_length=1000)

    @model_validator(mode="after")
    def validate_request(self) -> "ScheduleCompareRequest":
        _check_unique_process_ids(self.processes)
        if len(self.algorithms) != len(set(self.algorithms)):
            raise ValueError("Algorithms must be unique in a comparison.")
        return self


class ProcessResult(BaseModel):
    id: str
    arrival_time: int
    burst_time: int
    priority: int
    remaining_time: int
    completion_time: int
    waiting_time: int
    turnaround_time: int
    response_time: int


class GanttSegment(BaseModel):
    process_id: str | None
    start: int
    end: int


class ScheduleMetrics(BaseModel):
    average_waiting_time: float
    average_turnaround_time: float
    average_response_time: float
    cpu_utilization: float
    throughput: float
    context_switches: int
    total_time: int
    busy_time: int
    idle_time: int


class ScheduleResult(BaseModel):
    algorithm: str
    quantum: int
    processes: list[ProcessResult]
    gantt: list[GanttSegment]
    metrics: ScheduleMetrics


class ScheduleRunResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    result: ScheduleResult


class ScheduleComparisonResponse(BaseModel):
    simulation_id: str
    created_at: str
    duration_ms: float
    results: list[ScheduleResult]


class AlgorithmInfo(BaseModel):
    id: str
    name: str
    preemptive: bool
    description: str
    time_complexity: str
    tie_breaking: str
