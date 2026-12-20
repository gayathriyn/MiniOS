# Design decisions

This document records the main choices behind MiniOS and the trade-offs
accepted for a portfolio-grade simulator.

## 1. Algorithms live in C++

**Decision:** All scheduling, memory allocation, page replacement, lifecycle
transition and deadlock algorithms are implemented in C++20. The backend
validates input and calls the compiled binary; it never recomputes results in
Python.

**Why:** The project is intended to demonstrate systems-engineering skills in
C++ as well as full-stack integration. Keeping one implementation avoids
Python/C++ drift and makes the GoogleTest suite meaningful.

**Trade-off:** Development needs a C++ toolchain and an extra build step. The
repository documents this and the backend reports a clear `503 engine_unavailable`
error when the binary is missing.

## 2. No silent fallback results

**Decision:** If the engine is missing, times out, returns malformed JSON or
exits non-zero, the API returns a structured error. It never substitutes
hardcoded or Python-computed results. Tests explicitly assert that a missing
engine returns `503`, a timeout returns `504`, a protocol failure returns
`502` and that failed requests do not create history records.

**Why:** Fake fallback results would make the simulator untrustworthy and
would hide broken deployments. The UI also avoids inventing data; it shows the
error state.

## 3. Stateless engine, JSON over stdin/stdout

**Decision:** One process invocation handles one request. The request and the
response are single JSON documents; stdout carries only that JSON. The backend
sends the current state (memory blocks, process state) with each call.

**Why:** A simple protocol is easy to test, reason about and port. It avoids a
long-lived engine process with shared mutable state, socket setup or lifetime
management. `nlohmann/json` is vendored so builds do not need a package
manager.

**Trade-off:** Each call pays process start-up and JSON serialization cost.
The benchmark report measures this overhead (health calls are a few
milliseconds on the test machine). For an interactive teaching tool this is
well within the 5-second timeout, and large workloads still complete quickly
(see [performance.md](performance.md)).

## 4. Safe subprocess boundary

**Decision:** `subprocess.run` uses an argument list with `shell=False`; the
executable path is resolved from configuration or known build locations, never
from user input. Request size is capped at both HTTP middleware and engine
client layers; timeouts are enforced. An explicit `MINIOS_ENGINE_PATH` is
authoritative, so a misconfigured deployment fails clearly instead of silently
running a different binary.

**Why:** This is a small but realistic security boundary. Tests verify the
argument list, `shell=False`, timeout mapping, size limit, protocol errors and
CORS headers on error responses.

## 5. Deterministic, integer-based simulation

**Decision:** Scheduling uses integer time units, explicit tie-breaking and
documented Round Robin boundary rules. Memory uses integer byte addresses and
allocation units. Tests assert exact Gantt segments, metrics, block states and
safe sequences.

**Why:** Determinism makes results explainable in a lab setting and allows
strong tests. Floating-point time or ambiguous tie-breaking would make
comparisons irreproducible.

**Trade-off:** The simulator is not a model of a real kernel scheduler; it has
no wall-clock timing, overhead accounting or multi-core behaviour.

## 6. Event-driven Round Robin and preemptive schedulers

**Decision:** Round Robin, SRTF and preemptive priority jump from event to
event (arrival, completion, quantum expiry) instead of looping over every
time unit.

**Why:** Large arrival/burst values are valid inputs (up to 1e12 / 1e9), so
one-tick loops would be unusable. Event-driven simulation stays fast while
preserving exact semantics. The Round Robin boundary order (arrivals before
the expired process is requeued) is tested as a regression case.

## 7. Allocation units make fragmentation concrete

**Decision:** Every request is rounded up to the pool's allocation unit; the
rounded block is allocated and internal fragmentation is
`allocated - requested`. Pools are contiguous and validated for full coverage.

**Why:** Without a unit, internal fragmentation would always be zero and the
concept would be invisible. Integer arithmetic keeps addresses exact and
makes the block map easy to verify. Failed allocations leave state unchanged
and release coalesces adjacent free blocks in one pass, both covered by tests.

**Trade-off:** The memory lab is a contiguous-partitioning model. It does not
simulate paging on top of pools; page replacement is a separate lab.

## 8. Backend: FastAPI, Pydantic, SQLite, service layer

**Decision:** FastAPI provides typed routes and automatic OpenAPI docs at
`/docs`. Pydantic schemas validate shapes and limits; a shared `StrictRequest`
base rejects unexpected fields. Services own orchestration, persistence and
error mapping. SQLAlchemy with SQLite stores simulation records, memory pools
and simulated processes.

**Why:** FastAPI and Pydantic give a clean contract that matches the typed
frontend client. SQLite needs no external service for a local portfolio app
and keeps setup simple. Storing input, summary and full engine result makes
history browsing and export work without re-running simulations.

**Trade-off:** SQLite and the lack of authentication make MiniOS a local,
single-user application. It is not designed for multi-tenant or public
deployment. Export writes no files: content is returned in the HTTP response
with safe filenames.

## 9. Structured error envelope

**Decision:** Every error is `{ "error": { "code", "message", "details"? } }`
with a meaningful HTTP status (`400`, `404`, `409`, `413`, `422`, `500`,
`502`, `503`, `504`). Engine validation codes are preserved where useful (for
example `allocation_exceeds_maximum`, `no_contiguous_block`). Memory allocation
failure is a valid operation result (`200` with `result.success=false`) so the
UI can show the failed placement and unchanged metrics; release failure is an
HTTP error.

**Why:** The frontend can display consistent messages and tests can assert on
stable codes rather than parsing prose.

## 10. Frontend: Next.js App Router and local preferences

**Decision:** Next.js 15 with React 19, strict TypeScript, Tailwind CSS and
Recharts renders all ten pages as client components where interaction is
needed. `/api/*` is proxied by a Next.js rewrite to `BACKEND_URL`, so local
development uses a single origin. Theme and lab defaults live in
`localStorage` and are validated by the Settings page before saving.

**Why:** The rewrite avoids CORS configuration during normal local use and
keeps the frontend deployable as one service. Local preferences are a good fit
for per-browser UI settings and need no backend schema. The UI follows the
system colour scheme when theme is "System".

**Trade-off:** Lab defaults are per browser, not per user account. The UI has
no authentication and simulation history is shared by everyone using the same
backend database.

## 11. Responsive, accessible UI without a heavy component library

**Decision:** Small in-repo UI primitives (`Button`, `Card`, `Badge`, `Field`,
tables, charts) use Tailwind CSS and lucide icons. Headings, labels, tooltips,
focus styles, aria-pressed theme buttons and data-testid hooks support
accessibility and testing. Tooltips use explicit buttons with accessible names
such as "About Priority".

**Why:** A small tailored component set keeps the bundle and visual language
consistent, and avoids fighting a design system for a data-dense lab UI.
Vitest + React Testing Library cover rendering, validation and interactions;
the Playwright spec covers end-to-end flows.

## 12. Two-layer documentation

**Decision:** The in-app `/docs` page gives a concise overview with anchors and
a Swagger link. Long-form Markdown files in `docs/` hold architecture,
algorithm, API, testing, design, performance and troubleshooting details.

**Why:** Users inside the app get quick answers; reviewers and contributors
can read deeper material in the repository. The Swagger page remains the
authoritative interactive API reference.

## 13. Honest verification and platform coverage

**Decision:** Windows PowerShell helpers and GitHub Actions workflows are
committed as project deliverables, but the README and build report state
exactly where they were and were not executed. The Linux environment used for
development had no Docker and no working local Chromium libraries, so Docker
builds, Windows runs and the Playwright CLI suite are reported as unverified
there rather than claimed as passing.

**Why:** A portfolio project should be trustworthy. The executed checks are
reproducible with the documented commands, and the remaining checks are
clearly marked for validation on the target platform/CI.

See [build-report.md](build-report.md) for the current status.

## 14. Known scope limits

- Single CPU, abstract integer time, no I/O devices or kernel.
- Contiguous memory lab separate from paging lab.
- Optimal page replacement needs future knowledge and is a benchmark only.
- Resource-allocation graph drawing in the UI is limited to 10 processes and
  10 resources; larger inputs show the complete edge list and cycles instead.
- The virtual-memory step table in the UI lists the first 100 steps; the step
  slider can reach every step.
- Page reference strings at the API are capped at 10,000 entries.
- SQLite persistence has no authentication or multi-user isolation.
- Traces and result payloads are stored as JSON text in SQLite.
