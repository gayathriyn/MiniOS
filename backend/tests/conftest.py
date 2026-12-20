"""Shared pytest fixtures.

The fixtures build a fresh SQLite database and a fresh FastAPI application for
every test. The compiled C++ engine must exist; tests fail clearly if it is
missing instead of silently using fake results.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

# app.main creates a module-level app for uvicorn. Point that import-time app
# at a temporary database so importing test modules does not create a database
# inside the repository.
_IMPORT_DATABASE = Path(tempfile.gettempdir()) / f"minios_import_{os.getpid()}.db"
os.environ.setdefault("MINIOS_DATABASE_URL", f"sqlite:///{_IMPORT_DATABASE}")

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.engine.client import EngineClient  # noqa: E402
from app.main import create_app  # noqa: E402

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _find_engine() -> str:
    configured = os.getenv("MINIOS_ENGINE_PATH")
    candidates: list[Path] = []
    if configured:
        candidates.append(Path(configured).expanduser())
    build = PROJECT_ROOT / "engine" / "build"
    for name in ("minios-engine", "minios-engine.exe"):
        candidates.append(build / name)
        for configuration in ("Release", "Debug", "RelWithDebInfo", "MinSizeRel"):
            candidates.append(build / configuration / name)
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate.resolve())
    pytest.fail(
        "The compiled MiniOS C++ engine was not found. Build it first with "
        "scripts/build-engine.ps1 or cmake, or set MINIOS_ENGINE_PATH."
    )


@pytest.fixture(scope="session")
def engine_path() -> str:
    return _find_engine()


@pytest.fixture
def settings(tmp_path: Path, engine_path: str) -> Settings:
    return Settings(
        database_url=f"sqlite:///{tmp_path / 'minios_test.db'}",
        engine_path=engine_path,
        engine_timeout=5.0,
        max_request_bytes=1_000_000,
        cors_origins=("http://localhost:3000", "http://127.0.0.1:3000"),
    )


@pytest.fixture
def app(settings: Settings):
    application = create_app(settings)
    yield application
    application.state.db.dispose()


@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def engine_client(engine_path: str) -> EngineClient:
    return EngineClient(engine_path=engine_path, timeout=5.0)


@pytest.fixture
def no_engine_client(tmp_path: Path, settings: Settings):
    missing = str(tmp_path / "missing-minios-engine")
    broken_settings = Settings(
        database_url=settings.database_url,
        engine_path=missing,
        engine_timeout=1.0,
        max_request_bytes=settings.max_request_bytes,
        cors_origins=settings.cors_origins,
    )
    application = create_app(broken_settings)
    with TestClient(application, raise_server_exceptions=False) as test_client:
        yield test_client
    application.state.db.dispose()
