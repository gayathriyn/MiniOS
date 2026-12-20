# Algorithms

All algorithms are implemented in C++20 in `engine/src/`. The backend only
validates input and relays the engine's result. This document describes the
exact behaviour, formulas and tie-breaking rules implemented by the engine and
covered by the GoogleTest and backend tests.

## CPU scheduling

### Inputs and conventions

- Time is discrete and measured in integer abstract time units.
- Priority: **lower numeric value means higher priority**.
- Process IDs must be unique, 1..64 characters.
- Backend limits: 1..1000 processes; arrival 0..1,000,000,000,000; burst
  1..1,000,000,000; priority -1,000,000,000..1,000,000,000; quantum
  1..1,000,000,000.
- The Gantt chart contains segments `{process_id, start, end}`. `process_id` is
  `null` for an idle CPU. Adjacent segments for the same process are merged.
- For non-Round-Robin algorithms the returned `quantum` field is `0`;
  Round Robin returns the quantum used.

### Algorithms and tie-breaking

| ID | Algorithm | Preemptive | Selection / preemption rule | Deterministic tie-break |
| --- | --- | --- | --- | --- |
| `fcfs` | First Come First Served | No | Processes run in arrival order. | Arrival time, then input order. |
| `sjf` | Shortest Job First | No | Among arrived processes, choose the smallest burst and run to completion. | Smaller burst, then arrival time, then input order. |
| `srtf` | Shortest Remaining Time First | Yes | On a new arrival, preempt only if the new process has **strictly smaller** remaining time. | Smaller remaining time, then arrival time, then input order. Equal remaining time never preempts. |
| `round_robin` | Round Robin | Yes (quantum) | FIFO ready queue. A process runs until it finishes, its quantum expires, or (for arrivals only) keeps running; Round Robin does not preempt on arrival before the quantum expires. | FIFO; at a quantum boundary, arrivals enter the ready queue **before** the expired process is requeued. |
| `priority_non_preemptive` | Priority (non-preemptive) | No | Among arrived processes, choose the lowest numeric priority and run to completion. | Lower numeric priority, then arrival time, then input order. |
| `priority_preemptive` | Priority (preemptive) | Yes | On a new arrival, preempt only if the new process has a **strictly lower numeric** priority. | Lower numeric priority, then arrival time, then input order. Equal priority never preempts. |

Implementation notes:

- FCFS and the non-preemptive algorithms use linear selection over the ready
  set (`O(n^2)` worst case for selection); FCFS is `O(n log n)` for arrival
  sorting plus a linear pass.
- SRTF and preemptive priority are event-driven: the engine jumps to the next
  arrival or completion instead of stepping one time unit.
- Round Robin is event-driven: it jumps to the next arrival, completion or
  quantum expiry. `O(n log n + number of time slices)` in practice.
- The readiness and boundary rules are regression-tested. For example, with
  `P1(0,5), P2(1,3), P3(2,1)` and quantum 2, the Gantt chart is
  `P1[0,2], P2[2,4], P3[4,5], P1[5,7], P2[7,8], P1[8,9]`. P3 arrives at the
  quantum boundary and enters before P1 is requeued.

### Metrics

For each process:

- `completion_time`: time it finishes.
- `turnaround_time = completion_time - arrival_time`.
- `waiting_time = turnaround_time - burst_time`.
- `response_time = first_start_time - arrival_time` (time until first
  dispatch, not total waiting time).
- `remaining_time` is 0 for every completed process in the result.

For the run:

- `average_waiting_time`, `average_turnaround_time`, `average_response_time`:
  arithmetic mean over all processes (0 when there are none).
- `total_time`: maximum completion time across processes. If the first
  arrival is later than 0, the initial idle gap is included in `total_time`.
- `busy_time`: sum of burst times.
- `idle_time = total_time - busy_time`.
- `cpu_utilization = busy_time / total_time` (0 if `total_time` is 0).
- `throughput = process_count / total_time`.
- `context_switches`: number of transitions between different processes,
  excluding the initial dispatch. Idle time is not counted as a switch.

### Comparison command

`compare_schedule` runs the requested list of algorithms on the same process
input and returns `{ "results": [...] }`. The backend accepts 1..6 unique
algorithm IDs and stores all results in one simulation record.

## Memory management (contiguous allocation)

The memory lab models one contiguous pool as a list of blocks covering
`[0, total_size)` with no gaps. Each block is
`{start, size, process_id, requested_size}`; free blocks have `process_id =
null` and `requested_size = 0`.

### Initialization and validation

- `init` creates a single free block of `total_size` with the chosen
  `allocation_unit` (1..1,000,000 and not larger than the pool size; pool
  size up to 1,000,000,000,000 in the engine, API schema allows up to
  1,000,000,000).
- Every request validates that blocks are sorted, contiguous, positive in
  size, cover the whole pool and carry consistent ownership metadata.

### Rounding and strategies

For a request of `size` bytes:

```
needed = ceil(size / allocation_unit) * allocation_unit
```

The **rounded** size is allocated. Internal fragmentation is the difference
between allocated size and requested size.

| ID | Strategy | Placement rule |
| --- | --- | --- |
| `first_fit` | First Fit | Lowest-address free block with `size >= needed`. |
| `best_fit` | Best Fit | Free block with the smallest size that is still `>= needed`. |
| `worst_fit` | Worst Fit | Free block with the largest size. |

If no single free block fits, the engine returns `success: false`,
`error_code: "no_contiguous_block"` and leaves the state unchanged. The
allocation is not split across blocks.

### Release

Release frees **every** block owned by the given process ID and coalesces
adjacent free blocks in one pass. Unknown process ownership returns
`success: false`, `error_code: "process_not_found"`, with state unchanged.
The backend raises `404` for that code (and records the attempt in history).

### Metrics

- `allocated`: sum of allocated block sizes (rounded sizes).
- `free`: sum of free block sizes.
- `internal_fragmentation`: sum over allocated blocks of
  `size - requested_size`.
- `largest_free_block`: maximum free block size.
- `external_fragmentation = free - largest_free_block`.
- `free_block_count`, `allocated_block_count`.
- `utilization = allocated / total_size`.

### Verified walkthrough

Pool 1000 bytes, allocation unit 8 bytes:

1. `A` requests 200 → rounded 200, block `[0,200)`, free 800.
2. `B` requests 300 with Best Fit → rounded 304. Free block is `[200,800)`;
   B gets `[200,504)`, remainder `[504,1000)` is free (496 bytes).
   `allocated=504`, `free=496`, `internal_fragmentation=4`,
   `largest_free_block=496`, `external_fragmentation=0`.
3. Release `A` → `[0,200)` becomes free. It cannot coalesce with the
   remaining free block `[504,1000)` because B occupies `[200,504)`. Free
   total is `200 + 496 = 696`; free blocks are `[0,200)` and `[504,1000)`.
   `largest_free_block=496`, `external_fragmentation=200`.

The backend keeps the pool block list in sync after each successful allocate
or release, and records each operation as a simulation (`memory_allocate` or
`memory_release`). Snapshots on `GET /api/memory/pools/{id}` are computed by
the engine from the stored blocks.

## Virtual memory (page replacement)

- `frames`: 1..1000.
- References: non-negative page numbers up to 1,000,000,000,000. Backend API
  accepts 1..10,000 references; the engine protocol accepts up to 100,000.
- Each step is 1-based and records `page`, `hit`, `fault`, `replaced_page`,
  `frame_index`, `frames_before` and `frames_after` (each frame is a page
  number or `null` for empty).

| ID | Algorithm | Victim selection | Notes |
| --- | --- | --- | --- |
| `fifo` | FIFO | Page loaded first. Hits do **not** change the queue order. | Linear frame lookup `O(r * f)`. Can show Belady's anomaly. |
| `lru` | LRU | Page whose most recent use is farthest in the past. | Linear victim search `O(r * f)`. Hit updates last-used time. |
| `optimal` | Optimal (Belady's) | Page used farthest in the future, or never used again. Ties keep the lowest frame index. | Looks ahead for each candidate page: `O(r^2 * f)` worst case. Theoretical baseline only. |

Metrics: `hits`, `faults`, `hit_ratio = hits / references`,
`fault_ratio = faults / references`. Both ratios are 0 for an empty reference
string (engine-level behaviour).

Verified reference string `[7,0,1,2,0,3,0,4,2,3,0,3,2,1,2,0,1,7,0,1]` with
3 frames under FIFO: **15 faults, 5 hits** (hit ratio 0.25, fault ratio 0.75).

## Process lifecycle

Process records exist only in the MiniOS database; they are simulated records,
not real operating-system processes. The engine validates transitions. Valid
states: `NEW`, `READY`, `RUNNING`, `WAITING`, `TERMINATED`. Valid actions:
`admit`, `dispatch`, `preempt`, `block`, `unblock`, `terminate`.

| Current state | Action | Next state |
| --- | --- | --- |
| `NEW` | `admit` | `READY` |
| `READY` | `dispatch` | `RUNNING` |
| `RUNNING` | `preempt` | `READY` |
| `RUNNING` | `block` | `WAITING` |
| `WAITING` | `unblock` | `READY` |
| `RUNNING` | `terminate` | `TERMINATED` |

- Creating a process calls the engine's `process` command with
  `operation: "create"` and starts in `NEW`.
- Any other state/action pair returns `valid: false`,
  `error_code: "invalid_transition"` from the engine; the backend turns that
  into HTTP `409` and does not add an event. The UI disables invalid actions.
- Unknown states or actions are validation errors.
- In the interactive browser verification, a process completed the path
  `NEW -> READY -> RUNNING -> WAITING -> READY -> RUNNING -> TERMINATED`
  with 7 recorded events, after which all action buttons were disabled.

## Deadlock analysis

### Detection (work-based algorithm + resource-allocation graph)

Input: processes, resources, `allocation` matrix, pending `request` matrix
and `available` vector, with non-negative integers.

1. Set `Work = Available`, all processes unfinished.
2. Repeatedly scan processes in input order. If `Request[i] <= Work` for every
   resource, the process can finish: append it to the completion sequence,
   record a work-trace step, add `Allocation[i]` to `Work`, and mark it
   finished. Repeat until a full pass makes no progress.
3. Every unfinished process is reported in `deadlocked_processes`.
   `deadlocked` is true when that list is non-empty.

The engine also builds resource-allocation graph edges:

- allocation edge: `resource -> process` with `type: "allocation"` and units;
- request edge: `process -> resource` with `type: "request"` and units.

Directed cycles are found by depth-first search and returned in canonical
form (for example `P0, B, P1, A, P0`). Cycle search and reporting are bounded
(100 cycles, 200,000 visits) to keep worst-case run time safe. With multiple
resource units, a cycle in the graph is a diagnostic clue; the work-based
detection algorithm is authoritative for the deadlocked set and the explanation
text says so.

Verified example: processes `P0,P1,P2`, resources `A,B`,
allocation `[[1,0],[0,1],[0,0]]`, request `[[0,1],[1,0],[0,0]]`,
available `[0,0]` → `P2` completes, `P0` and `P1` are deadlocked, with cycle
`P0 -> B -> P1 -> A -> P0`.

### Banker's safety algorithm

Input: `allocation`, `maximum`, `available`.

- `Need[i][j] = Maximum[i][j] - Allocation[i][j]`. If
  `Allocation[i][j] > Maximum[i][j]` for any cell, the engine rejects the
  request with validation code `allocation_exceeds_maximum` (HTTP `422`).
- `Work = Available`. Repeatedly choose the first unfinished process in input
  order whose `Need[i] <= Work`; record `work_before`, `need`, `work_after`,
  add `Allocation[i]` to `Work`, and mark it finished.
- The state is `safe` when every process finishes. `safe_sequence` lists the
  chosen order; otherwise `unfinished_processes` lists what could not finish.

**Unsafe is not deadlocked.** An unsafe state means no completion order can be
guaranteed if every process requests its maximum claim; a deadlock may occur
later, but the current state is not proven deadlocked.

Verified classic example: 5 processes, 3 resources (A, B, C),
allocation `[[0,1,0],[2,0,0],[3,0,2],[2,1,1],[0,0,2]]`,
maximum `[[7,5,3],[3,2,2],[9,0,2],[2,2,2],[4,3,3]]`, available `[3,3,2]` →
safe with sequence `P1, P3, P0, P2, P4`. The sequence is deterministic across
repeated runs.
