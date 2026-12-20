"""Application settings loaded from environment variables.

No credentials belong in this file. Every value has a safe local default.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def project_root() -> Path:
    """Return the MiniOS repository root (the parent of ``backend``)."""
    return Path(__file__).resolve().parents[3]


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return float(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    database_url: str = "sqlite:///./minios.db"
    engine_path: str | None = None
    engine_timeout: float = 5.0
    max_request_bytes: int = 1_000_000
    cors_origins: tuple[str, ...] = (
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    )

    @classmethod
    def from_env(cls) -> "Settings":
        raw_origins = os.getenv(
            "MINIOS_CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        )
        origins = tuple(item.strip() for item in raw_origins.split(",") if item.strip())
        engine_path = os.getenv("MINIOS_ENGINE_PATH")
        if engine_path is not None and engine_path.strip() == "":
            engine_path = None
        return cls(
            database_url=os.getenv("MINIOS_DATABASE_URL", "sqlite:///./minios.db"),
            engine_path=engine_path.strip() if engine_path else None,
            engine_timeout=max(0.5, _env_float("MINIOS_ENGINE_TIMEOUT", 5.0)),
            max_request_bytes=max(1024, _env_int("MINIOS_MAX_REQUEST_BYTES", 1_000_000)),
            cors_origins=origins or ("http://localhost:3000", "http://127.0.0.1:3000"),
        )
