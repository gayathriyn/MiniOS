#Requires -Version 5.1
<#
.SYNOPSIS
Runs the MiniOS test suites and frontend quality checks.

.DESCRIPTION
Runs, in order:
  - C++ engine build (unless -SkipBuild) and ctest
  - Backend Pytest suite
  - Frontend typecheck, lint, Vitest and production build
  - Playwright E2E suite (only when -IncludeE2E is given)

The E2E suite needs a running backend on http://127.0.0.1:8000 (or the URL
configured for the frontend) and Playwright Chromium installed with
`npx playwright install chromium`. The script does not start the backend.
#>
[CmdletBinding()]
param(
    [switch]$SkipCpp,
    [switch]$SkipBackend,
    [switch]$SkipFrontend,
    [switch]$SkipBuild,
    [switch]$IncludeE2E
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"
$engineDir = Join-Path $root "engine"

$script:Results = New-Object System.Collections.ArrayList
$script:AnyFailed = $false

function Add-Result {
    param([string]$Name, [bool]$Passed, [string]$Detail = "")
    $status = "PASS"
    if (-not $Passed) { $status = "FAIL" }
    [void]$script:Results.Add([pscustomobject]@{ Check = $Name; Status = $status; Detail = $Detail })
    if (-not $Passed) { $script:AnyFailed = $true }
}

function Invoke-Check {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Exe,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$WorkingDirectory = $root
    )
    Write-Host ""
    Write-Host "=== $Name ===" -ForegroundColor Cyan
    Push-Location $WorkingDirectory
    try {
        & $Exe @Arguments
        $code = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }
    if ($code -eq 0) {
        Add-Result -Name $Name -Passed $true
        Write-Host "PASS: $Name" -ForegroundColor Green
    }
    else {
        Add-Result -Name $Name -Passed $false -Detail "exit code $code"
        Write-Host "FAIL: $Name (exit code $code)" -ForegroundColor Red
    }
}

if (-not $SkipCpp) {
    if (-not $SkipBuild) {
        Write-Host ""
        Write-Host "=== C++ engine build ===" -ForegroundColor Cyan
        try {
            & (Join-Path $PSScriptRoot "build-engine.ps1")
            Add-Result -Name "C++ engine build" -Passed $true
            Write-Host "PASS: C++ engine build" -ForegroundColor Green
        }
        catch {
            Add-Result -Name "C++ engine build" -Passed $false -Detail $_.Exception.Message
            Write-Host "FAIL: C++ engine build - $($_.Exception.Message)" -ForegroundColor Red
        }
    }

    $ctest = Get-Command ctest -ErrorAction SilentlyContinue
    if ($ctest) {
        Invoke-Check -Name "C++ tests (ctest)" -Exe $ctest.Source -Arguments @(
            "--test-dir", (Join-Path $engineDir "build"), "--output-on-failure", "-C", "Release"
        )
    }
    else {
        Write-Host "FAIL: C++ tests (ctest) - ctest not found on PATH." -ForegroundColor Red
        Add-Result -Name "C++ tests (ctest)" -Passed $false -Detail "ctest not found"
    }
}

if (-not $SkipBackend) {
    $backendPython = Join-Path $backendDir ".venv\Scripts\python.exe"
    if (Test-Path -LiteralPath $backendPython) {
        Invoke-Check -Name "Backend tests (pytest)" -Exe $backendPython -Arguments @(
            "-m", "pytest", "-q"
        ) -WorkingDirectory $backendDir
    }
    else {
        Write-Host "FAIL: Backend tests - backend/.venv is missing. Run scripts/setup.ps1." -ForegroundColor Red
        Add-Result -Name "Backend tests (pytest)" -Passed $false -Detail "virtual environment missing"
    }
}

if (-not $SkipFrontend) {
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) {
        $npm = Get-Command npm -ErrorAction SilentlyContinue
    }
    if (-not $npm) {
        Write-Host "FAIL: Frontend checks - npm not found on PATH." -ForegroundColor Red
        Add-Result -Name "Frontend checks" -Passed $false -Detail "npm not found"
    }
    else {
        if (-not (Test-Path -LiteralPath (Join-Path $frontendDir "node_modules"))) {
            Write-Host "FAIL: Frontend checks - frontend/node_modules is missing. Run scripts/setup.ps1." -ForegroundColor Red
            Add-Result -Name "Frontend checks" -Passed $false -Detail "node_modules missing"
        }
        else {
            Invoke-Check -Name "Frontend typecheck" -Exe $npm.Source -Arguments @("run", "typecheck") -WorkingDirectory $frontendDir
            Invoke-Check -Name "Frontend lint" -Exe $npm.Source -Arguments @("run", "lint") -WorkingDirectory $frontendDir
            Invoke-Check -Name "Frontend unit tests (Vitest)" -Exe $npm.Source -Arguments @("test") -WorkingDirectory $frontendDir
            Invoke-Check -Name "Frontend production build" -Exe $npm.Source -Arguments @("run", "build") -WorkingDirectory $frontendDir

            if ($IncludeE2E) {
                Invoke-Check -Name "Frontend E2E tests (Playwright)" -Exe $npm.Source -Arguments @("run", "test:e2e") -WorkingDirectory $frontendDir
            }
        }
    }
}

Write-Host ""
Write-Host "================ Summary ================" -ForegroundColor Cyan
foreach ($result in $script:Results) {
    $color = "Green"
    if ($result.Status -ne "PASS") { $color = "Red" }
    Write-Host ("{0,-6} {1}" -f $result.Status, $result.Check) -ForegroundColor $color
}
Write-Host ""

if ($script:AnyFailed) {
    Write-Host "One or more checks failed." -ForegroundColor Red
    exit 1
}

Write-Host "All selected checks passed." -ForegroundColor Green
exit 0
