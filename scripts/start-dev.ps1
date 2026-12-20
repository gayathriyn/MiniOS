#Requires -Version 5.1
<#
.SYNOPSIS
Starts the MiniOS backend and frontend for local development.

.DESCRIPTION
Starts FastAPI with uvicorn in one process and the Next.js dev server in
another. Each process gets its own console window. Environment variables for
the child processes are set from this script. The script waits for the backend
health endpoint, then opens the frontend in the default browser unless
-NoBrowser is given.

Prerequisites: run scripts/setup.ps1 once. Stop the servers by closing their
console windows or with Stop-Process -Id <pid>.
#>
[CmdletBinding()]
param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 3000,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$backendPython = Join-Path $backendDir ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $backendPython)) {
    throw "Backend virtual environment not found. Run scripts/setup.ps1 first."
}

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    $npm = Get-Command npm -ErrorAction SilentlyContinue
}
if (-not $npm) {
    throw "npm was not found on PATH."
}

# The backend finds the engine automatically when it is in engine/build. Set an
# explicit path when present so the child process uses this checkout for sure.
$engineCandidates = @(
    (Join-Path $root "engine\build\minios-engine.exe"),
    (Join-Path $root "engine\build\Release\minios-engine.exe"),
    (Join-Path $root "engine\build\minios-engine")
)
$enginePath = $null
foreach ($candidate in $engineCandidates) {
    if (Test-Path -LiteralPath $candidate) {
        $enginePath = $candidate
        break
    }
}
if (-not $enginePath) {
    throw "MiniOS C++ engine binary not found. Run scripts/build-engine.ps1 first."
}

$env:MINIOS_ENGINE_PATH = $enginePath
$env:MINIOS_DATABASE_URL = "sqlite:///./minios.db"
$env:MINIOS_CORS_ORIGINS = "http://localhost:$FrontendPort,http://127.0.0.1:$FrontendPort"
$env:BACKEND_URL = "http://127.0.0.1:$BackendPort"

Write-Host "Starting backend on http://127.0.0.1:$BackendPort ..."
$backendProcess = Start-Process -FilePath $backendPython -ArgumentList @(
    "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$BackendPort"
) -WorkingDirectory $backendDir -PassThru

Write-Host "Starting frontend on http://localhost:$FrontendPort ..."
$frontendProcess = Start-Process -FilePath $npm.Source -ArgumentList @(
    "run", "dev", "--", "--port", "$FrontendPort"
) -WorkingDirectory $frontendDir -PassThru

$healthUrl = "http://127.0.0.1:$BackendPort/api/health"
$healthy = $false
for ($attempt = 0; $attempt -lt 40; $attempt++) {
    Start-Sleep -Milliseconds 500
    try {
        $response = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 2
        if ($response.StatusCode -eq 200) {
            $healthy = $true
            break
        }
    }
    catch {
        # The backend is still starting.
    }
    if ($backendProcess.HasExited) {
        throw "The backend process exited before becoming healthy."
    }
}

if (-not $healthy) {
    Write-Warning "The backend did not respond at $healthUrl within 20 seconds. Check the backend console window."
}

Write-Host ""
Write-Host "Backend PID:  $($backendProcess.Id)"
Write-Host "Frontend PID: $($frontendProcess.Id)"
Write-Host "Frontend: http://localhost:$FrontendPort"
Write-Host "API docs: http://127.0.0.1:$BackendPort/docs"
Write-Host "Stop a server with: Stop-Process -Id <pid>"

if (-not $NoBrowser) {
    Start-Process "http://localhost:$FrontendPort"
}
