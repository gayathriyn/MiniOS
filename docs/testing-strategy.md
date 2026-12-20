# Testing strategy and validation status

MiniOS is tested at four levels: C++ unit tests, backend unit/integration
tests against the real engine, frontend unit/component tests, and browser
workflows. This page states both what the suites cover and exactly what was
executed during final validation. The date and environment of the final pass
are in [build-report.md](build-report.md).

## Test inventory

| Layer | Tool | Location | Count | Final status |
| --- | --- | --- | --- | --- |
| C++ engine | GoogleTest + CTest | `engine/tests/` | 61 tests in 5 files | **61/61 passed** (0.70 s) |
| Backend | Pytest + HTTPX/FastAPI TestClient | `backend/tests/` | 107 tests in 11 modules | **107 passed**, 1 warning (14.93 s) |
| Frontend | Vitest + React Testing Library | `frontend/tests/` | 46 tests in 6 files | **46/46 passed** |
| Frontend static checks | TypeScript, ESLint, Next build | `frontend/` | 4 commands | **typecheck, lint, build all passed** |
| End-to-end spec | Playwright | `frontend/e2e/minios.spec.ts` | 8 serial tests | Listed and typechecked; **not executed** by the Playwright runner in this environment (see below) |
| Performance | `scripts/benchmark.py` + Pytest guards | `docs/performance.md` | 14 engine + 4 API workloads | **Measured**; report generated from real runs |

## C++ engine tests (GoogleTest)

Run with CMake and CTest:

```bash
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release -DMINIOS_BUILD_TESTS=ON
cmake --build engine/build
ctest --test-dir engine/build --output-on-failure
```

The 61 tests are in:

- `test_scheduler.cpp` — FCFS, SJF, SRTF, Round Robin, priority
  non-preemptive/preemptive; tie-breaking, quantum boundary ordering, idle
  gaps, metrics, validation errors and duplicate IDs.
- `test_memory.cpp` — initialization, First/Best/Worst Fit, allocation unit
  rounding, internal/external fragmentation, coalescing on release, failed
  allocations leaving state unchanged, validation of malformed block lists.
- `test_virtual_memory.cpp` — FIFO, LRU, Optimal; hits, faults, eviction order,
  frame snapshots, empty reference strings, tie-breaking and validation.
- `test_process.cpp` — every valid transition, every invalid transition,
  action/state validation.
- `test_deadlock.cpp` — work-based detection, graph edges, cycles,
  multi-resource cases, Banker's safe/unsafe states, need matrix, allocation
  exceeding maximum, dimension validation and deterministic sequences.

GoogleTest v1.15.2 is fetched by CMake; the compile tree and test binary are
build artifacts and are not shipped in the source archive.

## Backend tests (Pytest)

Run from `backend/` with its virtual environment. The compiled engine must
exist; the test fixture locates it or fails clearly. Each test gets a fresh
temporary SQLite database; the test fixture redirects the import-time app to a
temporary file so pytest does not create `backend/minios.db`.

```bash
cd backend
.venv/bin/python -m pytest -q
# Windows: .venv\Scripts\python.exe -m pytest -q
```

Modules:

- `test_scheduling.py` — six algorithms, comparison, validation, history
  recording, metrics and result shapes.
- `test_memory.py` — pool creation/listing/get, allocation strategies,
  allocation-unit rounding, failure semantics, release, duplicate pool names,
  snapshots.
- `test_virtual_memory.py` — FIFO/LRU/Optimal results, step shape, limits,
  validation.
- `test_processes.py` — create/list/get/transition, event history, 409 on
  invalid transitions, not-found handling.
- `test_deadlock.py` — detection, cycles, graph edges, Banker's safe sequence,
  validation and persistence.
- `test_dashboard.py` — aggregate dashboard response with real engine state.
- `test_health.py` — health payload, degraded state mapping.
- `test_history_export.py` — history list/filter/pagination, detail, JSON/CSV
  exports, content-disposition filenames, 404s.
- `test_engine_client.py` — real engine health/schedule; missing explicit path;
  request-size cap before spawn; `shell=False` and argument list; timeout
  mapping (504); invalid JSON/non-zero exit/missing data (502); engine
  validation preserved (422); 503 with no history record; structured 500;
  413 with CORS header.
- `test_regression.py` — Round Robin boundary order, SRTF equal remaining time
  does not preempt, release coalescing in one pass, failed allocation leaves
  state unchanged, stable Banker's sequence, large-quantum Round Robin.
- `test_performance.py` — larger workloads (500-process Round Robin, 5,000
  references FIFO, 80 mixed memory operations, 60x30 Banker's matrix) with
  invariants and generous `< 5000 ms` API duration guards. These are regression
  guards, not benchmark measurements; real measurements are in
  [performance.md](performance.md).

The final backend run passed 107 tests with one warning (a third-party
deprecation warning from the dependency stack, not a test failure). No tests
were skipped or weakened.

## Frontend tests and static checks

```bash
cd frontend
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

- `tests/lib.test.ts` (14 tests) — formatting, scheduling helpers, virtual
  memory helpers, process helpers, simulation helpers.
- `tests/components.test.tsx` (9 tests) — UI primitives, Gantt chart, metrics
  grid, frame grid, memory map, comparison chart and related components.
- `tests/scheduling-page.test.tsx` (7 tests) — page rendering, editing
  processes, running FCFS/Round Robin/compare, validation and error handling.
- `tests/virtual-memory-page.test.tsx` (6 tests) — running algorithms, step
  controls, frame highlights and error states.
- `tests/processes-page.test.tsx` (3 tests) — creating processes, transitions
  and disabled buttons.
- `tests/deadlock-page.test.tsx` (7 tests) — detection, Banker's check, tab
  switching, graph and matrix rendering.

Final results: TypeScript `tsc --noEmit` passed; ESLint reported no warnings
or errors; Vitest passed 46/46 in 6 files; `next build` completed
successfully (Next.js 15.5.29, static pages generated).

## End-to-end browser workflows

### Playwright suite

`frontend/e2e/minios.spec.ts` contains eight serial tests covering:

1. Dashboard loads with real backend and engine status.
2. Add a fourth process, run FCFS, check metrics, export JSON and inspect the
   downloaded file.
3. (included in test 2) process editing and Gantt checks.
4. Run Round Robin with quantum 2 and verify 8 Gantt segments and metrics.
5. Compare all six scheduling algorithms and verify table, chart and Best
   badges.
6. Create a 1000-byte pool (unit 8), allocate A=200 and B=300 (Best Fit),
   verify 496 B free / 4 B internal fragmentation, release A, verify 696 B
   free.
7. Run FIFO page replacement with 3 frames, step through the frames, verify
   15 faults, 5 hits, 75% faults and 25% hits.
8. Run deadlock detection (verdict, graph, cycle) and Banker's safety check
   (safe sequence, Need matrix).
9. History detail dialog, settings theme persistence, and Documentation page
   anchors.

The spec waits for hydration signals and uses exact labels for fields with
tooltip buttons. It typechecks (`tsc --noEmit`, which includes `e2e/`) and
Playwright lists all 8 tests. **It was not executed end-to-end by the
Playwright runner in the final validation environment.** The Chromium browser
was downloaded (`npx playwright install chromium`), but launching it failed
immediately with:

```
chrome-headless-shell: error while loading shared libraries: libglib-2.0.so.0:
cannot open shared object file: No such file or directory
```

The Linux environment lacks the required Chromium system libraries and does
not allow `sudo`/`apt-get install`, so `npx playwright install --with-deps
chromium` cannot run. One smoke test (`-g "dashboard loads"`) was attempted and
failed at browser launch; the other seven were not started by the runner. Treat
the Playwright suite as **unverified in this environment**. It should be run
locally on a machine with Chromium libraries or in the provided Linux CI
workflow, which installs them with `npx playwright install --with-deps chromium`.

### Interactive browser verification performed instead

A remote Chromium session (through the preview environment, using Playwright's
CDP connection rather than the test runner) was used to exercise the running
frontend, FastAPI backend and compiled C++ engine together. These checks passed
and produced the screenshots in `docs/screenshots/`:

| Area | Checks performed | Screenshots |
| --- | --- | --- |
| Dashboard | Real engine connected banner, all dashboard sections render; dark theme screenshot captured. | `01-dashboard-light.png`, `14-dashboard-dark.png` |
| Scheduling (FCFS) | Added P4 (arrival 4, burst 2, priority 1) → 4 Gantt segments, average waiting 5.5, CPU utilization 100%. Export JSON and CSV triggered real downloads; filenames followed `minios-schedule-<id>.json/.csv` and fetched content matched the stored result. | `02-scheduling-fcfs.png` |
| Scheduling (Round Robin) | Default example with quantum 2 → 8 Gantt segments, average waiting 6, average turnaround 11.33, 7 context switches. | `03-scheduling-round-robin.png` |
| Algorithm comparison | Six result rows, chart rendered, Best badges shown. | `04-scheduling-compare.png` |
| Memory | Created pool (1000 B, unit 8); A=200 First Fit, B=300 Best Fit → B block 304, free 496 B, internal fragmentation 4 B, largest free block 496 B; release A → free 696 B; history showed Released. | `05-memory-map.png`, `05b-memory-after-release.png` |
| Virtual memory | FIFO with classic 20-reference string and 3 frames → 15 faults, 5 hits, 75%/25%; Next/Last and frame stepping checked. | `06-virtual-memory.png` |
| Deadlock analysis | Detection → deadlocked verdict, graph, cycle `P0 → B → P1 → A → P0`; Banker's → safe state with sequence P1→P3→P0→P2→P4 and Need matrix. | `07-deadlock-detection.png`, `08-bankers.png` |
| History | Ten rows listed, detail dialog opens with Summary and Engine result, export link present, Escape closes the dialog. | `09-history.png`, `10-history-detail.png` |
| Processes | Created `e2e-worker-*`; exercised Admit, Dispatch, Block, Unblock, Dispatch, Terminate (7 events total); after termination all six action buttons were disabled. | `11-processes.png`, `12-processes-terminated.png` |
| Settings | Dark/light theme applies and persists after reload; invalid quantum 0 rejected without saving; custom defaults (quantum 4, frames 4, pool 512, unit 16) saved and persisted after reload; reset restored defaults and cleared `minios-preferences`. | `13-settings.png`, `13-settings-dark.png` |
| Documentation | Heading, eight-section TOC, anchor click scrolls section into viewport, Algorithms and Troubleshooting content present, 23 endpoint rows, Swagger link points to configured API docs URL. | `14-docs.png` |

Screenshot note: `11-processes.png` shows the process in RUNNING state after
the second Dispatch, and `12-processes-terminated.png` shows the final
TERMINATED state with all actions disabled. Screenshots 01–13 were captured
against a temporary backend database and the preview URL before an environment
restart; 14-docs and 14-dashboard-dark were captured in the final pass against
a second temporary database (`/tmp/minios-bench.db`). No local project database
was needed.

The remote Chromium environment is a verification aid, not a replacement for
the committed Playwright suite. The suite has been updated to match the
verified behaviour (hydration waits, exact field labels, allocation-unit
expectations, dark-theme persistence and case-insensitive documentation text),
but it still needs a real run on a capable runner.

## Regression tests for fixed behaviours

The backend regression module records issues found during development:

- Round Robin arrivals at a quantum boundary enter the ready queue before the
  expired process is requeued.
- SRTF does not preempt when remaining times are equal.
- Response time is first dispatch minus arrival, separate from waiting time.
- Releasing a middle block coalesces both neighbours in one pass.
- A failed allocation leaves the pool state unchanged for later releases.
- Banker's safe sequence is stable across repeated runs.
- A large Round Robin quantum matches arrival-order completion for short jobs.

Additional regression protection lives in the C++ tests and in frontend page
tests.

## Performance testing

- `backend/tests/test_performance.py` runs larger reproducible workloads
  through the API and asserts invariants and completion-time guards.
- `scripts/benchmark.py` measures the engine directly and, with `--api-url`,
  the full HTTP -> FastAPI -> engine -> SQLite path. It writes
  [performance.md](performance.md) with machine details, methodology, medians,
  min/max and throughput. Results are generated only from actual runs.

## Honest validation limits

- **Windows:** PowerShell scripts and the Windows GitHub Actions workflow are
  included, but no Windows machine was available. They were not executed here;
  PowerShell syntax was not parsed locally (no `pwsh`). Windows validation is
  pending.
- **Docker:** Docker was not installed; `docker-compose.yml` and Dockerfiles
  are authored but not built or run.
- **GitHub Actions:** workflow YAML is authored for Linux and Windows, but has
  not run on GitHub from this environment.
- **Playwright CLI:** blocked at browser launch by missing system libraries as
  described above.
- **Interactive browser checks:** performed through cloud Chromium; they do not
  run automatically and are not a substitute for CI. Some checks (for example
  CSV content beyond the download event, long-running stress interactions or
  accessibility audits) were not performed.
- Browser download `saveAs` was unavailable in the remote environment; exports
  were verified through the download event filename and in-page fetch of the
  real export URLs, not by saving the file to disk there.

See [build-report.md](build-report.md) for the final validated numbers and
exact status summary.
