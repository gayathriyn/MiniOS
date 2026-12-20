# Scripts

These helpers target Windows PowerShell 5.1 and PowerShell 7+ (Windows, Linux
and macOS where PowerShell is installed). They were authored for this project
but were **not executed on Windows** in the Linux development environment. See
`docs/build-report.md` for the honest validation status.

| Script | Purpose |
| --- | --- |
| `setup.ps1` | Check prerequisites, create `backend/.venv`, install Python and npm dependencies, copy `frontend/.env.example` to `frontend/.env.local`, and build the C++ engine. |
| `build-engine.ps1` | Configure with CMake, build Release and run CTest. Uses Ninja when available, otherwise the default generator (Visual Studio on Windows). |
| `run-tests.ps1` | Run the C++ tests, backend Pytest suite, frontend typecheck/lint/Vitest/build, and optionally Playwright E2E. |
| `start-dev.ps1` | Start the backend and frontend in separate console windows and open the browser. |
| `benchmark.py` | Cross-platform Python benchmark for the C++ engine. Writes the measured Markdown report. |

## Typical Windows flow

```powershell
# From the MiniOS repository root
pwsh -File scripts/setup.ps1
pwsh -File scripts/run-tests.ps1
pwsh -File scripts/start-dev.ps1
```

Optional switches:

- `scripts/setup.ps1 -SkipEngineBuild`
- `scripts/build-engine.ps1 -SkipTests` or `-BuildType Debug`
- `scripts/run-tests.ps1 -SkipCpp`, `-SkipBackend`, `-SkipFrontend`, `-SkipBuild`
- `scripts/run-tests.ps1 -IncludeE2E` needs a running backend and Playwright Chromium
- `scripts/start-dev.ps1 -BackendPort 8000 -FrontendPort 3000 -NoBrowser`

## Benchmark

`scripts/benchmark.py` talks to the compiled engine directly over the same
JSON stdin/stdout protocol the backend uses. It does not need a running server.

```powershell
python scripts/benchmark.py --engine engine/build/minios-engine.exe --output docs/performance.md
```

On Linux the binary is `engine/build/minios-engine`. Run it from the
repository root so the relative default paths work.
