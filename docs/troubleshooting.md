# Troubleshooting

## Dashboard shows "C++ engine unavailable" or the API returns 503

The backend reports `engine.available: false` and scheduling, memory, paging,
process mutation and deadlock endpoints return:

```json
{ "error": { "code": "engine_unavailable", "message": "The MiniOS C++ engine binary was not found. ..." } }
```

Checks:

1. Build the engine from the repository root:

   ```bash
   cmake -S engine -B engine/build -DCMAKE_BUILD_TYPE=Release -DMINIOS_BUILD_TESTS=ON
   cmake --build engine/build
   ```

   Windows PowerShell: `pwsh -File scripts/build-engine.ps1`.

2. Confirm the binary exists: `engine/build/minios-engine` on Linux/macOS or
   `engine/build/minios-engine.exe` on Windows. With a Visual Studio
   multi-config generator, the CMake project places the binary directly in
   `engine/build/`.

3. Test it directly:

   ```bash
   echo '{"command":"health"}' | engine/build/minios-engine
   ```

   Expected response:

   ```json
   {"data":{"commands":["health","schedule","compare_schedule","memory","virtual_memory","process","deadlock"],"engine":"minios-engine","protocol_version":1,"version":"1.0.0"},"ok":true}
   ```

4. If `MINIOS_ENGINE_PATH` is set, it is authoritative. When it points to a
   missing file, the backend intentionally does not fall back to another
   binary. Point it to the executable (or a directory containing it) and
   restart the backend. On Windows the file is `minios-engine.exe`.
5. Check `GET http://127.0.0.1:8000/api/health`; `engine.available` must be
   `true` and `status` must be `ok`.

Environment variables are read when the backend process starts. Restart
uvicorn after changing them.

## "Cannot reach the MiniOS backend"

The frontend shows this when `fetch("/api/...")` fails or the Next.js rewrite
cannot connect to FastAPI.

- Start the backend from `backend/` with the virtual environment active:
  `uvicorn app.main:app --host 127.0.0.1 --port 8000`.
- Confirm `http://127.0.0.1:8000/api/health` responds in a browser or with
  curl.
- If the backend runs on another host or port, set `BACKEND_URL` before
  starting the frontend (for example `http://127.0.0.1:8001`) and restart the
  Next.js dev server.
- If you set `NEXT_PUBLIC_API_BASE_URL`, requests go directly to that URL
  instead of the Next.js proxy. Then the backend's `MINIOS_CORS_ORIGINS` must
  include the frontend origin, for example `http://localhost:3000`.
- In Docker Compose the frontend uses `BACKEND_URL=http://backend:8000`; that
  hostname only works inside the Compose network, not from the host browser.

## API status codes

| Status | Code examples | Meaning and fix |
| --- | --- | --- |
| `400` | `invalid_content_length`, `unsupported_export_format` | Malformed request header or export format. Use `format=json` or `format=csv`. |
| `404` | `memory_pool_not_found`, `process_not_found`, `simulation_not_found`, `not_found` | The ID or route does not exist in the current database. Check the ID and whether the backend is using a different database file. |
| `409` | `pool_name_exists`, `invalid_transition`, `release conflict` | Duplicate pool name or a lifecycle action that is not allowed from the current state. Rejected transitions are not recorded. |
| `413` | `request_too_large` | Body exceeds `MINIOS_MAX_REQUEST_BYTES` (default 1,000,000) or the engine request exceeds the same cap. Reduce the workload or raise the limit deliberately. |
| `422` | `validation_error`, `allocation_exceeds_maximum`, other engine validation codes | Schema validation failed, or the engine rejected the input. For Banker's, ensure `Allocation <= Maximum` for every cell. For a memory allocation that does not fit any free block, the API normally returns `200` with `result.success=false` and `error_code=no_contiguous_block`, not HTTP 422. |
| `500` | `internal_error` | Unexpected server error; details are in the backend log. |
| `502` | `engine_protocol_error` | Engine returned invalid JSON, missed `data`, or exited non-zero unexpectedly. Run the engine directly with the request JSON to diagnose. |
| `503` | `engine_unavailable` | Engine binary missing or not executable. See the first section. |
| `504` | `engine_timeout` | Engine exceeded `MINIOS_ENGINE_TIMEOUT` (default 5 s). Reduce workload size or raise the timeout for large inputs. |

Successful memory allocation returns HTTP `200` even when
`result.success` is `false` (for example `no_contiguous_block`); the pool state
is unchanged and the attempt is stored in history.

## Engine validation errors returned as 422

Pydantic checks the API schema before the engine is called. If the engine
rejects a value, the API returns `422` with the engine code preserved, for
example `allocation_exceeds_maximum`, `unknown_algorithm`,
`duplicate_process_id` or `invalid_matrix_dimensions`.

Typical causes:

- Duplicate process IDs or duplicate algorithm IDs in a comparison.
- Matrix dimensions not matching the process/resource lists for deadlock.
- Negative resource values, frame counts outside 1..1000, or page numbers
  outside the allowed range.
- `allocation_unit` larger than the pool size.

## Database and persistence

- Default database: `sqlite:///./minios.db`, resolved relative to the working
  directory of the backend process. Starting uvicorn from `backend/` creates
  `backend/minios.db`.
- Use `MINIOS_DATABASE_URL=sqlite:////absolute/path/minios.db` for a separate
  database (note the four slashes for an absolute Unix path).
- If the database is lost or you want a clean state, stop the backend and
  remove the local `minios.db` file; it is recreated on startup. Existing
  pools, processes and history are gone.
- Backend tests use temporary databases; the test fixture redirects the
  module-level app import to a temp file so running pytest does not create a
  project database.
- `database.locked` errors are unusual for a single local backend. Ensure only
  one backend process is writing to the same SQLite file and that the path is
  writable.

## Port already in use

- Backend: `uvicorn app.main:app --port 8001` and set
  `BACKEND_URL=http://127.0.0.1:8001` for the frontend.
- Frontend: `npm run dev -- --port 3002`.
- If Playwright runs with a non-default port, set `PLAYWRIGHT_PORT` or
  `PLAYWRIGHT_BASE_URL`.

## Frontend dependencies and build

- Use Node.js 20+ (tested with Node 24) and install from the lockfile:
  `cd frontend && npm ci --no-audit --no-fund`.
- If a package install script is blocked by a newer npm policy and Vitest
  reports that esbuild cannot start, run `npm rebuild esbuild` (or
  `npm install-scripts approve esbuild`) and rerun the checks.
- `npm run typecheck` must pass before `npm run build`. If `.next/types` is
  stale, remove `.next/` and rerun `npm run build`.
- In production mode (`npm run start`), `/api/*` rewrites still need
  `BACKEND_URL` to point at a running backend.

## Playwright E2E

- The E2E spec is `frontend/e2e/minios.spec.ts`; config is
  `frontend/playwright.config.ts`. By default Playwright starts `next dev` on
  port 3001 (`webServer`) and expects the backend at
  `http://127.0.0.1:8000` (Next.js proxying via `BACKEND_URL`).
- Install the browser and its system libraries: `npx playwright install
  --with-deps chromium` (needs root/sudo on Linux). Without `--with-deps`, a
  minimal Linux image often misses shared libraries such as
  `libglib-2.0.so.0`, `libnss3.so`, `libX11.so.6` or `libgbm.so.1`;
  Chromium then fails to launch.
- Start the backend first with a working engine, then run
  `npm run test:e2e` from `frontend/`.
- To run against already running servers, set `PLAYWRIGHT_NO_WEBSERVER=1` and
  `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3001`.
- The Playwright spec includes waits for hydration because client pages attach
  handlers after load. If you write new E2E steps, wait for a hydrated signal
  (for example metadata text loaded from the API, or a button's `aria-pressed`
  state) before interacting, and use exact labels for fields with tooltip
  buttons.
- In the Linux environment used to prepare this project, local Chromium could
  not start because the required system libraries were missing and no root
  access was available. Interactive browser checks were done through a remote
  Chromium session instead; see [testing-strategy.md](testing-strategy.md).

## PowerShell scripts on Windows

- Use PowerShell 5.1 or PowerShell 7+. If script execution is blocked by
  policy, run `pwsh -NoProfile -File scripts/setup.ps1` or allow scripts for
  the current process with
  `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`.
- `build-engine.ps1` uses Ninja on Linux/macOS when available, but uses the
  default Visual Studio generator on Windows so the MSVC compiler is found.
  Run it from a normal PowerShell window; no Developer Command Prompt is
  needed for the Visual Studio generator.
- If CMake reports that no compiler was found on Windows, install the "Desktop
  development with C++" workload in Visual Studio Build Tools and reopen the
  terminal.
- Scripts were not executed on Windows in the development environment. If a
  script fails, the message and exit code identify the failing step; each step
  corresponds to the manual commands in the README.

## Docker

`docker-compose.yml` and the two Dockerfiles were authored but not built or
run in the development environment because Docker was unavailable there. The
backend image builds the C++ engine in a builder stage and runs uvicorn on port
8000 with a named volume for `/data/minios.db`. The frontend image builds
Next.js and runs `npm run start` on port 3000 with `BACKEND_URL` set to the
Compose service name. If `docker compose up --build` fails, check the build
logs; this path needs validation on a machine with Docker.

## Browser automation: sticky header intercepts clicks

The app uses a sticky top header. A test or script that scrolls an element to
the very top of the viewport by minimal scrolling can leave the element under
the header. Scroll it into the center first
(`element.scrollIntoView({ block: "center" })`) or use a scroll margin. Normal
manual use is not affected.
