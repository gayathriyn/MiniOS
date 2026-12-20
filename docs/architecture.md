# Architecture

MiniOS is a three-layer simulator: a compiled C++20 engine, a FastAPI backend,
and a Next.js frontend. The engine is the only place where algorithms run. The
backend validates input, invokes the engine, persists results and serves the
API. The frontend renders the labs, charts and history.

MiniOS is **not** an operating-system kernel. It does not schedule threads,
allocate physical memory, replace real pages or start real processes. All
state describes a simulated workload.

## Component overview

```
Browser (Next.js App Router, React 19, Tailwind, Recharts)
   |
   |  fetch("/api/...")  (same origin by default)
   v
Next.js rewrite proxy  (/api/:path* -> BACKEND_URL, default http://127.0.0.1:8000)
   |
   v
FastAPI backend
   - Pydantic request validation
   - services: scheduling, memory, virtual_memory, processes, deadlock,
     simulation history/export, dashboard
   - SQLAlchemy + SQLite (simulation history, memory pools, simulated processes)
   |
   |  subprocess.run([engine_path], input=json, shell=False, timeout=5s)
   v
minios-engine (C++20, one JSON request on stdin, one JSON envelope on stdout)
```

### C++ engine

- Source: `engine/src/` (`main.cpp`, `scheduler.cpp`, `memory.cpp`,
  `virtual_memory.cpp`, `process.cpp`, `deadlock.cpp`).
- Public headers: `engine/include/minios/`.
- Dependencies: vendored `nlohmann/json` v3.11.3 in `engine/third_party/`;
  GoogleTest v1.15.2 fetched by CMake for tests.
- Build: CMake 3.20+, C++20, warnings enabled (`/W4 /permissive-` on MSVC,
  `-Wall -Wextra -Wpedantic` elsewhere). The executable is written directly to
  `engine/build/` (including multi-config generators such as Visual Studio).
- The binary is stateless. One invocation handles one command (`schedule`,
  `compare_schedule`, `memory`, `virtual_memory`, `process`, `deadlock`, or
  `health`). The backend sends previous state (for example memory blocks or a
  process's current state) with each request.

### Backend

- FastAPI application factory in `backend/app/main.py`; settings from
  environment variables in `backend/app/core/config.py`.
- Routes under `/api` call service functions in `backend/app/services/`.
  Services call `EngineClient.execute(...)`; they do not reimplement
  algorithms in Python and have no hardcoded result fallback.
- `backend/app/engine/client.py`:
  - resolves the engine from `MINIOS_ENGINE_PATH` when set (authoritative: a
    missing explicit path returns `engine_unavailable`, with no silent
    fallback to another binary);
  - otherwise looks in `engine/build` (including `Release`, `Debug`,
    `RelWithDebInfo`, `MinSizeRel` subdirectories) and on `PATH`;
  - rejects requests larger than `MINIOS_MAX_REQUEST_BYTES` (default
    1,000,000) before starting a subprocess;
  - runs the executable with an argument list and `shell=False`;
  - enforces `MINIOS_ENGINE_TIMEOUT` (default 5.0 s, minimum 0.5 s);
  - parses one JSON envelope and maps failures to structured errors.
- Persistence uses SQLAlchemy 2 and SQLite (`MINIOS_DATABASE_URL`, default
  `sqlite:///./minios.db`). Simulation records keep the input, a summary and
  the full engine result; memory pools keep their block list and metadata;
  simulated processes keep state and an ordered event history. Each backend
  test uses a fresh temporary database.
- Export endpoints return response bodies (no files written to disk).
  Filenames are derived from known kinds and sanitized simulation IDs.

### Frontend

- Next.js 15 App Router with React 19, TypeScript strict mode, Tailwind CSS
  and Recharts. Icons come from `lucide-react`.
- `frontend/next.config.ts` proxies `/api/:path*` to `BACKEND_URL` (default
  `http://127.0.0.1:8000`). `NEXT_PUBLIC_API_BASE_URL` can point the browser
  directly at a backend instead; default is empty (same-origin proxy).
- `frontend/lib/api.ts` is the typed fetch client and converts non-OK
  responses into `ApiError` values using the backend error envelope.
- Pages:

| Route | Page | Main behaviour |
| --- | --- | --- |
| `/` | Dashboard | Engine connection state, totals, recent simulations, per-domain summaries. |
| `/scheduling` | CPU Scheduling Lab | Edit processes, run one of six algorithms, Gantt chart, metrics and per-process table, export result. |
| `/compare` | Algorithm Comparison | Run up to six algorithms on the same workload, compare metrics in a table and chart. |
| `/memory` | Memory Management Lab | Create pools, allocate with First/Best/Worst Fit, release processes, view block map, audit log and metrics. |
| `/virtual-memory` | Virtual Memory Lab | Run FIFO/LRU/Optimal, summary statistics and step-by-step frame exploration. |
| `/processes` | Process Management | Create simulated processes and apply lifecycle actions; shows state diagram and event history. |
| `/deadlock` | Deadlock Analysis | Detection with resource-allocation graph, cycles and work trace; Banker's safety check with Need matrix and safe sequence. |
| `/history` | Simulation History | Browse, filter, inspect and export stored simulations. |
| `/settings` | Settings | Theme (light/dark/system) and lab defaults stored in localStorage. |
| `/docs` | Documentation | In-app overview with links to the API docs and these Markdown notes. |

  The History page supports filtering, detail inspection and JSON/CSV export links.
- Browser-only preferences use `localStorage` keys `minios-theme` and
  `minios-preferences`. Settings validates values before saving; "Reset lab
  defaults" clears saved preferences and restores defaults (theme is
  unchanged).

## Request flow example: scheduling run

1. The Scheduling page sends `POST /api/scheduling/run` with `algorithm`,
   `quantum` and `processes`.
2. Next.js proxies the request to FastAPI.
3. Pydantic checks limits, types and unique process IDs. Invalid input returns
   `422` with code `validation_error`.
4. `scheduling_service.run_schedule` calls the engine with a `schedule`
   command.
5. `EngineClient` serializes compact JSON, checks the size cap, starts
   `minios-engine` without a shell, and reads the response envelope.
6. The service stores a simulation record (input, summary, full result,
   duration, engine version) in SQLite.
7. The API returns `{simulation_id, created_at, duration_ms, result}` and the
   page renders the Gantt chart, metrics and process table.

A missing or broken engine produces an error envelope instead of a fake
result: `503 engine_unavailable`, `504 engine_timeout`,
`502 engine_protocol_error`, or `422` with the engine's validation code.

## Engine protocol

Request (single JSON object on stdin, UTF-8):

```json
{ "command": "schedule", "algorithm": "fcfs", "quantum": 2, "processes": [] }
```

Success response on stdout, exit code 0:

```json
{ "ok": true, "data": { } }
```

Validation failure response (exit code 0 for handled validation errors):

```json
{ "ok": false, "error": { "code": "unknown_algorithm", "message": "..." } }
```

Unexpected exceptions return exit code 1 with an error envelope. The engine
never prints log lines to stdout; stdout contains exactly one JSON document.

| Command | Main fields | Result data |
| --- | --- | --- |
| `health` | none | `engine`, `version`, `protocol_version`, `commands` |
| `schedule` | `algorithm`, `quantum` (default 2), `processes` | `algorithm`, `quantum`, `processes`, `gantt`, `metrics` |
| `compare_schedule` | `algorithms`, `quantum`, `processes` | `results` array of schedule results |
| `memory` | `total_size`, `allocation_unit`, `blocks` (except `init`), `operation` (`init`, `allocate`, `release`, `snapshot`) | `success`, `error_code`, `message`, `state`, `metrics`, `allocation`, `released_size` |
| `virtual_memory` | `algorithm`, `frames`, `references` | `algorithm`, `frames`, `references`, `steps`, `hits`, `faults`, `hit_ratio`, `fault_ratio` |
| `process` | `operation` (`create` or `transition`), `current_state`, `action` | `valid`, `action`, `from_state`, `to_state`, `error_code`, `message` |
| `deadlock` | `mode` (`detect` or `bankers`), `processes`, `resources`, `allocation`, `available`, plus `request` or `maximum` | detection or Banker's result object |

Engine-level limits (in addition to backend schema limits): up to 1,000
processes for scheduling, up to 100,000 memory blocks, up to 100,000 page
references in engine protocol (the backend caps API requests at 10,000),
frames 1..1000, and 1..100 processes/resources for deadlock endpoints in the
backend.

## Configuration

| Variable | Layer | Default | Meaning |
| --- | --- | --- | --- |
| `MINIOS_ENGINE_PATH` | Backend | unset (auto-detect) | Explicit engine binary or directory. When set, it is authoritative. |
| `MINIOS_DATABASE_URL` | Backend | `sqlite:///./minios.db` | SQLAlchemy database URL. |
| `MINIOS_ENGINE_TIMEOUT` | Backend | `5.0` | Engine timeout in seconds (clamped to at least 0.5). |
| `MINIOS_MAX_REQUEST_BYTES` | Backend | `1000000` | HTTP and engine request size cap (at least 1024). |
| `MINIOS_CORS_ORIGINS` | Backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed origins. |
| `BACKEND_URL` | Frontend | `http://127.0.0.1:8000` | Destination for the Next.js `/api/*` rewrite. |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | empty | Optional direct API base; empty means same origin `/api/*`. |
| `NEXT_PUBLIC_API_DOCS_URL` | Frontend | `http://127.0.0.1:8000/docs` | Swagger link shown in the UI. |

No credentials are stored in the repository. `.env.example` files contain only
local defaults.

## Error handling and security boundaries

- No shell execution: the engine path is passed as the program in an argument
  list; user input never becomes a command or argument.
- Request size limits exist at the HTTP middleware and engine client layers.
- Timeouts map to `504 engine_timeout`. Invalid JSON, non-zero exit or a
  missing `data` object map to `502 engine_protocol_error`.
- Unexpected exceptions return a generic `500 internal_error`; details stay in
  server logs.
- CORS headers are added after the size middleware so error responses
  (including `413`) still carry them.
- SQLite persistence has no authentication and is intended for local,
  single-user use. Do not expose the backend publicly without adding auth and
  transport security.

## Deployment assets

- `docker-compose.yml` plus `backend/Dockerfile` and `frontend/Dockerfile`
  describe a local two-container setup with a named SQLite volume. These
  files were authored but **not built or run** in the Linux development
  environment because Docker was not available there.
- `.github/workflows/ci.yml` (Linux) and `.github/workflows/windows.yml`
  (Windows) define automated builds and tests. They have not been executed on
  GitHub-hosted runners from this environment.
- `scripts/*.ps1` provide Windows PowerShell setup, engine build, test and
  development-server helpers. They were not executed on Windows here. See
  [testing-strategy.md](testing-strategy.md) and
  [build-report.md](build-report.md) for the exact validation status.
