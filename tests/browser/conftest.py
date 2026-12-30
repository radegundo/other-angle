"""Private, ephemeral loopback server and real browser contexts."""

import os
import shutil
import socket
import threading
import time
from pathlib import Path

import pytest
import uvicorn
from playwright.sync_api import sync_playwright

from api.main import create_app

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session")
def browser():
    if (
        not (ROOT / "web/dist/index.html").is_file()
        or not (ROOT / "artifacts/OtherAngle-offline.html").is_file()
    ):
        pytest.fail("Build the browser client first with python tools/build_web.py")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        try:
            yield browser
        finally:
            browser.close()


class Site(str):
    """In-memory capture of synthetic PATCH bytes at the server. No token headers."""

    patches: list[bytes]


@pytest.fixture
def site(config):
    config.web_dir = ROOT / "web/dist"
    app = create_app(config)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        address = Site(f"http://127.0.0.1:{port}/")
        address.patches = []

        async def observed(scope, receive, send):
            if scope.get("method") != "PATCH":
                return await app(scope, receive, send)

            async def accept():
                item = await receive()
                if item["type"] == "http.request":
                    address.patches.append(item["body"])
                return item

            return await app(scope, accept, send)

        server = uvicorn.Server(
            uvicorn.Config(
                observed, log_level="warning", access_log=False, ws="none", timeout_graceful_shutdown=3
            )
        )
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            deadline = time.monotonic() + 15
            while not server.started:
                if time.monotonic() > deadline or not thread.is_alive():
                    raise RuntimeError("The isolated server did not start.")
                time.sleep(0.025)
            yield address
        finally:
            server.should_exit = True
            thread.join(10)
            assert not thread.is_alive()


@pytest.fixture
def pages(browser):
    contexts = []
    errors = []

    def new(width=1280, height=880, service_workers="block", motion="no-preference"):
        context = browser.new_context(
            viewport={"width": width, "height": height},
            service_workers=service_workers,
            reduced_motion=motion,
            has_touch=width <= 480,
            accept_downloads=True,
        )
        contexts.append(context)
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on("pageerror", lambda exc: errors.append(str(exc)[:165]))
        return page

    yield new
    for context in contexts:
        context.close()
    assert not errors, errors
