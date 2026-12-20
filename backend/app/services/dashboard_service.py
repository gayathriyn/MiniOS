"""Dashboard aggregation from persisted simulations and engine state.

Every number returned here comes from a stored simulation summary, a stored
process row, or a fresh C++ engine snapshot of a stored memory pool.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.timeutils import utcnow_iso
from app.engine.client import EngineClient
from app.models.memory import MemoryPool
from app.models.process import Process
from app.models.simulation import Simulation
from app.services.catalog import KNOWN_SIMULATION_KINDS
from app.services.memory_service import snapshot_pool
from app.services.simulation_service import json_loads_object, simulation_to_summary


def _average(values: list[float]) -> float:
    if not values:
        return 0.0
    return sum(values) / len(values)


def _as_float(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def build_dashboard(
    db: Session,
    engine: EngineClient,
    engine_info: dict[str, Any],
) -> dict[str, Any]:
    total_simulations = int(db.scalar(select(func.count()).select_from(Simulation)) or 0)

    kind_counts = {kind: 0 for kind in KNOWN_SIMULATION_KINDS}
    for kind, count in db.execute(
        select(Simulation.kind, func.count()).group_by(Simulation.kind)
    ).all():
        kind_counts[str(kind)] = int(count)

    recent_rows = db.execute(
        select(Simulation)
        .order_by(Simulation.created_at.desc(), Simulation.id.desc())
        .limit(8)
    ).scalars().all()

    stats_rows = db.execute(select(Simulation.kind, Simulation.summary_json)).all()

    schedule_waits: list[float] = []
    schedule_turns: list[float] = []
    schedule_responses: list[float] = []
    schedule_utils: list[float] = []
    schedule_switches: list[float] = []
    schedule_processes = 0
    schedule_algorithm_runs: dict[str, int] = {}

    memory_alloc_attempts = 0
    memory_alloc_failures = 0
    memory_releases = 0
    memory_release_failures = 0

    vm_runs = 0
    vm_total_references = 0
    vm_total_hits = 0
    vm_total_faults = 0
    vm_hit_ratios: list[float] = []
    vm_fault_ratios: list[float] = []
    vm_algorithm_runs: dict[str, int] = {}

    detection_runs = 0
    deadlocks_found = 0
    bankers_runs = 0
    safe_states = 0
    unsafe_states = 0

    for kind, raw_summary in stats_rows:
        summary = json_loads_object(raw_summary)
        if kind == "schedule":
            wait = _as_float(summary.get("average_waiting_time"))
            turn = _as_float(summary.get("average_turnaround_time"))
            response = _as_float(summary.get("average_response_time"))
            utilization = _as_float(summary.get("cpu_utilization"))
            switches = _as_float(summary.get("context_switches"))
            if None in (wait, turn, response, utilization, switches):
                continue
            assert wait is not None and turn is not None and response is not None
            assert utilization is not None and switches is not None
            schedule_waits.append(wait)
            schedule_turns.append(turn)
            schedule_responses.append(response)
            schedule_utils.append(utilization)
            schedule_switches.append(switches)
            try:
                schedule_processes += int(summary.get("process_count", 0))
            except (TypeError, ValueError):
                pass
            algorithm = summary.get("algorithm")
            if isinstance(algorithm, str):
                schedule_algorithm_runs[algorithm] = (
                    schedule_algorithm_runs.get(algorithm, 0) + 1
                )
        elif kind == "memory_allocate":
            memory_alloc_attempts += 1
            if not summary.get("success"):
                memory_alloc_failures += 1
        elif kind == "memory_release":
            memory_releases += 1
            if not summary.get("success"):
                memory_release_failures += 1
        elif kind == "virtual_memory":
            try:
                reference_count = int(summary.get("reference_count", 0))
                hits = int(summary.get("hits", 0))
                faults = int(summary.get("faults", 0))
            except (TypeError, ValueError):
                continue
            hit_ratio = _as_float(summary.get("hit_ratio"))
            fault_ratio = _as_float(summary.get("fault_ratio"))
            if hit_ratio is None or fault_ratio is None:
                continue
            vm_runs += 1
            vm_total_references += reference_count
            vm_total_hits += hits
            vm_total_faults += faults
            vm_hit_ratios.append(hit_ratio)
            vm_fault_ratios.append(fault_ratio)
            algorithm = summary.get("algorithm")
            if isinstance(algorithm, str):
                vm_algorithm_runs[algorithm] = vm_algorithm_runs.get(algorithm, 0) + 1
        elif kind == "deadlock_detect":
            detection_runs += 1
            if summary.get("deadlocked"):
                deadlocks_found += 1
        elif kind == "bankers":
            bankers_runs += 1
            if summary.get("safe"):
                safe_states += 1
            else:
                unsafe_states += 1

    pools = db.execute(select(MemoryPool).order_by(MemoryPool.created_at.asc())).scalars().all()
    pool_summaries: list[dict[str, Any]] = []
    total_memory = 0
    allocated_memory = 0
    free_memory = 0
    internal_fragmentation = 0
    external_fragmentation = 0
    for pool in pools:
        snapshot = snapshot_pool(pool, engine)
        metrics = snapshot["metrics"]
        total_memory += pool.total_size
        allocated_memory += int(metrics["allocated"])
        free_memory += int(metrics["free"])
        internal_fragmentation += int(metrics["internal_fragmentation"])
        external_fragmentation += int(metrics["external_fragmentation"])
        pool_summaries.append(
            {
                "id": pool.id,
                "name": pool.name,
                "total_size": pool.total_size,
                "allocation_unit": pool.allocation_unit,
                "allocated": metrics["allocated"],
                "free": metrics["free"],
                "internal_fragmentation": metrics["internal_fragmentation"],
                "external_fragmentation": metrics["external_fragmentation"],
                "largest_free_block": metrics["largest_free_block"],
                "free_block_count": metrics["free_block_count"],
                "allocated_block_count": metrics["allocated_block_count"],
                "utilization": metrics["utilization"],
            }
        )

    state_counts = {
        "NEW": 0,
        "READY": 0,
        "RUNNING": 0,
        "WAITING": 0,
        "TERMINATED": 0,
    }
    process_states = db.execute(select(Process.state)).scalars().all()
    for state in process_states:
        state_counts[str(state)] = state_counts.get(str(state), 0) + 1

    engine_payload: dict[str, Any] = {
        "available": bool(engine_info.get("available")),
        "version": engine_info.get("version"),
        "protocol_version": engine_info.get("protocol_version"),
    }
    if not engine_payload["available"] and engine_info.get("error"):
        engine_payload["error"] = engine_info["error"]

    overall_hit_ratio = (
        vm_total_hits / vm_total_references if vm_total_references > 0 else 0.0
    )
    overall_fault_ratio = (
        vm_total_faults / vm_total_references if vm_total_references > 0 else 0.0
    )

    return {
        "total_simulations": total_simulations,
        "simulations_by_kind": kind_counts,
        "recent_simulations": [simulation_to_summary(row) for row in recent_rows],
        "scheduling": {
            "runs": len(schedule_waits),
            "comparisons": kind_counts.get("schedule_compare", 0),
            "total_processes": schedule_processes,
            "average_waiting_time": _average(schedule_waits),
            "average_turnaround_time": _average(schedule_turns),
            "average_response_time": _average(schedule_responses),
            "average_cpu_utilization": _average(schedule_utils),
            "average_context_switches": _average(schedule_switches),
            "algorithm_runs": schedule_algorithm_runs,
        },
        "memory": {
            "pools": len(pools),
            "pool_summaries": pool_summaries,
            "total_memory": total_memory,
            "allocated_memory": allocated_memory,
            "free_memory": free_memory,
            "internal_fragmentation": internal_fragmentation,
            "external_fragmentation": external_fragmentation,
            "allocation_attempts": memory_alloc_attempts,
            "allocation_failures": memory_alloc_failures,
            "releases": memory_releases,
            "release_failures": memory_release_failures,
        },
        "virtual_memory": {
            "runs": vm_runs,
            "total_references": vm_total_references,
            "total_hits": vm_total_hits,
            "total_faults": vm_total_faults,
            "overall_hit_ratio": overall_hit_ratio,
            "overall_fault_ratio": overall_fault_ratio,
            "average_hit_ratio": _average(vm_hit_ratios),
            "average_fault_ratio": _average(vm_fault_ratios),
            "algorithm_runs": vm_algorithm_runs,
        },
        "processes": {
            "total": len(process_states),
            "by_state": state_counts,
        },
        "deadlock": {
            "detection_runs": detection_runs,
            "deadlocks_found": deadlocks_found,
            "bankers_runs": bankers_runs,
            "safe_states": safe_states,
            "unsafe_states": unsafe_states,
        },
        "engine": engine_payload,
        "generated_at": utcnow_iso(),
    }
