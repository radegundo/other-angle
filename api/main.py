"""Same-origin API and production browser assets."""

import asyncio
import logging
import time
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from . import rooms, uploads
from .config import Settings
from .database import Database
from .schema import SEGMENT

log = logging.getLogger(__name__)


class Boundaries:
    """Bound even chunked requests before parsing JSON. Never echo input data in failures."""

    def __init__(self, app: ASGIApp):
        self.app = app
        self.downloads = asyncio.Semaphore(3)

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        api = scope["path"].startswith("/api/")

        async def wrapped(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.update(
                    {
                        "Referrer-Policy": "no-referrer",
                        "X-Content-Type-Options": "nosniff",
                        "Cross-Origin-Resource-Policy": "same-origin",
                        "X-Frame-Options": "DENY",
                        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
                        "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; connect-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:",
                    }
                )
                if api:
                    headers["Cache-Control"] = "private, no-store"
                elif scope["path"] in ("/", "/index.html", "/sw.js", "/angle.wasm"):
                    headers["Cache-Control"] = "no-cache"
            await send(message)

        if api and scope["method"] in {"POST", "PUT", "PATCH", "DELETE"}:
            headers = Headers(scope=scope)
            cap = SEGMENT if scope["method"] == "PATCH" else 12_288

            async def fail(code, detail):
                await JSONResponse({"detail": detail}, status_code=code)(scope, receive, wrapped)

            if headers.get("content-encoding", "identity") != "identity":
                return await fail(415, "Compressed requests are unsupported.")
            length = headers.get("content-length", "0")
            if not length.isascii() or not length.isdigit() or len(length) > 10 or int(length) > cap:
                return await fail(413, "Request too large.")
            data = bytearray()
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                if len(data) + len(message["body"]) > cap:
                    return await fail(413, "Request too large.")
                data.extend(message["body"])
                if not message.get("more_body"):
                    break
            sent = False

            async def limited():
                nonlocal sent
                if sent:
                    return await receive()
                sent = True
                return {"type": "http.request", "body": bytes(data), "more_body": False}

            return await self.app(scope, limited, wrapped)
        if api and scope["path"].endswith("/delivery"):
            # Cap simultaneous in-memory responses, including slow recipients.
            async with self.downloads:
                return await self.app(scope, receive, wrapped)
        return await self.app(scope, receive, wrapped)


def create_app(settings: Settings | None = None, clock=time.time) -> FastAPI:
    config = settings or Settings()
    db = Database(config)

    def now():
        return int(clock())

    async def reap():
        while True:
            await asyncio.sleep(config.cleanup_interval_seconds)
            try:
                await run_in_threadpool(db.cleanup, now())
            except SQLAlchemyError:
                log.warning("Room cleanup unavailable. Retrying next interval.")

    @asynccontextmanager
    async def lifespan(app):
        app.state.secret = config.initialize_secret()
        await run_in_threadpool(db.initialize)
        await run_in_threadpool(db.cleanup, now())
        task = asyncio.create_task(reap())
        try:
            yield
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
            db.engine.dispose()

    app = FastAPI(
        title="Other Angle",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        redirect_slashes=False,
    )
    app.state.config = config
    app.state.now = now
    app.state.db = db
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[h.strip() for h in config.allowed_hosts.split(",")],
        www_redirect=False,
    )
    app.add_middleware(Boundaries)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError):
        return JSONResponse({"detail": "Check the request format, range and required fields."}, 422)

    @app.exception_handler(SQLAlchemyError)
    async def busy(_: Request, exc: SQLAlchemyError):
        log.warning("Database operation unavailable (%s).", type(exc).__name__)
        return JSONResponse(
            {"detail": "Service temporarily busy. Retry shortly."}, 503, headers={"Retry-After": "2"}
        )

    @app.get("/api/health")
    def health():
        with db.transaction() as session:
            session.connection().exec_driver_sql("SELECT 1")
        return {"status": "ok", "protocol": 1}

    app.include_router(rooms.router)
    app.include_router(uploads.router)
    if config.web_dir.is_dir():
        app.mount("/", StaticFiles(directory=config.web_dir, html=True), name="web")
    return app
