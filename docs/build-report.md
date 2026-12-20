# Build and validation report

This report records the checks that were actually executed for the final
MiniOS handoff, with real results. It does not mark unexecuted checks as
passing. See [testing-strategy.md](testing-strategy.md) for coverage details
and [performance.md](performance.md) for full benchmark tables.

## Environment

- Platform: Linux (`Linux-4.19.0-gvisor-x86_64-with-glibc2.39`), x86_64, 2
  logical CPUs (containerized cloud workspace).
- Compiler: `g++ (Ubuntu 13.3.0-6ubuntu2~24.04.1) 13.3.0`.
- Build tools: CMake 4.5.1 and Ninja 1.13.2 (installed in a workspace-local
  tool environment for the final pass), C++20, GoogleTest v1.15.2 fetched by
  CMake, vendored nlohmann/json v3.11.3.
- Python 3.12.3, FastAPI 0.115.6, Uvicorn 0.34.0, Pydantic 2.10.5,
  SQLAlchemy 2.0.36, HTTPX 0.28.1, Pytest 8.3.4.
- Node.js 24.22.1, npm 11.19.1, Next.js 15.5.29, React 19.3.1, TypeScript
  5.7.3, Tailwind CSS 3.4.17, Recharts 3.11.3, Vitest 2.1.8, Playwright
  1.66.1.
- Date of final validation pass: 2026-12-19 (UTC).
- Docker: not available. Windows: not available. `sudo`/system package
  installation: not available.

## Executed checks

| # | Check | Command / method | Result |
| --- | --- | --- | --- |
| 1 | C++ engine configure | `cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release -DMINIOS_BUILD_TESTS=ON` | Passed (exit 0) |
| 2 | C++ engine build | `cmake --build engine/build` | Passed (exit 0); binary `engine/build/minios-engine` |
| 3 | C++ tests | `ctest --test-dir engine/build --output-on-failure` | **61/61 passed** (0.70 s) |
| 4 | Engine health protocol | `echo '{"command":"health"}' \| engine/build/minios-engine` | Returned `ok:true`, version `1.0.0`, protocol 1, all 7 commands |
| 5 | Backend test suite | `cd backend && .venv/bin/python -m pytest -q` | **107 passed**, 1 warning, 14.93 s |
| 6 | Frontend typecheck | `cd frontend && npm run typecheck` | Passed (exit 0) |
| 7 | Frontend lint | `npm run lint` | No ESLint warnings or errors |
| 8 | Frontend unit tests | `npm test` | **46/46 passed** in 6 files |
| 9 | Frontend production build | `npm run build` | Passed (exit 0); Next.js 15.5.29 compiled and generated static pages (13/13) |
| 10 | Real backend ↔ C++ communication | `/api/health` returned `engine.available: true`; Pytest engine integration tests; benchmark API calls returned stored simulation IDs | Confirmed; no Python fallback or hardcoding |
| 11 | Benchmark | `python3 scripts/benchmark.py --engine engine/build/minios-engine --api-url http://127.0.0.1:8000 --output docs/performance.md --repeat 5` | Completed (exit 0); report written to `docs/performance.md` |
| 12 | Interactive browser verification | Cloud Chromium (CDP) against running frontend + backend + engine; details below | Passed for all 10 pages and recorded workflows; screenshots saved |
| 13 | Playwright CLI suite | `npx playwright install chromium` then `npx playwright test -g "dashboard loads"` with backend/frontend running | **Failed at browser launch** (`libglib-2.0.so.0` missing). Not executed end-to-end. |
| 14 | Playwright test discovery and typecheck | `npx playwright test --list`; `npx tsc --noEmit` | 8 tests listed; typecheck exit 0 |
| 15 | Workflow YAML / PowerShell scripts | Authored files | **Not executed** (no Windows/GitHub runner/Docker available) |

## Benchmark summary (real measurements)

Full tables, min/max and methodology are in [performance.md](performance.md).
Machine: Linux gVisor x86_64, 2 logical CPUs, g++ 13.3.0; 5 timed repetitions
after one warm-up; generated `2026-12-19 02:44:33 UTC`.

Selected medians (engine timings include subprocess start and JSON I/O):

- Engine start-up + health: **5.77 ms** median (173 calls/s).
- FCFS 500 processes: **18.43 ms**; SJF 500: 21.50 ms; SRTF 500: 22.76 ms;
  Round Robin q=3 500: **28.00 ms**; priority non-preemptive 500: 20.55 ms;
  priority preemptive 500: 18.52 ms.
- Compare all six schedulers on 300 processes: **52.12 ms**.
- Memory: 300 sequential allocate/release engine calls on a 1,000,000-byte
  pool: **1,985.1 ms** (151 operations/s); includes one process spawn per
  operation.
- FIFO 10,000 references / 64 frames: **424.3 ms** (23,567 references/s);
  LRU same: **375.2 ms**; Optimal 2,000 references / 32 frames: **52.10 ms**.
- Deadlock detection 60 processes x 30 resources: **7.42 ms**; Banker's
  60 x 30: **6.67 ms**.

End-to-end API medians (include FastAPI, Pydantic, engine subprocess, SQLite
write, response serialization):

- `GET /api/health`: **10.17 ms**.
- `POST /api/scheduling/run` Round Robin q=3, 500 processes: **70.83 ms**.
- `POST /api/virtual-memory/run` FIFO, 5,000 references, 64 frames:
  **546.7 ms**.
- `POST /api/deadlock/bankers` 60 processes x 30 resources: **19.54 ms**.

These numbers are specific to this container and are not a comparison with
other hardware. The benchmark wrote real simulation records to a temporary
SQLite database (`/tmp/minios-bench.db`), not to the project tree.

## Interactive browser verification results

The final-pass browser session loaded the dashboard from a fresh browser
context and confirmed the real backend/engine connection
("C++ engine connected."). Documentation page checks were executed in the
final pass; the other workflows in the table were exercised in remote
Chromium during the same build before an environment restart, and their
screenshots remain in `docs/screenshots/`.

| Page / workflow | Verified result | Screenshot(s) |
| --- | --- | --- |
| Dashboard | Heading and four statistics sections render; real engine connected; dark theme captured. | `01-dashboard-light.png`, `14-dashboard-dark.png` |
| CPU Scheduling Lab — FCFS | Added P4 (4, 2, 1): 4 Gantt segments, average waiting time 5.5, CPU utilization 100%. JSON and CSV export downloads fired with filenames `minios-schedule-<id>.json` / `.csv`; fetched export content matched the stored result. | `02-scheduling-fcfs.png` |
| CPU Scheduling Lab — Round Robin | Default example, quantum 2: 8 Gantt segments, average waiting 6, average turnaround 11.33, context switches 7. | `03-scheduling-round-robin.png` |
| Algorithm Comparison | 6 rows, comparison chart, "Best" badges. | `04-scheduling-compare.png` |
| Memory Management Lab | Pool 1000 B, unit 8; A=200 First Fit, B=300 Best Fit → B block 304 B, free 496 B, internal fragmentation 4 B, largest free 496 B; release A → free 696 B; history shows Released. | `05-memory-map.png`, `05b-memory-after-release.png` |
| Virtual Memory Lab | FIFO, classic 20-reference string, 3 frames → 15 faults, 5 hits, 75% / 25%; Next/Last and per-frame stepping work. | `06-virtual-memory.png` |
| Deadlock Analysis | Detection → deadlocked verdict, graph, cycle `P0 → B → P1 → A → P0`; Banker's → safe sequence P1→P3→P0→P2→P4 and Need matrix. | `07-deadlock-detection.png`, `08-bankers.png` |
| Simulation History | 10 rows, detail dialog with Summary and Engine result, export link, Escape closes dialog. | `09-history.png`, `10-history-detail.png` |
| Process Management | Created `e2e-worker-*`; Admit → Dispatch → Block → Unblock → Dispatch → Terminate; 7 events; all six action buttons disabled after termination. | `11-processes.png`, `12-processes-terminated.png` |
| Settings | Theme dark/light applied and persisted after reload; invalid quantum 0 rejected with no saved preference; custom defaults (quantum 4, frames 4, pool 512, unit 16) persisted after reload; reset restored defaults and removed `minios-preferences`. | `13-settings.png`, `13-settings-dark.png` |
| Documentation | Heading and 8-link TOC; Algorithms anchor in viewport and content present; Troubleshooting anchor content present; 23 endpoint rows; Swagger link href `http://127.0.0.1:8000/docs`. | `14-docs.png` |

Screenshot total: 17 PNG files in `docs/screenshots/`.

## Failed or unexecuted checks (known limitations)

1. **Playwright E2E runner: not executed end-to-end.** The Chromium browser
   downloaded, but launching it failed with missing `libglib-2.0.so.0` (no
   root to install system libraries). A single smoke test failed at launch;
   the remaining tests did not run. The 8-test spec is included, lists
   correctly and typechecks, and was updated to match the verified UI
   behaviour, but it remains unverified by the runner until executed in CI or
   on a machine with browser libraries.
2. **Windows validation: pending.** PowerShell scripts
   (`setup.ps1`, `build-engine.ps1`, `run-tests.ps1`, `start-dev.ps1`) and
   `.github/workflows/windows.yml` are delivered, but were not run on Windows.
   No local PowerShell parser was available to syntax-check them.
3. **Docker: not verified.** `docker-compose.yml` and both Dockerfiles were
   authored; Docker was not available to build or run them.
4. **GitHub Actions: not run.** Linux and Windows workflow files are included;
   no GitHub runner execution occurred from this workspace.
5. **Remote-browser caveats.** Downloads were verified through the download
   event and in-page fetch because `download.saveAs` could not access the
   remote temporary path. Interactive checks were scripted manual flows, not
   the Playwright test suite, and do not cover every browser or viewport size.
6. **Package extraction verification: passed.** `MiniOS-Complete.zip` (4.8 MB,
   200 files) was extracted into a clean directory; no excluded generated
   directories or files were present, all key files were present, and the
   engine built and passed **61/61** CTest tests from the extracted source.

## Scope limitations

- MiniOS is a simulator, not a kernel; it has no real scheduling, memory
  allocation, paging or process control.
- Single CPU, abstract integer time units.
- Contiguous memory lab is separate from the paging lab.
- Optimal page replacement is a theoretical benchmark requiring future
  knowledge.
- SQLite has no authentication or multi-user isolation; intended for local
  use.
- Resource graph drawing in the UI is limited to 10 processes and 10
  resources; larger inputs show edge lists and cycles.
- The virtual-memory step table shows the first 100 steps; the slider reaches
  all steps. Backend reference strings are capped at 10,000 entries.
- Request body/engine request cap defaults to 1,000,000 bytes; engine timeout
  defaults to 5 seconds.

## How to reproduce the validated Linux checks

From the `MiniOS` repository root, with a C++20 compiler, CMake, Python 3.12+
and Node 20+ (Node 24 used here):

```bash
# 1. C++ engine
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release -DMINIOS_BUILD_TESTS=ON
cmake --build engine/build
ctest --test-dir engine/build --output-on-failure

# 2. Backend
cd backend
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m pytest -q
cd ..

# 3. Frontend
cd frontend
npm ci --no-audit --no-fund
npm run typecheck && npm run lint && npm test && npm run build
cd ..

# 4. Performance report (backend running with a temp database is optional but
#    adds the API table)
python3 scripts/benchmark.py --engine engine/build/minios-engine \
  --api-url http://127.0.0.1:8000 --output docs/performance.md
```

To run the Playwright suite, use a machine with Chromium system libraries or
CI:

```bash
# terminal 1: backend running with the engine present
cd backend && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# terminal 2
cd frontend
npx playwright install --with-deps chromium
npm run test:e2e
```
