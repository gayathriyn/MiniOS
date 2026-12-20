"""FastAPI dependency providers that read from application state."""

from __future__ import annotations

from collections.abc import Generator

from fastapi import Request
from sqlalchemy.orm import Session

from app.engine.client import EngineClient


def get_db(request: Request) -> Generator[Session, None, None]:
    database = request.app.state.db
    session = database.session_factory()
    try:
        yield session
    finally:
        session.close()


def get_engine(request: Request) -> EngineClient:
    return request.app.state.engine
