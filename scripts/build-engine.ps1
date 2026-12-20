#Requires -Version 5.1
<#
.SYNOPSIS
Builds the MiniOS C++20 engine and, by default, runs the CTest suite.

.DESCRIPTION
Configures engine/ into engine/build with CMake, builds a Release binary and
runs ctest. Uses the Ninja generator when ninja is available; otherwise it
uses the platform default (Visual Studio on Windows).

.PARAMETER BuildType
CMake build type. Default: Release.

.PARAMETER SkipTests
Configure with MINIOS_BUILD_TESTS=OFF and skip ctest.
#>
[CmdletBinding()]
param(
    [string]$BuildType = "Release",
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$engineDir = Join-Path $root "engine"
$buildDir = Join-Path $engineDir "build"

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$Exe,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    Write-Host "==> $Name" -ForegroundColor Cyan
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE."
    }
}

$cmake = Get-Command cmake -ErrorAction SilentlyContinue
if (-not $cmake) {
    throw "CMake was not found on PATH. Install CMake 3.20 or newer and try again."
}

$testsEnabled = "ON"
if ($SkipTests) {
    $testsEnabled = "OFF"
}

$configureArgs = @(
    "-S", $engineDir,
    "-B", $buildDir,
    "-DCMAKE_BUILD_TYPE=$BuildType",
    "-DMINIOS_BUILD_TESTS=$testsEnabled"
)

# Ninja is used on Linux and macOS when available. On Windows the default
# Visual Studio generator is used because Ninja needs a developer environment
# to find the MSVC compiler.
$ninja = Get-Command ninja -ErrorAction SilentlyContinue
if ($ninja -and ($env:OS -ne "Windows_NT")) {
    $configureArgs += @("-G", "Ninja")
}

Invoke-Native -Name "Configure C++ engine" -Exe $cmake.Source -Arguments $configureArgs
Invoke-Native -Name "Build C++ engine" -Exe $cmake.Source -Arguments @(
    "--build", $buildDir, "--config", $BuildType, "--parallel"
)

if (-not $SkipTests) {
    $ctest = Get-Command ctest -ErrorAction SilentlyContinue
    if (-not $ctest) {
        throw "ctest was not found on PATH. Re-run CMake with tests enabled or install CMake's test tool."
    }
    Invoke-Native -Name "Run C++ tests" -Exe $ctest.Source -Arguments @(
        "--test-dir", $buildDir, "--output-on-failure", "-C", $BuildType
    )
}

Write-Host ""
Write-Host "Engine build complete." -ForegroundColor Green
$candidates = @(
    (Join-Path $buildDir "minios-engine.exe"),
    (Join-Path $buildDir "minios-engine"),
    (Join-Path $buildDir (Join-Path $BuildType "minios-engine.exe")),
    (Join-Path $buildDir (Join-Path $BuildType "minios-engine"))
)
foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) {
        Write-Host "Binary: $candidate"
        break
    }
}
