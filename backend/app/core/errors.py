"""Structured application errors shared by services and API routes."""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    """An error that maps directly to a structured HTTP error response."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Any | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


class EngineUnavailableError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(503, "engine_unavailable", message)


class EngineTimeoutError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(504, "engine_timeout", message)


class EngineProtocolError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(502, "engine_protocol_error", message)


class EngineValidationError(AppError):
    def __init__(self, code: str, message: str, details: Any | None = None) -> None:
        super().__init__(422, code, message, details)


class NotFoundError(AppError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(404, code, message)


class ConflictError(AppError):
    def __init__(self, code: str, message: str, details: Any | None = None) -> None:
        super().__init__(409, code, message, details)
