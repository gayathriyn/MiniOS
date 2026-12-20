#!/usr/bin/env python3
"""Reproducible performance measurements for the MiniOS C++ engine.

The script talks to the compiled engine over the same JSON stdin/stdout
protocol the FastAPI backend uses. Process start-up and JSON serialization are
therefore included in every engine timing. With ``--api-url`` it also measures
end-to-end HTTP requests against a running backend (FastAPI, SQLite, engine
subprocess and response serialization).

Usage (from the repository root):

    python scripts/benchmark.py --output docs/performance.md
    python scripts/benchmark.py --api-url http://127.0.0.1:8000 --output docs/performance.md

Only the Python standard library is used.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable


REPO_ROOT = Path(__file__).resolve().parents[1]


def default_engine_path() -> Path:
    build = REPO_ROOT / "engine" / "build"
    for candidate in (build / "minios-engine", build / "minios-engine.exe"):
        if candidate.is_file():
            return candidate
    return build / ("minios-engine.exe" if os.name == "nt" else "minios-engine")


@dataclass
class Measurement:
    name: str
    workload: str
    median_ms: float
    min_ms: float
    max_ms: float
    units: float
    unit_label: str
    note: str


class Engine:
    def __init__(self, path: Path, timeout: float = 60.0) -> None:
        self.path = path
        self.timeout = timeout

    def call(self, payload: dict[str, Any]) -> tuple[dict[str, Any], float, int]:
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        started = time.perf_counter()
        completed = subprocess.run(
            [str(self.path)],
            input=raw,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=self.timeout,
            check=False,
            shell=False,
        )
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        if completed.returncode != 0:
            stderr = completed.stderr.decode("utf-8", errors="replace")[:300]
            raise RuntimeError(
                f"engine exited with {completed.returncode}: {stderr or 'no stderr'}"
            )
        try:
            envelope = json.loads(completed.stdout.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"engine returned invalid JSON: {exc}") from exc
        if envelope.get("ok") is not True or not isinstance(envelope.get("data"), dict):
            raise RuntimeError(f"engine returned an error envelope: {envelope}")
        return envelope["data"], elapsed_ms, len(completed.stdout)


def measure(
    *,
    name: str,
    workload: str,
    run_once: Callable[[], tuple[float, float, str, str]],
    repeats: int,
) -> Measurement:
    # One warm-up call per workload keeps the first-run noise out of the report.
    run_once()
    timings: list[float] = []
    units = 0.0
    unit_label = ""
    notes: list[str] = []
    for _ in range(repeats):
        elapsed_ms, count, label, note = run_once()
        timings.append(elapsed_ms)
        units = count
        unit_label = label
        notes.append(note)
    return Measurement(
        name=name,
        workload=workload,
        median_ms=statistics.median(timings),
        min_ms=min(timings),
        max_ms=max(timings),
        units=units,
        unit_label=unit_label,
        note=notes[-1],
    )


def deterministic_processes(count: int, burst_mod: int = 40) -> list[dict[str, int | str]]:
    return [
        {
            "id": f"P{i}",
            "arrival_time": (i * 7) % 50,
            "burst_time": 1 + (i * 13) % burst_mod,
            "priority": (i * 5) % 10,
        }
        for i in range(count)
    ]


def run_engine_benchmarks(engine: Engine, repeats: int) -> list[Measurement]:
    results: list[Measurement] = []
    processes_500 = deterministic_processes(500)
    processes_300 = deterministic_processes(300)

    # 1. Start-up and protocol overhead.
    def health_once() -> tuple[float, float, str, str]:
        data, elapsed, size = engine.call({"command": "health"})
        if data.get("engine") != "minios-engine":
            raise RuntimeError("unexpected health payload")
        return elapsed, 1, "call", f"{size} bytes response"

    results.append(
        measure(
            name="Engine start-up + health",
            workload="One subprocess call returning the engine health payload",
            run_once=health_once,
            repeats=max(repeats * 5, 20),
        )
    )

    # 2. Single scheduling algorithms on 500 processes.
    for algorithm, label in (
        ("fcfs", "FCFS, 500 processes"),
        ("sjf", "SJF non-preemptive, 500 processes"),
        ("srtf", "SRTF, 500 processes"),
        ("round_robin", "Round Robin q=3, 500 processes"),
        ("priority_non_preemptive", "Priority non-preemptive, 500 processes"),
        ("priority_preemptive", "Priority preemptive, 500 processes"),
    ):
        def schedule_once(algo: str = algorithm) -> tuple[float, float, str, str]:
            data, elapsed, size = engine.call(
                {
                    "command": "schedule",
                    "algorithm": algo,
                    "quantum": 3,
                    "processes": processes_500,
                }
            )
            if len(data["processes"]) != 500:
                raise RuntimeError("scheduling result had the wrong process count")
            if any(item["remaining_time"] != 0 for item in data["processes"]):
                raise RuntimeError("scheduling result left unfinished processes")
            return elapsed, 500, "processes", f"{len(data['gantt'])} Gantt segments, {size} bytes"

        results.append(
            measure(
                name=label,
                workload="One schedule command with deterministic arrivals, bursts and priorities",
                run_once=schedule_once,
                repeats=repeats,
            )
        )

    # 3. Comparison of all six algorithms on one shared workload.
    all_algorithms = [
        "fcfs",
        "sjf",
        "srtf",
        "round_robin",
        "priority_non_preemptive",
        "priority_preemptive",
    ]

    def compare_once() -> tuple[float, float, str, str]:
        data, elapsed, size = engine.call(
            {
                "command": "compare_schedule",
                "algorithms": all_algorithms,
                "quantum": 3,
                "processes": processes_300,
            }
        )
        if len(data["results"]) != len(all_algorithms) or len(data["results"][0]["processes"]) != 300:
            raise RuntimeError("comparison result had the wrong shape")
        return elapsed, 6, "algorithm-runs", f"300 processes per algorithm, {size} bytes"

    results.append(
        measure(
            name="Compare all six schedulers",
            workload="One compare_schedule command for six algorithms over the same 300 processes",
            run_once=compare_once,
            repeats=repeats,
        )
    )

    # 4. Sequential memory operations (each operation is a separate engine call).
    operation_count = 300

    def memory_once() -> tuple[float, float, str, str]:
        data, _, _ = engine.call(
            {
                "command": "memory",
                "total_size": 1_000_000,
                "allocation_unit": 8,
                "operation": {"type": "init"},
            }
        )
        blocks = data["state"]["blocks"]
        total_ms = 0.0
        allocations = 0
        releases = 0
        strategies = ("first_fit", "best_fit", "worst_fit")
        live: list[str] = []
        for index in range(operation_count):
            if index % 4 == 3 and live:
                process_id = live.pop(index % len(live))
                data, elapsed, _ = engine.call(
                    {
                        "command": "memory",
                        "total_size": 1_000_000,
                        "allocation_unit": 8,
                        "blocks": blocks,
                        "operation": {"type": "release", "process_id": process_id},
                    }
                )
                total_ms += elapsed
                if not data["success"] or data["released_size"] <= 0:
                    raise RuntimeError("release failed during benchmark")
                releases += 1
            else:
                process_id = f"B{index}"
                data, elapsed, _ = engine.call(
                    {
                        "command": "memory",
                        "total_size": 1_000_000,
                        "allocation_unit": 8,
                        "blocks": blocks,
                        "operation": {
                            "type": "allocate",
                            "process_id": process_id,
                            "size": 500 + (index * 97) % 4000,
                            "strategy": strategies[index % 3],
                        },
                    }
                )
                total_ms += elapsed
                if not data["success"]:
                    raise RuntimeError(f"allocation failed during benchmark: {data.get('message')}")
                live.append(process_id)
                allocations += 1
            blocks = data["state"]["blocks"]
        metrics = data["metrics"]
        if metrics["allocated"] + metrics["free"] != 1_000_000:
            raise RuntimeError("memory accounting drifted during benchmark")
        return total_ms, operation_count, "operations", f"{allocations} allocations, {releases} releases, {len(blocks)} blocks"

    results.append(
        measure(
            name="Memory allocations and releases",
            workload=f"{operation_count} sequential engine calls mixing First/Best/Worst Fit allocate and release on a 1,000,000-byte pool (unit 8)",
            run_once=memory_once,
            repeats=max(repeats - 1, 3),
        )
    )

    # 5. Page replacement.
    references_10k = [(i * 37 + (i // 11) * 13) % 128 for i in range(10_000)]
    references_fifo_5k = [(i * 37 + (i // 11) * 13) % 128 for i in range(5_000)]

    for algorithm, refs, frame_count in (
        ("fifo", references_10k, 64),
        ("lru", references_10k, 64),
        ("optimal", [(i * 37 + (i // 11) * 13) % 64 for i in range(2_000)], 32),
    ):
        def vm_once(
            algo: str = algorithm,
            reference_string: list[int] = refs,
            frames: int = frame_count,
        ) -> tuple[float, float, str, str]:
            data, elapsed, size = engine.call(
                {
                    "command": "virtual_memory",
                    "algorithm": algo,
                    "frames": frames,
                    "references": reference_string,
                }
            )
            if len(data["steps"]) != len(reference_string):
                raise RuntimeError("page replacement returned the wrong step count")
            if data["hits"] + data["faults"] != len(reference_string):
                raise RuntimeError("page replacement counts do not add up")
            return (
                elapsed,
                len(reference_string),
                "references",
                f"{frames} frames, {data['faults']} faults, {size} bytes",
            )

        results.append(
            measure(
                name=f"Page replacement {algorithm.upper()}",
                workload=f"{len(refs):,} references with {frame_count} frames",
                run_once=vm_once,
                repeats=repeats,
            )
        )

    # 6. Deadlock detection and Banker's safety check.
    process_count = 60
    resource_count = 30
    names = [f"P{i}" for i in range(process_count)]
    resources = [f"R{j}" for j in range(resource_count)]

    def detect_once() -> tuple[float, float, str, str]:
        allocation = [[0 for _ in range(resource_count)] for _ in range(process_count)]
        for i in range(process_count):
            allocation[i][i % resource_count] = 1
        request = [
            [0 if (i + j) % 4 == 0 else 0 for j in range(resource_count)]
            for i in range(process_count)
        ]
        # Every process needs one extra unit of resource (i % resource_count):
        # the engine must run the full work pass before reporting deadlock.
        for i in range(process_count):
            request[i][i % resource_count] = 1
        data, elapsed, size = engine.call(
            {
                "command": "deadlock",
                "mode": "detect",
                "processes": names,
                "resources": resources,
                "allocation": allocation,
                "request": request,
                "available": [10 for _ in range(resource_count)],
            }
        )
        if len(data["work_trace"]) == 0:
            raise RuntimeError("deadlock detection returned no work trace")
        return (
            elapsed,
            process_count,
            "processes",
            f"{resource_count} resources, deadlocked={data['deadlocked']}, {len(data['graph_edges'])} edges, {size} bytes",
        )

    results.append(
        measure(
            name="Deadlock detection",
            workload="60 processes, 30 resources, allocation/request matrix work pass",
            run_once=detect_once,
            repeats=repeats,
        )
    )

    def bankers_once() -> tuple[float, float, str, str]:
        allocation = [[0 for _ in range(resource_count)] for _ in range(process_count)]
        maximum = [[(i + j) % 4 for j in range(resource_count)] for i in range(process_count)]
        data, elapsed, size = engine.call(
            {
                "command": "deadlock",
                "mode": "bankers",
                "processes": names,
                "resources": resources,
                "allocation": allocation,
                "maximum": maximum,
                "available": [10 for _ in range(resource_count)],
            }
        )
        if len(data["safe_sequence"]) != process_count or not data["safe"]:
            raise RuntimeError("Banker's benchmark workload was not evaluated as safe")
        return (
            elapsed,
            process_count,
            "processes",
            f"{resource_count} resources, safe sequence length {len(data['safe_sequence'])}, {size} bytes",
        )

    results.append(
        measure(
            name="Banker's safety check",
            workload="60 processes, 30 resources, Need matrix and safe-sequence search",
            run_once=bankers_once,
            repeats=repeats,
        )
    )

    return results


def http_json(
    url: str, payload: dict[str, Any] | None = None, timeout: float = 30.0
) -> tuple[dict[str, Any], float]:
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method="POST" if data else "GET")
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"HTTP {exc.code} from {url}: {detail}") from exc
    elapsed_ms = (time.perf_counter() - started) * 1000.0
    try:
        decoded = json.loads(body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"invalid JSON from {url}: {exc}") from exc
    return decoded, elapsed_ms


def run_api_benchmarks(api_url: str, repeats: int) -> list[Measurement]:
    base = api_url.rstrip("/")
    results: list[Measurement] = []

    def api_health_once() -> tuple[float, float, str, str]:
        data, elapsed = http_json(f"{base}/api/health")
        if data.get("status") != "ok":
            raise RuntimeError(f"backend health is not ok: {data}")
        return elapsed, 1, "request", "GET /api/health"

    results.append(
        measure(
            name="API health",
            workload="GET /api/health (database check + engine health subprocess)",
            run_once=api_health_once,
            repeats=max(repeats * 3, 12),
        )
    )

    processes_500 = deterministic_processes(500)

    def api_schedule_once() -> tuple[float, float, str, str]:
        data, elapsed = http_json(
            f"{base}/api/scheduling/run",
            {
                "algorithm": "round_robin",
                "quantum": 3,
                "processes": processes_500,
            },
        )
        if len(data["result"]["processes"]) != 500 or not data.get("simulation_id"):
            raise RuntimeError("unexpected scheduling API response")
        return elapsed, 500, "processes", f"Round Robin q=3, 500 processes, stored id {data['simulation_id']}"

    results.append(
        measure(
            name="API schedule run (Round Robin)",
            workload="POST /api/scheduling/run with 500 processes (validation, engine call, SQLite write)",
            run_once=api_schedule_once,
            repeats=repeats,
        )
    )

    references = [(i * 37 + (i // 11) * 13) % 128 for i in range(5_000)]

    def api_vm_once() -> tuple[float, float, str, str]:
        data, elapsed = http_json(
            f"{base}/api/virtual-memory/run",
            {"algorithm": "fifo", "frames": 64, "references": references},
        )
        if len(data["result"]["steps"]) != 5_000 or not data.get("simulation_id"):
            raise RuntimeError("unexpected virtual memory API response")
        return elapsed, 5_000, "references", f"FIFO, 64 frames, stored id {data['simulation_id']}"

    results.append(
        measure(
            name="API virtual memory run (FIFO)",
            workload="POST /api/virtual-memory/run with 5,000 references and 64 frames",
            run_once=api_vm_once,
            repeats=repeats,
        )
    )

    process_count = 60
    resource_count = 30
    bankers_payload = {
        "processes": [f"P{i}" for i in range(process_count)],
        "resources": [f"R{j}" for j in range(resource_count)],
        "allocation": [[0 for _ in range(resource_count)] for _ in range(process_count)],
        "maximum": [[(i + j) % 4 for j in range(resource_count)] for i in range(process_count)],
        "available": [10 for _ in range(resource_count)],
    }

    def api_bankers_once() -> tuple[float, float, str, str]:
        data, elapsed = http_json(f"{base}/api/deadlock/bankers", bankers_payload)
        if len(data["result"]["safe_sequence"]) != process_count or not data.get("simulation_id"):
            raise RuntimeError("unexpected Banker's API response")
        return elapsed, process_count, "processes", f"60 processes x 30 resources, stored id {data['simulation_id']}"

    results.append(
        measure(
            name="API Banker's safety check",
            workload="POST /api/deadlock/bankers with 60 processes and 30 resources",
            run_once=api_bankers_once,
            repeats=repeats,
        )
    )

    return results


def command_output(args: list[str]) -> str:
    try:
        completed = subprocess.run(
            args,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=10,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return completed.stdout.decode("utf-8", errors="replace").strip()


def detect_compiler() -> str:
    for args in (["g++", "--version"], ["clang++", "--version"], ["cl"]):
        output = command_output(args)
        if output:
            return output.splitlines()[0].strip()
    return "not detected"


def format_ms(value: float) -> str:
    if value >= 100:
        return f"{value:,.1f}"
    if value >= 1:
        return f"{value:.2f}"
    return f"{value:.3f}"


def markdown_table(rows: list[Measurement]) -> str:
    lines = [
        "| Workload | Input / operations | Median (ms) | Min (ms) | Max (ms) | Throughput | Notes |",
        "| --- | --- | ---: | ---: | ---: | ---: | --- |",
    ]
    for row in rows:
        throughput = row.units / (row.median_ms / 1000.0) if row.median_ms > 0 else 0.0
        lines.append(
            "| {name} | {workload} | {median} | {minimum} | {maximum} | {throughput:,.0f} {unit}/s | {note} |".format(
                name=row.name,
                workload=row.workload.replace("|", "/"),
                median=format_ms(row.median_ms),
                minimum=format_ms(row.min_ms),
                maximum=format_ms(row.max_ms),
                throughput=throughput,
                unit=row.unit_label,
                note=row.note.replace("|", "/"),
            )
        )
    return "\n".join(lines)


def build_report(
    *,
    engine_path: Path,
    engine_info: dict[str, Any],
    repeats: int,
    engine_rows: list[Measurement],
    api_url: str | None,
    api_rows: list[Measurement],
) -> str:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    cpu_count = os.cpu_count() or 0
    binary_size = engine_path.stat().st_size if engine_path.is_file() else 0
    lines: list[str] = []
    lines.append("# Performance report")
    lines.append("")
    lines.append(
        "This file is generated by `scripts/benchmark.py` from real executions on the machine "
        "described below. Do not edit it by hand; re-run the script on the target hardware."
    )
    lines.append("")
    lines.append(f"- Generated at: {now}")
    lines.append(f"- Host platform: `{platform.platform()}`")
    lines.append(f"- Machine: `{platform.machine()}`")
    lines.append(f"- Processor: `{platform.processor() or 'unknown'}`")
    lines.append(f"- Logical CPUs: {cpu_count}")
    lines.append(f"- Python: {platform.python_version()}")
    lines.append(f"- Compiler: `{detect_compiler()}`")
    lines.append(
        f"- Engine binary: `{engine_path}` ({binary_size:,} bytes), "
        f"engine version `{engine_info.get('version')}`, protocol `{engine_info.get('protocol_version')}`"
    )
    lines.append(f"- Timed repetitions per workload (after one warm-up): {repeats}")
    lines.append("")
    lines.append("## Methodology")
    lines.append("")
    lines.append(
        "Every engine timing is one subprocess start of `minios-engine`, one JSON request on "
        "stdin, the algorithm execution, and JSON serialization on stdout. No shell is used. "
        "The memory workload issues separate engine calls per allocation or release and carries "
        "the block list between calls, as the backend does. The first run of each workload is a "
        "warm-up and is discarded. Medians, minimums and maximums are computed from wall-clock "
        "`time.perf_counter()` measurements. Throughput is the workload unit count divided by "
        "the median duration."
    )
    lines.append("")
    lines.append(
        "These numbers are specific to this machine and are not a comparison against other "
        "hardware. They exclude browser rendering and, for the engine table, FastAPI/SQLite "
        "overhead."
    )
    lines.append("")
    lines.append("## Engine benchmarks")
    lines.append("")
    lines.append(markdown_table(engine_rows))
    lines.append("")
    if api_rows and api_url:
        lines.append("## End-to-end API benchmarks")
        lines.append("")
        lines.append(
            f"Measured against a running backend at `{api_url}`. Each request includes HTTP "
            "handling by FastAPI, request validation by Pydantic, the engine subprocess call, "
            "SQLite persistence of the simulation record, and the JSON response."
        )
        lines.append("")
        lines.append(markdown_table(api_rows))
        lines.append("")
    else:
        lines.append("## End-to-end API benchmarks")
        lines.append("")
        lines.append(
            "Not included in this run because `--api-url` was not supplied. Re-run with "
            "`--api-url http://127.0.0.1:8000` while the backend is running to add the API table."
        )
        lines.append("")
    lines.append("## Reproduce")
    lines.append("")
    lines.append("```bash")
    lines.append("python scripts/benchmark.py --engine engine/build/minios-engine --output docs/performance.md")
    lines.append("python scripts/benchmark.py --engine engine/build/minios-engine \\")
    lines.append("    --api-url http://127.0.0.1:8000 --output docs/performance.md")
    lines.append("```")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--engine", type=Path, default=default_engine_path())
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--repeat", type=int, default=5)
    parser.add_argument("--api-url", default=None)
    args = parser.parse_args()

    engine_path = args.engine.resolve()
    if not engine_path.is_file():
        print(f"Engine binary not found: {engine_path}", file=sys.stderr)
        print("Build it first with scripts/build-engine.ps1 or the CMake commands in the README.", file=sys.stderr)
        return 2
    if args.repeat < 1:
        print("--repeat must be at least 1", file=sys.stderr)
        return 2

    engine = Engine(engine_path)
    try:
        health, _, _ = engine.call({"command": "health"})
    except Exception as exc:  # noqa: BLE001 - report a clear CLI error
        print(f"Engine health check failed: {exc}", file=sys.stderr)
        return 1

    print(f"Engine: {engine_path}")
    print(f"Running {args.repeat} timed repetitions per workload (plus warm-up)...")
    engine_rows = run_engine_benchmarks(engine, args.repeat)

    api_rows: list[Measurement] = []
    if args.api_url:
        print(f"Running end-to-end API benchmarks against {args.api_url} ...")
        api_rows = run_api_benchmarks(args.api_url, min(args.repeat, 5))

    report = build_report(
        engine_path=engine_path,
        engine_info=health,
        repeats=args.repeat,
        engine_rows=engine_rows,
        api_url=args.api_url,
        api_rows=api_rows,
    )

    print()
    print(markdown_table(engine_rows))
    if api_rows:
        print()
        print(markdown_table(api_rows))

    if args.output:
        output_path = args.output if args.output.is_absolute() else (Path.cwd() / args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(report, encoding="utf-8")
        print(f"\nWrote {output_path}")
    else:
        print("\n" + report)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
