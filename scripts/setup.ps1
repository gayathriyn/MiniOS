#Requires -Version 5.1
<#
.SYNOPSIS
Installs backend Python dependencies, frontend npm dependencies and builds the C++ engine.

.DESCRIPTION
Run from anywhere. This script:
  1. Checks for Python 3.12+, Node.js 20+, npm and CMake.
  2. Creates backend/.venv and installs backend/requirements.txt.
  3. Runs npm ci in frontend/.
  4. Copies frontend/.env.example to frontend/.env.local when no file exists.
  5. Builds the C++ engine (unless -SkipEngineBuild is given).

It does not create secrets and does not start any servers.
#>
[CmdletBinding()]
param(
    [switch]$SkipEngineBuild
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Exe,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$WorkingDirectory = $root
    )
    Write-Host "==> $Name" -ForegroundColor Cyan
    Push-Location $WorkingDirectory
    try {
        & $Exe @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "$Name failed with exit code $LASTEXITCODE."
        }
    }
    finally {
        Pop-Location
    }
}

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
    $python = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $python) {
    throw "Python was not found on PATH. Install Python 3.12 or newer."
}
Write-Host "Python: $($python.Source)"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
    throw "Node.js was not found on PATH. Install Node.js 20 or newer."
}
Write-Host "Node.js: $(& $node.Source --version)"

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    $npm = Get-Command npm -ErrorAction SilentlyContinue
}
if (-not $npm) {
    throw "npm was not found on PATH. Install Node.js with npm."
}

$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if (-not $cmake) {
    Write-Warning "CMake was not found on PATH. The engine build will fail until CMake 3.20+ is installed."
}

$venvDir = Join-Path $backendDir ".venv"
if (-not (Test-Path -LiteralPath $venvDir)) {
    Invoke-Native -Name "Create backend virtual environment" -Exe $python.Source -Arguments @(
        "-m", "venv", $venvDir
    )
}

$venvPython = Join-Path $venvDir "Scripts\python.exe"
if (-not (Test-Path -LiteralPath $venvPython)) {
    throw "Virtual environment Python was not found at $venvPython."
}

Invoke-Native -Name "Install backend Python dependencies" -Exe $venvPython -Arguments @(
    "-m", "pip", "install", "--disable-pip-version-check", "-r",
    (Join-Path $backendDir "requirements.txt")
)

Invoke-Native -Name "Install frontend npm dependencies" -Exe $npm.Source -Arguments @(
    "ci", "--no-audit", "--no-fund"
) -WorkingDirectory $frontendDir

$envExample = Join-Path $frontendDir ".env.example"
$envLocal = Join-Path $frontendDir ".env.local"
if ((Test-Path -LiteralPath $envExample) -and -not (Test-Path -LiteralPath $envLocal)) {
    Copy-Item -LiteralPath $envExample -Destination $envLocal
    Write-Host "Created frontend/.env.local from .env.example"
}

if (-not $SkipEngineBuild) {
    & (Join-Path $PSScriptRoot "build-engine.ps1")
}

Write-Host ""
Write-Host "Setup complete. Next: scripts/run-tests.ps1, then scripts/start-dev.ps1." -ForegroundColor Green
