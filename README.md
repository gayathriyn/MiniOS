# MiniOS — Operating-System Resource Management Simulator

MiniOS is a portfolio-grade full-stack simulator for operating-system resource
management. Real algorithms run in a compiled **C++20 engine**. A **FastAPI**
backend validates requests, calls the engine over a safe JSON stdin/stdout
protocol, stores history in SQLite and exposes a typed REST API. A **Next.js
15 / React 19 / TypeScript** frontend provides ten interactive pages with
charts, Gantt diagrams, memory maps, frame-by-frame paging, lifecycle controls
and deadlock graphs.

**MiniOS is a simulator, not an operating-system kernel.** It never schedules
real threads, allocates physical memory, replaces real pages or controls real
processes. Every result describes a simulated workload.

![MiniOS dashboard in light theme](docs/screenshots/01-dashboard-light.png)

## Project status (from actual runs)

| Check | Result |
| --- | --- |
| C++ engine configure + Release build | Passed (CMake 4.5.1, Ninja, g++ 13.3.0, C++20) |
| C++ tests (GoogleTest / CTest) | **61/61 passed** |
| Backend tests (Pytest, real engine subprocess) | **107 passed** (1 warning) |
| Frontend typecheck / lint / production build | **Passed**, no lint warnings or errors |
| Frontend unit tests (Vitest) | **46/46 passed** in 6 files |
| Engine and API benchmarks | Measured; see [docs/performance.md](docs/performance.md) |
| Real backend ↔ C++ communication | Verified via `/api/health`, Pytest integration tests and live API benchmark calls |
| Interactive browser workflows | Verified in remote Chromium for all 10 pages; 17 screenshots in `docs/screenshots/` |
| Playwright CLI suite | **Not executed end-to-end**: browser launch failed in this environment with missing `libglib-2.0.so.0` and no root to install system libraries. The 8-test spec lists and typechecks; see limitations below. |
| Windows PowerShell scripts and local validation | **Executed successfully on Windows 11**: setup and development startup passed; MSVC 2022 C++20 engine build passed; CTest 61/61 passed; backend tests 107 passed; frontend tests 46/46 passed; typecheck, lint and production build passed. Windows GitHub Actions workflow authored, not run on GitHub. |
| Docker Compose / Dockerfiles | **Authored, not built or run** (Docker not available) |
| GitHub Actions workflows | **Authored, not run** on GitHub from this environment |

Full details, methodology and caveats are in
[docs/build-report.md](docs/build-report.md) and
[docs/testing-strategy.md](docs/testing-strategy.md). No unexecuted check is
reported as passing.

## Features

- **CPU Scheduling Lab** — FCFS, SJF (non-preemptive), SRTF, Round Robin,
  Priority non-preemptive and Priority preemptive. Gantt chart, per-process
  timings, averages, CPU utilization, throughput, context switches, JSON/CSV
  export. Deterministic tie-breaking and Round Robin boundary ordering.
- **Algorithm Comparison** — run up to six schedulers on the same workload;
  compare waiting/turnaround/response time, CPU utilization, throughput and
  context switches in a table and chart with "Best" badges.
- **Memory Management Lab** — contiguous pools with First Fit, Best Fit and
  Worst Fit; allocation-unit rounding makes internal fragmentation observable;
  block map, metrics, allocation/release audit history; release coalesces
  adjacent free blocks.
- **Virtual Memory Lab** — FIFO, LRU and Optimal page replacement with
  step-by-step frame inspection, hit/fault counts and ratios.
- **Process Management** — simulated process records with a validated
  lifecycle state machine (`NEW`, `READY`, `RUNNING`, `WAITING`, `TERMINATED`)
  and event history. Invalid actions are rejected with `409` and are not
  recorded.
- **Deadlock Analysis** — work-based deadlock detection with
  resource-allocation graph edges and directed cycles; Banker's safety
  algorithm with Need matrix, work trace and safe sequence.
- **Simulation History** — every simulation is stored with input, summary and
  full engine result; filter by kind, inspect details, export JSON or CSV.
- **Dashboard** — live engine/database status, aggregate statistics and recent
  activity.
- **Settings** — light/dark/system theme and validated lab defaults stored in
  browser `localStorage`.
- **Documentation** — in-app overview with anchors plus long-form Markdown in
  `docs/` and interactive Swagger/OpenAPI docs at `/docs` on the backend.

## Architecture

```
Next.js frontend (App Router, React 19, Tailwind CSS, Recharts)
        │  /api/* (proxied by Next.js rewrite to BACKEND_URL)
        ▼
FastAPI backend (Pydantic validation, services, SQLAlchemy + SQLite)
        │  subprocess.run([engine_path], input=json, shell=False, timeout)
        ▼
minios-engine (C++20) — one JSON request on stdin, one JSON envelope on stdout
```

- The engine is stateless and is the only place algorithms run. The backend
  never recomputes results in Python and has **no hardcoded fallback**.
- If the engine is missing, times out or misbehaves, the API returns
  structured errors (`503 engine_unavailable`, `504 engine_timeout`,
  `502 engine_protocol_error`, or `422` with the engine validation code).
- Subprocess calls use an argument list and `shell=False`; request size
  (default 1,000,000 bytes) and timeout (default 5 seconds) are enforced.
- SQLite stores simulation history, memory pools and simulated processes. The
  full engine result is stored so history and exports work without re-running.
- See [docs/architecture.md](docs/architecture.md) for the full design.

### Tech stack

| Layer | Technologies |
| --- | --- |
| Engine | C++20, CMake 3.20+, vendored nlohmann/json 3.11.3, GoogleTest 1.15.2 (tests) |
| Backend | Python 3.12, FastAPI 0.115.6, Uvicorn 0.34.0, Pydantic 2.10.5, SQLAlchemy 2.0.36, SQLite, Pytest 8.3.4, HTTPX 0.28.1 |
| Frontend | Next.js 15.5.29, React 19.3.1, TypeScript 5.7.3, Tailwind CSS 3.4.17, Recharts 3.11.3, lucide-react 1.94.0, Vitest 2.1.8, Testing Library, Playwright 1.66.1 |
| Automation | PowerShell 5.1+ scripts, GitHub Actions workflows, Python benchmark script |

## Repository layout

```
MiniOS/
├── engine/                 C++20 engine, headers, tests, vendored nlohmann/json
├── backend/                FastAPI app, schemas, services, SQLite models, tests
├── frontend/               Next.js pages, components, hooks, lib, tests, e2e
├── docs/                   Architecture, algorithms, API, testing, design,
│   ├── screenshots/        troubleshooting, performance, build report + PNGs
│   └── ...
├── examples/               Ready-to-send API request JSON files + usage
├── scripts/                PowerShell setup/build/test/start scripts,
│                           benchmark.py, scripts/README.md
├── .github/workflows/      Linux CI and Windows validation workflows
├── docker-compose.yml      Local two-container setup (authored, not run here)
├── LICENSE                 MIT
└── README.md
```

## Pages

| Route | Page |
| --- | --- |
| `/` | Dashboard |
| `/scheduling` | CPU Scheduling Lab |
| `/compare` | Algorithm Comparison |
| `/memory` | Memory Management Lab |
| `/virtual-memory` | Virtual Memory Lab |
| `/processes` | Process Management |
| `/deadlock` | Deadlock Analysis |
| `/history` | Simulation History |
| `/settings` | Settings |
| `/docs` | Documentation |

## Quick start

### Prerequisites

- C++20 compiler (g++ 13+, clang++, or MSVC 2022), CMake 3.20+ (Ninja
  optional)
- Python 3.12+
- Node.js 20+ and npm (tested with Node 24)
- Internet access for the first build: CMake fetches GoogleTest v1.15.2 and
  `npm ci` installs frontend dependencies. The engine itself only needs the
  vendored nlohmann/json header.

### Linux / macOS

```bash
# 1. Build the C++ engine (from the MiniOS repository root)
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release -DMINIOS_BUILD_TESTS=ON
cmake --build engine/build
ctest --test-dir engine/build --output-on-failure

# 2. Backend (terminal 1)
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 3. Frontend (terminal 2)
cd frontend
npm ci --no-audit --no-fund
npm run dev
```

Open `http://localhost:3000`. The frontend proxies `/api/*` to
`http://127.0.0.1:8000` by default. Swagger is at
`http://127.0.0.1:8000/docs`.

If the engine is not in `engine/build`, set `MINIOS_ENGINE_PATH` to the
executable path before starting the backend. When set, it is authoritative.

### Windows (PowerShell)

```powershell
# From the MiniOS repository root
pwsh -File scripts/setup.ps1        # venv, pip, npm ci, CMake build + CTest
pwsh -File scripts/run-tests.ps1    # C++, backend, frontend checks
pwsh -File scripts/start-dev.ps1    # backend + frontend windows, opens browser
```

Or run the manual commands: `cmake -S engine -B engine/build
-DMINIOS_BUILD_TESTS=ON`, `cmake --build engine/build --config Release`,
`ctest --test-dir engine/build -C Release --output-on-failure`,
`.venv\Scripts\python.exe -m pip install -r requirements.txt`,
`.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000`, and
`npm ci` + `npm run dev` in `frontend/`.

> **Windows status:** the scripts and the Windows workflow are authored for
> Windows but were **not executed on a Windows machine** during this build.
> See [scripts/README.md](scripts/README.md) and
> [docs/testing-strategy.md](docs/testing-strategy.md). Run
> `scripts/run-tests.ps1` on Windows to validate that path.

## Environment variables

| Variable | Layer | Default | Purpose |
| --- | --- | --- | --- |
| `MINIOS_ENGINE_PATH` | Backend | auto-detect | Explicit engine executable or directory. Authoritative when set. |
| `MINIOS_DATABASE_URL` | Backend | `sqlite:///./minios.db` | SQLAlchemy database URL. Relative paths depend on the backend working directory. |
| `MINIOS_ENGINE_TIMEOUT` | Backend | `5.0` | Engine timeout in seconds (minimum 0.5). |
| `MINIOS_MAX_REQUEST_BYTES` | Backend | `1000000` | HTTP body and engine request limit (minimum 1024). |
| `MINIOS_CORS_ORIGINS` | Backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated browser origins allowed by CORS. |
| `BACKEND_URL` | Frontend | `http://127.0.0.1:8000` | Destination for Next.js `/api/*` rewrite. |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | empty | Direct API base; empty uses same-origin `/api/*` proxy. |
| `NEXT_PUBLIC_API_DOCS_URL` | Frontend | `http://127.0.0.1:8000/docs` | Swagger link shown in the UI. |

`frontend/.env.example` lists the frontend variables. No credentials are
stored in the repository. To use a separate database for experiments:

```bash
MINIOS_DATABASE_URL=sqlite:////tmp/minios-dev.db .venv/bin/python -m uvicorn app.main:app --port 8000
```

## Testing and quality checks

```bash
# C++ (from repository root)
ctest --test-dir engine/build --output-on-failure

# Backend
cd backend && .venv/bin/python -m pytest -q

# Frontend
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

Current results from the final Linux pass: CTest **61/61**, Pytest **107
passed**, Vitest **46/46**, typecheck/lint/build pass. See
[docs/testing-strategy.md](docs/testing-strategy.md) for what each suite
covers and [docs/build-report.md](docs/build-report.md) for the exact executed
checks.

### Playwright end-to-end tests

```bash
# Start the backend first (engine built), then:
cd frontend
npx playwright install --with-deps chromium
npm run test:e2e
```

The spec `frontend/e2e/minios.spec.ts` contains 8 serial workflows. It lists
and typechecks, but **the Playwright runner could not execute it here**:
Chromium failed to launch with missing shared library `libglib-2.0.so.0`, and
installing system packages needs root access that was not available. All ten
pages were instead verified interactively in a remote Chromium session through
the preview environment; those results and screenshots are recorded in
[docs/testing-strategy.md](docs/testing-strategy.md). The E2E suite should be
validated in CI or on a machine with browser libraries.

## Performance

Real measurements are in [docs/performance.md](docs/performance.md), generated
by `scripts/benchmark.py` on the build machine (Linux gVisor x86_64, 2 logical
CPUs, g++ 13.3.0; 5 timed repetitions after warm-up). Highlights (medians):

- Engine start-up + health: **5.77 ms**.
- Scheduling 500 processes: FCFS **18.43 ms**, Round Robin q=3 **28.00 ms**;
  compare six algorithms on 300 processes **52.12 ms**.
- Page replacement: FIFO 10,000 references / 64 frames **424.3 ms**; LRU
  **375.2 ms**; Optimal 2,000 / 32 frames **52.10 ms**.
- Deadlock detection / Banker's 60 processes x 30 resources: **7.42 ms** /
  **6.67 ms**.
- End-to-end API: Round Robin 500 processes **70.83 ms**; FIFO 5,000
  references **546.7 ms**; Banker's 60x30 **19.54 ms**.

These numbers describe this container only and include per-call process
start-up and JSON I/O. Backend performance tests also assert `< 5000 ms`
completion guards for large workloads.

## Screenshots

All screenshots were captured from the running app and are stored in
[docs/screenshots](docs/screenshots):

| File | View |
| --- | --- |
| `01-dashboard-light.png` | Dashboard, light theme |
| `14-dashboard-dark.png` | Dashboard, dark theme |
| `02-scheduling-fcfs.png` | FCFS result after adding P4 |
| `03-scheduling-round-robin.png` | Round Robin quantum 2 |
| `04-scheduling-compare.png` | Six-algorithm comparison |
| `05-memory-map.png` / `05b-memory-after-release.png` | Memory map before/after release |
| `06-virtual-memory.png` | FIFO page replacement and frame explorer |
| `07-deadlock-detection.png` / `08-bankers.png` | Detection graph and Banker's safe state |
| `09-history.png` / `10-history-detail.png` | History list and detail dialog |
| `11-processes.png` / `12-processes-terminated.png` | Process lifecycle before/after termination |
| `13-settings.png` / `13-settings-dark.png` | Settings in light and dark theme |
| `14-docs.png` | In-app documentation page |

## Examples

`examples/api/` contains ready-to-send request bodies for scheduling,
comparison, memory pools/allocate/release, virtual memory, process creation and
transition, deadlock detection and Banker's algorithm. See
[examples/README.md](examples/README.md) for `curl` and PowerShell usage.

## Docker (authored, not run here)

`docker-compose.yml`, `backend/Dockerfile` and `frontend/Dockerfile` describe a
two-container local setup:

```bash
docker compose up --build
# frontend: http://localhost:3000   backend: http://localhost:8000
```

The backend image builds the C++ engine in a builder stage and stores SQLite
at `/data/minios.db` in a named volume. **Docker was not available in the
build environment, so these files were not built or run.** Validate them on a
machine with Docker before relying on this path.

## Known limitations

- MiniOS is a simulator, not a kernel or production scheduler. Scheduling is
  single-CPU with abstract integer time; there are no real threads, memory
  mappings, pages or processes.
- The memory lab models contiguous dynamic partitioning and is separate from
  the paging lab.
- Optimal page replacement needs future knowledge and exists as a baseline.
- SQLite storage is local and single-backend with no authentication or
  multi-user isolation. Do not expose the backend publicly without adding
  auth and TLS.
- The resource-allocation graph drawing supports up to 10 processes and 10
  resources; larger inputs show the complete edge list and cycles instead.
- The virtual-memory step table shows the first 100 steps; the slider reaches
  all steps. Backend reference strings are capped at 10,000 entries; request
  bodies at 1,000,000 bytes; engine timeout defaults to 5 seconds.
- Playwright E2E runner, Windows scripts/workflow and Docker setup are
  unverified in this environment, as described above.
- Benchmark results are single-machine measurements, not cross-platform
  comparisons.

## Documentation

- [docs/architecture.md](docs/architecture.md) — components, request flow,
  protocol, configuration, security boundaries.
- [docs/algorithms.md](docs/algorithms.md) — exact semantics, tie-breaking,
  formulas, complexity and verified examples.
- [docs/api-reference.md](docs/api-reference.md) — endpoints, payloads, error
  codes and query parameters.
- [docs/testing-strategy.md](docs/testing-strategy.md) — suites, coverage,
  browser verification, limitations.
- [docs/design-decisions.md](docs/design-decisions.md) — why the project is
  built this way.
- [docs/troubleshooting.md](docs/troubleshooting.md) — common setup and error
  fixes.
- [docs/performance.md](docs/performance.md) — generated benchmark report.
- [docs/build-report.md](docs/build-report.md) — final validation results and
  unexecuted checks.
- In-app `/docs` page and Swagger at `http://127.0.0.1:8000/docs`.

## License

MIT — see [LICENSE](LICENSE).
