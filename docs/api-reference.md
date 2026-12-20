# API reference

Base URL for local development: `http://127.0.0.1:8000`. The Next.js
frontend proxies `/api/*` to this backend. Interactive Swagger/OpenAPI
documentation is served at `/docs` (and the schema at `/openapi.json`).

All request and response bodies are JSON. Request bodies reject unknown fields
with `422 validation_error`. Unless noted, successful responses use HTTP 200.

## Error envelope

```json
{
  "error": {
    "code": "validation_error",
    "message": "Request validation failed.",
    "details": [{ "loc": ["body", "processes"], "msg": "...", "type": "..." }]
  }
}
```

| Status | Typical codes | When |
| --- | --- | --- |
| `400` | `invalid_content_length`, `unsupported_export_format` | Malformed `Content-Length` or export format other than `json`/`csv`. |
| `404` | `not_found`, `memory_pool_not_found`, `process_not_found`, `simulation_not_found` | Unknown route or ID. |
| `409` | `pool_name_exists`, `invalid_transition`, release conflict | Duplicate pool name, illegal lifecycle action, or failed release state conflict. |
| `413` | `request_too_large` | HTTP body or engine request exceeds `MINIOS_MAX_REQUEST_BYTES` (default 1,000,000). |
| `422` | `validation_error`, `allocation_exceeds_maximum`, other engine validation codes | Schema validation failure or engine validation rejection. |
| `500` | `internal_error` | Unexpected server error; details are logged, not returned. |
| `502` | `engine_protocol_error` | Engine returned invalid JSON, missed `data`, or exited non-zero unexpectedly. |
| `503` | `engine_unavailable` | Engine binary missing or not executable. No fallback results are produced. |
| `504` | `engine_timeout` | Engine exceeded `MINIOS_ENGINE_TIMEOUT` (default 5 s). |

CORS headers are present on error responses, including `413`, for allowed
origins.

## Health and dashboard

### `GET /api/health`

Returns service, database and engine status. Real example:

```json
{
  "status": "ok",
  "service": "minios-backend",
  "version": "1.0.0",
  "database": { "ok": true },
  "engine": {
    "available": true,
    "version": "1.0.0",
    "protocol_version": 1,
    "commands": ["health", "schedule", "compare_schedule", "memory", "virtual_memory", "process", "deadlock"]
  },
  "time": "2026-12-19T02:44:09.188+00:00"
}
```

`status` is `"degraded"` when the database check or engine health fails.

### `GET /api/dashboard`

Returns aggregated counts and recent activity for the dashboard: engine
status, total simulations, scheduling/memory/paging/process/deadlock summary
statistics, and recent simulations. The dashboard queries the engine for
current pool/process state as needed.

## CPU scheduling

### `GET /api/scheduling/algorithms`

Returns metadata for the six algorithms: `id`, `name`, `preemptive`,
`description`, `time_complexity`, `tie_breaking`.

IDs: `fcfs`, `sjf`, `srtf`, `round_robin`, `priority_non_preemptive`,
`priority_preemptive`.

### `POST /api/scheduling/run`

Request:

```json
{
  "algorithm": "round_robin",
  "quantum": 2,
  "processes": [
    { "id": "P1", "arrival_time": 0, "burst_time": 5, "priority": 2 },
    { "id": "P2", "arrival_time": 1, "burst_time": 3, "priority": 1 },
    { "id": "P3", "arrival_time": 2, "burst_time": 1, "priority": 3 }
  ]
}
```

Constraints: `processes` 1..1000 with unique IDs; `burst_time >= 1`;
`arrival_time >= 0`; `quantum` 1..1,000,000,000 (used only by Round Robin;
default 2). `priority` is optional (default 0); lower numeric value means
higher priority.

Response:

```json
{
  "simulation_id": "uuid",
  "created_at": "2026-12-19T02:44:09.188+00:00",
  "duration_ms": 0.812,
  "result": {
    "algorithm": "round_robin",
    "quantum": 2,
    "processes": [
      {
        "id": "P1", "arrival_time": 0, "burst_time": 5, "priority": 2,
        "remaining_time": 0, "completion_time": 9, "waiting_time": 4,
        "turnaround_time": 9, "response_time": 0
      },
      {
        "id": "P2", "arrival_time": 1, "burst_time": 3, "priority": 1,
        "remaining_time": 0, "completion_time": 8, "waiting_time": 4,
        "turnaround_time": 7, "response_time": 1
      },
      {
        "id": "P3", "arrival_time": 2, "burst_time": 1, "priority": 3,
        "remaining_time": 0, "completion_time": 5, "waiting_time": 2,
        "turnaround_time": 3, "response_time": 2
      }
    ],
    "gantt": [
      { "process_id": "P1", "start": 0, "end": 2 },
      { "process_id": "P2", "start": 2, "end": 4 },
      { "process_id": "P3", "start": 4, "end": 5 },
      { "process_id": "P1", "start": 5, "end": 7 },
      { "process_id": "P2", "start": 7, "end": 8 },
      { "process_id": "P1", "start": 8, "end": 9 }
    ],
    "metrics": {
      "average_waiting_time": 3.3333333333333335,
      "average_turnaround_time": 6.333333333333333,
      "average_response_time": 1.0,
      "cpu_utilization": 1.0,
      "throughput": 0.3333333333333333,
      "context_switches": 5,
      "total_time": 9,
      "busy_time": 9,
      "idle_time": 0
    }
  }
}
```

This example matches the regression test for the Round Robin boundary rule
(`P1(0,5), P2(1,3), P3(2,1)`, quantum 2). `simulation_id`, `created_at` and
`duration_ms` vary per run. Non-Round-Robin results return `quantum: 0`.
`duration_ms` is the measured engine call time.

### `POST /api/scheduling/compare`

Request: `{ "algorithms": ["fcfs", "sjf", "srtf", "round_robin", "priority_non_preemptive", "priority_preemptive"], "quantum": 2, "processes": [...] }`.
`algorithms` must contain 1..6 unique valid IDs. Response has
`{ simulation_id, created_at, duration_ms, results: [<schedule result>, ...] }`.
All results are stored in one `schedule_compare` simulation record.

## Memory management

### `GET /api/memory/strategies`

Metadata for `first_fit`, `best_fit`, `worst_fit`: `id`, `name`,
`description`, `tradeoff`.

### `POST /api/memory/pools`

Creates a pool. `allocation_unit` must not exceed `total_size`.

```json
{ "name": "demo-pool", "total_size": 1000, "allocation_unit": 8 }
```

Response `201`:

```json
{
  "id": "uuid",
  "name": "demo-pool",
  "total_size": 1000,
  "allocation_unit": 8,
  "blocks": [{ "start": 0, "size": 1000, "process_id": null, "requested_size": 0 }],
  "metrics": {
    "allocated": 0, "free": 1000, "internal_fragmentation": 0,
    "external_fragmentation": 0, "largest_free_block": 1000,
    "free_block_count": 1, "allocated_block_count": 0, "utilization": 0.0
  },
  "created_at": "...", "updated_at": "..."
}
```

Duplicate pool names return `409 pool_name_exists`.

### `GET /api/memory/pools`

Returns an array of pool objects (newest first). Each pool's blocks and metrics
come from an engine `snapshot` call on the stored block list.

### `GET /api/memory/pools/{pool_id}`

Returns one pool object in the same shape; `404 memory_pool_not_found` when
missing.

### `POST /api/memory/pools/{pool_id}/allocate`

```json
{ "process_id": "B", "size": 300, "strategy": "best_fit" }
```

The requested size is rounded up to the pool's allocation unit. The example
below continues the walkthrough from [algorithms.md](algorithms.md): process
`A` (200 bytes) is already allocated in the 1000-byte pool, and `B` now
requests 300 bytes with Best Fit. Response:

```json
{
  "simulation_id": "uuid",
  "pool_id": "uuid",
  "created_at": "...",
  "duration_ms": 0.7,
  "result": {
    "success": true,
    "error_code": "",
    "message": "Allocated 304 bytes at offset 200 for process B.",
    "state": {
      "total_size": 1000,
      "allocation_unit": 8,
      "blocks": [
        { "start": 0, "size": 200, "process_id": "A", "requested_size": 200 },
        { "start": 200, "size": 304, "process_id": "B", "requested_size": 300 },
        { "start": 504, "size": 496, "process_id": null, "requested_size": 0 }
      ]
    },
    "metrics": {
      "allocated": 504, "free": 496, "internal_fragmentation": 4,
      "external_fragmentation": 0, "largest_free_block": 496,
      "free_block_count": 1, "allocated_block_count": 2, "utilization": 0.504
    },
    "allocation": { "start": 200, "size": 304, "process_id": "B", "requested_size": 300 },
    "released_size": 0
  }
}
```

If no block fits, HTTP `200` is still returned with `result.success: false`,
`error_code: "no_contiguous_block"`, state unchanged and metrics for the
unchanged pool. The attempt is recorded in history.

### `POST /api/memory/pools/{pool_id}/release`

Request: `{ "process_id": "A" }`. Releases every block owned by that process
and coalesces adjacent free blocks. Success response has the same outer shape
as allocate, with `result.released_size` set. If no blocks belong to the
process, the engine returns `process_not_found` and the API responds `404`
with `error.details` containing `pool_id`, `process_id` and `simulation_id`;
other failed release states return `409`. The failed attempt is recorded in
history.

## Virtual memory

### `GET /api/virtual-memory/algorithms`

Metadata for `fifo`, `lru`, `optimal`: `id`, `name`, `description`,
`time_complexity`, `characteristics`.

### `POST /api/virtual-memory/run`

```json
{ "algorithm": "fifo", "frames": 3, "references": [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1] }
```

`frames` 1..1000; `references` 1..10,000 non-negative integers up to
1,000,000,000,000.

Response:

```json
{
  "simulation_id": "uuid",
  "created_at": "...",
  "duration_ms": 0.4,
  "result": {
    "algorithm": "fifo",
    "frames": 3,
    "references": [7, 0, 1],
    "steps": [
      {
        "step": 1, "page": 7, "hit": false, "fault": true,
        "replaced_page": null, "frame_index": 0,
        "frames_before": [null, null, null],
        "frames_after": [7, null, null]
      }
    ],
    "hits": 5, "faults": 15, "hit_ratio": 0.25, "fault_ratio": 0.75
  }
}
```

The classic 20-reference string above with 3 frames under FIFO yields 15
faults and 5 hits.

## Process management

These endpoints manage simulated process records in the MiniOS database. They
never create, pause or terminate real operating-system processes.

### `GET /api/processes`

Returns an array of process summaries:
`{ id, name, state, priority, created_at, updated_at }`, newest first.

### `POST /api/processes`

Request: `{ "name": "demo-worker", "priority": 2 }` (`name` 1..64 chars;
`priority` optional, default 0). The engine validates creation and the record
starts in `NEW`. Response `201`:

```json
{
  "simulation_id": "uuid",
  "created_at": "...",
  "duration_ms": 0.4,
  "process": {
    "id": "uuid",
    "name": "demo-worker",
    "state": "NEW",
    "priority": 2,
    "created_at": "...",
    "updated_at": "...",
    "events": [
      { "id": 1, "action": "create", "from_state": "", "to_state": "NEW", "timestamp": "...", "note": "..." }
    ]
  }
}
```

### `GET /api/processes/{process_id}`

Returns the process summary plus `events` (ordered event history), or `404`.

### `POST /api/processes/{process_id}/transition`

Request: `{ "action": "admit" }` where action is one of `admit`, `dispatch`,
`preempt`, `block`, `unblock`, `terminate`.

Allowed transitions: `NEW --admit--> READY`, `READY --dispatch--> RUNNING`,
`RUNNING --preempt--> READY`, `RUNNING --block--> WAITING`,
`WAITING --unblock--> READY`, `RUNNING --terminate--> TERMINATED`.

Success response: `{ simulation_id, created_at, duration_ms, process }` with
the updated state and events. An invalid transition returns
`409 invalid_transition`; no event is recorded and the process is unchanged.

## Deadlock analysis

Common input fields: `processes` and `resources` arrays of unique names
(1..100 each, 1..64 chars), `allocation` and `available` matrices/vector with
non-negative integers up to 1,000,000,000,000. Matrix dimensions must match
`len(processes) x len(resources)`.

### `POST /api/deadlock/detect`

Request adds `request` matrix. See `examples/api/deadlock-detect.json`.

Response:

```json
{
  "simulation_id": "uuid",
  "created_at": "...",
  "duration_ms": 0.5,
  "result": {
    "deadlocked": true,
    "deadlocked_processes": ["P0", "P1"],
    "completed_sequence": ["P2"],
    "work_trace": [
      { "step": 1, "process": "P2", "work_before": [0, 0], "work_after": [0, 0], "request": [0, 0], "allocation": [0, 0] }
    ],
    "graph_edges": [
      { "from": "A", "to": "P0", "type": "allocation", "units": 1 },
      { "from": "P0", "to": "B", "type": "request", "units": 1 }
    ],
    "cycles": [["P0", "B", "P1", "A", "P0"]],
    "explanation": "Deadlock detected. ..."
  }
}
```

Cycle lists are node names in order; processes and resources are distinguished
by their configured names.

### `POST /api/deadlock/bankers`

Request adds `maximum` matrix. `allocation[i][j] > maximum[i][j]` returns
`422 allocation_exceeds_maximum`. See `examples/api/deadlock-bankers.json`.

Response result:

```json
{
  "safe": true,
  "safe_sequence": ["P1", "P3", "P0", "P2", "P4"],
  "need": [[7, 4, 3], [1, 2, 2], [6, 0, 0], [0, 1, 1], [4, 3, 1]],
  "work_trace": [
    { "step": 1, "process": "P1", "work_before": [3, 3, 2], "work_after": [5, 3, 2], "need": [1, 2, 2] }
  ],
  "unfinished_processes": [],
  "explanation": "Safe state. A completion order exists: P1 -> P3 -> P0 -> P2 -> P4. ..."
}
```

An unsafe state has `safe: false`, lists `unfinished_processes`, and is not
proof that a deadlock currently exists.

## History and export

### `GET /api/simulations`

Query parameters:

- `kind` (optional): one of `schedule`, `schedule_compare`,
  `memory_allocate`, `memory_release`, `virtual_memory`, `process_create`,
  `process_transition`, `deadlock_detect`, `bankers`.
- `limit`: 1..100, default 20.
- `offset`: >= 0, default 0.

Response: `{ "items": [summary...], "total": n, "limit": 20, "offset": 0 }`.
Each summary has `id`, `kind`, `title`, `summary`, `duration_ms`,
`engine_version`, `created_at`, ordered newest first.

### `GET /api/simulations/{simulation_id}`

Returns the summary fields plus `input` and `result` (stored from the engine
run). `404 simulation_not_found` when missing.

### `GET /api/simulations/{simulation_id}/export?format=json|csv`

Returns a downloadable attachment. JSON contains the full detail object
(`id, kind, title, summary, input, result, ...`). CSV flattens sections into
`section,path,value` rows. Filename pattern:
`minios-<kind>-<id>.json` or `.csv`. Unsupported formats return `400`.

### `GET /api/simulations/export?format=json|csv&kind=...`

Exports up to 1,000 matching history records. JSON returns
`{ exported_at, count, total, items: [detail...] }`. CSV has one row per
simulation with columns `id, kind, title, created_at, duration_ms,
engine_version, summary_json`. Filenames: `minios-simulation-history.json` /
`.csv`.

## Examples and OpenAPI

- Ready-to-send request bodies: `examples/api/*.json` with usage notes in
  `examples/README.md`.
- Swagger UI: `GET /docs`; OpenAPI JSON: `GET /openapi.json`.
- Build/run instructions: main `README.md`.
