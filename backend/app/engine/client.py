"""Safe JSON-over-stdin/stdout client for the compiled MiniOS C++ engine.

The client never uses a shell and never accepts a command from user input.
It only starts the resolved engine executable and sends one JSON request.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

from app.core.config import project_root
from app.core.errors import (
    AppError,
    EngineProtocolError,
    EngineTimeoutError,
    EngineUnavailableError,
    EngineValidationError,
)


class EngineClient:
    def __init__(
        self,
        engine_path: str | None = None,
        timeout: float = 5.0,
        max_request_bytes: int = 1_000_000,
    ) -> None:
        self._explicit_path = engine_path
        self.timeout = timeout
        self.max_request_bytes = max_request_bytes
        self._resolved_path: str | None = None
        self._version: str | None = None

    @property
    def version(self) -> str | None:
        return self._version

    @property
    def path(self) -> str | None:
        return self.resolve_path()

    def _candidate_paths(self) -> list[Path]:
        candidates: list[Path] = []
        if self._explicit_path:
            explicit = Path(self._explicit_path).expanduser()
            if explicit.is_dir():
                candidates.extend([explicit / "minios-engine", explicit / "minios-engine.exe"])
            else:
                candidates.append(explicit)

        root = project_root()
        build_dirs = [
            root / "engine" / "build",
            Path.cwd() / "engine" / "build",
            Path.cwd() / "build",
            Path.cwd().parent / "engine" / "build",
        ]
        names = ("minios-engine", "minios-engine.exe")
        for build_dir in build_dirs:
            for name in names:
                candidates.append(build_dir / name)
                for configuration in ("Release", "Debug", "RelWithDebInfo", "MinSizeRel"):
                    candidates.append(build_dir / configuration / name)
        return candidates

    def resolve_path(self) -> str | None:
        if self._resolved_path and Path(self._resolved_path).is_file():
            return self._resolved_path

        if self._explicit_path:
            # An explicit path is authoritative. Do not silently fall back to a
            # different binary when the configured one is missing.
            explicit = Path(self._explicit_path).expanduser()
            candidates = (
                [explicit / "minios-engine", explicit / "minios-engine.exe"]
                if explicit.is_dir()
                else [explicit]
            )
            for candidate in candidates:
                if candidate.is_file():
                    self._resolved_path = str(candidate.resolve())
                    return self._resolved_path
            return None

        for candidate in self._candidate_paths():
            if candidate.is_file():
                self._resolved_path = str(candidate.resolve())
                return self._resolved_path
        found = shutil.which("minios-engine")
        if found:
            self._resolved_path = str(Path(found).resolve())
            return self._resolved_path
        return None

    def execute(self, payload: dict[str, Any], timeout: float | None = None) -> dict[str, Any]:
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if len(raw) > self.max_request_bytes:
            raise AppError(
                413,
                "request_too_large",
                f"Engine request is {len(raw)} bytes; the limit is {self.max_request_bytes} bytes.",
            )

        path = self.resolve_path()
        if path is None:
            raise EngineUnavailableError(
                "The MiniOS C++ engine binary was not found. Build it with "
                "scripts/build-engine.ps1 (or cmake) or set MINIOS_ENGINE_PATH."
            )

        effective_timeout = self.timeout if timeout is None else timeout
        try:
            completed = subprocess.run(
                [path],
                input=raw,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=effective_timeout,
                check=False,
                shell=False,
                cwd=str(Path(path).parent),
            )
        except subprocess.TimeoutExpired as exc:
            raise EngineTimeoutError(
                f"The C++ engine did not respond within {effective_timeout:.2f} seconds."
            ) from exc
        except FileNotFoundError as exc:
            raise EngineUnavailableError(
                "The MiniOS C++ engine binary could not be started."
            ) from exc
        except OSError as exc:
            raise EngineUnavailableError(
                f"The MiniOS C++ engine could not be started: {exc}"
            ) from exc

        stdout = completed.stdout.decode("utf-8", errors="replace").strip()
        stderr = completed.stderr.decode("utf-8", errors="replace").strip()

        response: Any = None
        if stdout:
            try:
                response = json.loads(stdout)
            except json.JSONDecodeError:
                response = None

        if completed.returncode != 0:
            if isinstance(response, dict) and response.get("ok") is False:
                error = response.get("error") or {}
                raise EngineProtocolError(
                    "The C++ engine failed: "
                    + str(error.get("message") or "unknown engine error")
                )
            detail = f" stderr: {stderr[:200]}" if stderr else ""
            raise EngineProtocolError(
                f"The C++ engine exited with code {completed.returncode}.{detail}"
            )

        if not isinstance(response, dict):
            raise EngineProtocolError("The C++ engine returned invalid JSON.")

        if response.get("ok") is not True:
            error = response.get("error") or {}
            code = str(error.get("code") or "engine_validation_error")
            message = str(error.get("message") or "The C++ engine rejected the request.")
            raise EngineValidationError(code, message)

        data = response.get("data")
        if not isinstance(data, dict):
            raise EngineProtocolError("The C++ engine response is missing a data object.")
        return data

    def health(self) -> dict[str, Any]:
        try:
            data = self.execute({"command": "health"}, timeout=min(self.timeout, 2.0))
        except AppError as exc:
            return {
                "available": False,
                "version": None,
                "protocol_version": None,
                "error": {"code": exc.code, "message": exc.message},
            }
        self._version = str(data.get("version")) if data.get("version") is not None else None
        return {
            "available": True,
            "version": self._version,
            "protocol_version": data.get("protocol_version"),
            "commands": data.get("commands", []),
        }
