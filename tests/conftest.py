import os
import secrets
import shutil
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient
from playwright.sync_api import sync_playwright
from psycopg import sql

from api.main import Settings, create_app

ROOT = Path(__file__).resolve().parents[1]
PG = os.getenv("OA_TEST_PG")


@pytest.fixture(params=["sqlite", "postgres"] if PG else ["sqlite"])
def config(request, tmp_path):
    common = {
        "data_dir": tmp_path / "store",
        "web_dir": tmp_path / "no-static",
        "database_url": None,
        "secret": None,
        "max_rooms": 250,
        "creates_per_minute": 30,
        "max_stored_bytes": 512 * 1024 * 1024,
    }
    if request.param == "sqlite":
        yield Settings(**common)
        return
    schema = "test_" + secrets.token_hex(8)
    with psycopg.connect(PG, autocommit=True) as db:
        db.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        try:
            common["database_url"] = PG + ("&" if "?" in PG else "?") + "options=-csearch_path%3D" + schema
            yield Settings(**common)
        finally:
            db.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


class Clock:
    seconds = 1_800_000_000

    def __call__(self):
        return self.seconds


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def client(config, clock):
    with TestClient(create_app(config, clock)) as c:
        yield c


@pytest.fixture(scope="session")
def chromium():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or shutil.which("chromium"))
        try:
            yield browser
        finally:
            browser.close()
