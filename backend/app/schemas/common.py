"""Shared schema base classes and error shapes."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict


class StrictRequest(BaseModel):
    """Base for request bodies: strict types, no unknown fields, trimmed strings."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail
