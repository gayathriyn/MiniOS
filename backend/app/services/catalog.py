"""Static metadata about algorithms and simulation kinds.

This file contains only descriptive metadata, never simulation results.
"""

from __future__ import annotations

ALGORITHM_INFO: list[dict[str, object]] = [
    {
        "id": "fcfs",
        "name": "First Come First Served",
        "preemptive": False,
        "description": "Runs processes in arrival order. Simple, but long jobs can delay many short jobs behind them.",
        "time_complexity": "O(n log n) for arrival sorting, then O(n) simulation.",
        "tie_breaking": "Arrival time, then input order.",
    },
    {
        "id": "sjf",
        "name": "Shortest Job First (non-preemptive)",
        "preemptive": False,
        "description": "Chooses the arrived process with the smallest burst time and runs it to completion.",
        "time_complexity": "O(n^2) with linear ready-queue selection; a heap can reduce selection cost.",
        "tie_breaking": "Shortest burst, then arrival time, then input order.",
    },
    {
        "id": "srtf",
        "name": "Shortest Remaining Time First",
        "preemptive": True,
        "description": "Preempts the running process when an arriving process needs less remaining CPU time.",
        "time_complexity": "O(n^2) with linear ready-queue selection.",
        "tie_breaking": "Shortest remaining time, then arrival time, then input order; equal remaining time does not preempt.",
    },
    {
        "id": "round_robin",
        "name": "Round Robin",
        "preemptive": True,
        "description": "Cycles through ready processes with a fixed time quantum. Good for interactive workloads when the quantum is tuned.",
        "time_complexity": "O(n log n + number of time slices) event-driven simulation.",
        "tie_breaking": "FIFO ready queue; arrivals at a quantum boundary enter before the expired process is requeued.",
    },
    {
        "id": "priority_non_preemptive",
        "name": "Priority Scheduling (non-preemptive)",
        "preemptive": False,
        "description": "Chooses the arrived process with the highest priority and runs it to completion. Lower numeric values mean higher priority.",
        "time_complexity": "O(n^2) with linear ready-queue selection.",
        "tie_breaking": "Lower numeric priority, then arrival time, then input order.",
    },
    {
        "id": "priority_preemptive",
        "name": "Priority Scheduling (preemptive)",
        "preemptive": True,
        "description": "Preempts the running process when a ready process has a strictly higher priority (a lower numeric value).",
        "time_complexity": "O(n^2) with linear ready-queue selection.",
        "tie_breaking": "Lower numeric priority, then arrival time, then input order; equal priority does not preempt.",
    },
]

MEMORY_STRATEGIES: list[dict[str, str]] = [
    {
        "id": "first_fit",
        "name": "First Fit",
        "description": "Scans from the lowest address and allocates the first free block that is large enough.",
        "tradeoff": "Fast placement, but it can leave small holes near the start of memory.",
    },
    {
        "id": "best_fit",
        "name": "Best Fit",
        "description": "Chooses the smallest free block that can hold the rounded allocation.",
        "tradeoff": "Leaves small remainders and must inspect every free block.",
    },
    {
        "id": "worst_fit",
        "name": "Worst Fit",
        "description": "Chooses the largest free block that can hold the rounded allocation.",
        "tradeoff": "Leaves relatively large remainders that may fit later requests.",
    },
]

VIRTUAL_MEMORY_ALGORITHMS: list[dict[str, str]] = [
    {
        "id": "fifo",
        "name": "FIFO",
        "description": "Evicts the page that was loaded first. Hits do not change the eviction order.",
        "time_complexity": "O(r * f) with linear frame lookup in this implementation.",
        "characteristics": "Simple and cheap, but ignores recency and can show Belady's anomaly.",
    },
    {
        "id": "lru",
        "name": "LRU",
        "description": "Evicts the page whose most recent use is farthest in the past.",
        "time_complexity": "O(r * f) with linear frame lookup in this implementation.",
        "characteristics": "Uses recency and usually performs better than FIFO on locality-heavy workloads.",
    },
    {
        "id": "optimal",
        "name": "Optimal (Belady's)",
        "description": "Evicts the page whose next use is farthest in the future, or never used again.",
        "time_complexity": "O(r^2 * f) worst case in this implementation because it looks ahead for each candidate page.",
        "characteristics": "A theoretical baseline that needs future knowledge and cannot be implemented online in general.",
    },
]

KNOWN_SIMULATION_KINDS: tuple[str, ...] = (
    "schedule",
    "schedule_compare",
    "memory_allocate",
    "memory_release",
    "virtual_memory",
    "process_create",
    "process_transition",
    "deadlock_detect",
    "bankers",
)

KIND_LABELS: dict[str, str] = {
    "schedule": "CPU schedule",
    "schedule_compare": "Algorithm comparison",
    "memory_allocate": "Memory allocation",
    "memory_release": "Memory release",
    "virtual_memory": "Page replacement",
    "process_create": "Process creation",
    "process_transition": "Process transition",
    "deadlock_detect": "Deadlock detection",
    "bankers": "Banker's safety check",
}

ALGORITHM_LABELS: dict[str, str] = {
    item["id"]: item["name"] for item in ALGORITHM_INFO  # type: ignore[misc]
}
