"""FastAPI application factory for the MiniOS backend."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import (
    dashboard,
    deadlock,
    health,
    memory,
    processes,
    scheduling,
    simulations,
    virtual_memory,
)
from app.core.config import Settings
from app.core.errors import AppError
from app.database.session import Database
from app.engine.client import EngineClient

logger = logging.getLogger("minios")

SERVICE_VERSION = "1.0.0"


def _error_content(code: str, message: str, details: object | None = None) -> dict:
    error: dict[str, object] = {"code": code, "message": message}
    if details is not None:
        error["details"] = details
    return {"error": error}


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()

    database = Database(settings.database_url)
    database.init()
    engine = EngineClient(
        engine_path=settings.engine_path,
        timeout=settings.engine_timeout,
        max_request_bytes=settings.max_request_bytes,
    )
    engine_info = engine.health()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            yield
        finally:
            database.dispose()

    app = FastAPI(
        title="MiniOS API",
        version=SERVICE_VERSION,
        description=(
            "Backend for MiniOS, an operating-system resource management simulator. "
            "All scheduling, memory, paging, process and deadlock algorithms run in "
            "the compiled C++ engine."
        ),
        lifespan=lifespan,
    )

    app.state.settings = settings
    app.state.db = database
    app.state.engine = engine
    app.state.engine_info = engine_info

    @app.middleware("http")
    async def limit_request_size(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                length = int(content_length)
            except ValueError:
                return JSONResponse(
                    status_code=400,
                    content=_error_content(
                        "invalid_content_length", "Content-Length must be an integer."
                    ),
                )
            if length > settings.max_request_bytes:
                return JSONResponse(
                    status_code=413,
                    content=_error_content(
                        "request_too_large",
                        f"Request body exceeds the {settings.max_request_bytes} byte limit.",
                    ),
                )
        else:
            body = await request.body()
            if len(body) > settings.max_request_bytes:
                return JSONResponse(
                    status_code=413,
                    content=_error_content(
                        "request_too_large",
                        f"Request body exceeds the {settings.max_request_bytes} byte limit.",
                    ),
                )
        return await call_next(request)

    # CORS is added after the size middleware so its headers are present on
    # every response, including 413 and error responses.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_content(exc.code, exc.message, exc.details),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = []
        for error in exc.errors():
            details.append(
                {
                    "loc": [str(part) for part in error.get("loc", [])],
                    "msg": str(error.get("msg", "")),
                    "type": str(error.get("type", "")),
                }
            )
        return JSONResponse(
            status_code=422,
            content=_error_content(
                "validation_error", "Request validation failed.", details
            ),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(
        request: Request, exc: StarletteHTTPException
    ) -> JSONResponse:
        if exc.status_code == 404:
            code = "not_found"
        elif exc.status_code == 405:
            code = "method_not_allowed"
        else:
            code = "http_error"
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_content(code, str(exc.detail)),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(
            "Unhandled error while processing %s %s", request.method, request.url.path
        )
        return JSONResponse(
            status_code=500,
            content=_error_content(
                "internal_error", "An unexpected error occurred while processing the request."
            ),
        )

    app.include_router(health.router, prefix="/api")
    for module in (
        scheduling,
        memory,
        virtual_memory,
        processes,
        deadlock,
        simulations,
        dashboard,
    ):
        app.include_router(module.router, prefix="/api")

    @app.get("/", include_in_schema=False)
    def root() -> dict:
        return {
            "service": "MiniOS API",
            "version": SERVICE_VERSION,
            "docs": "/docs",
            "health": "/api/health",
        }

    return app


app = create_app()
