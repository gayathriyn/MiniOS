"""CPU scheduling service: calls the C++ engine and records history."""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy.orm import Session

from app.engine.client import EngineClient
from app.schemas.scheduling import ScheduleCompareRequest, ScheduleRequest
from app.services.catalog import ALGORITHM_LABELS
from app.services.simulation_service import record_simulation


def _schedule_summary(result: dict[str, Any]) -> dict[str, Any]:
    metrics = result["metrics"]
    return {
        "algorithm": result["algorithm"],
        "process_count": len(result["processes"]),
        "quantum": result["quantum"],
        "average_waiting_time": metrics["average_waiting_time"],
        "average_turnaround_time": metrics["average_turnaround_time"],
        "average_response_time": metrics["average_response_time"],
        "cpu_utilization": metrics["cpu_utilization"],
        "throughput": metrics["throughput"],
        "context_switches": metrics["context_switches"],
        "total_time": metrics["total_time"],
    }


def run_schedule(
    db: Session,
    engine: EngineClient,
    payload: ScheduleRequest,
) -> dict[str, Any]:
    processes = [process.model_dump() for process in payload.processes]
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "schedule",
            "algorithm": payload.algorithm,
            "quantum": payload.quantum,
            "processes": processes,
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    summary = _schedule_summary(data)
    label = ALGORITHM_LABELS.get(payload.algorithm, payload.algorithm)
    simulation = record_simulation(
        db,
        kind="schedule",
        title=f"{label} on {len(payload.processes)} processes",
        input_data=payload.model_dump(),
        result_data=data,
        summary=summary,
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "result": data,
    }


def run_comparison(
    db: Session,
    engine: EngineClient,
    payload: ScheduleCompareRequest,
) -> dict[str, Any]:
    processes = [process.model_dump() for process in payload.processes]
    started = time.perf_counter()
    data = engine.execute(
        {
            "command": "compare_schedule",
            "algorithms": payload.algorithms,
            "quantum": payload.quantum,
            "processes": processes,
        }
    )
    duration_ms = (time.perf_counter() - started) * 1000.0
    results = data["results"]
    summary = {
        "algorithms": list(payload.algorithms),
        "process_count": len(payload.processes),
        "quantum": payload.quantum,
        "results": [
            {
                "algorithm": item["algorithm"],
                "average_waiting_time": item["metrics"]["average_waiting_time"],
                "average_turnaround_time": item["metrics"]["average_turnaround_time"],
                "average_response_time": item["metrics"]["average_response_time"],
                "cpu_utilization": item["metrics"]["cpu_utilization"],
                "throughput": item["metrics"]["throughput"],
                "context_switches": item["metrics"]["context_switches"],
            }
            for item in results
        ],
    }
    simulation = record_simulation(
        db,
        kind="schedule_compare",
        title=f"Compare {len(payload.algorithms)} algorithms on {len(payload.processes)} processes",
        input_data=payload.model_dump(),
        result_data=data,
        summary=summary,
        duration_ms=duration_ms,
        engine_version=engine.version,
    )
    return {
        "simulation_id": simulation.id,
        "created_at": simulation.created_at,
        "duration_ms": simulation.duration_ms,
        "results": results,
    }
