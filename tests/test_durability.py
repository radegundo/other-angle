"""Race different state transitions, not only repeated HTTP requests."""

import time
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient
from sqlalchemy import event, select
from sqlalchemy.exc import OperationalError

from api.database import Block, Room
from api.main import create_app
from tests.helpers import ENCODED, create, key, opened
from tests.test_uploads import begin, metadata, patch


def test_capacity_is_serialized(client, config):
    config.max_rooms = 2
    with ThreadPoolExecutor(max_workers=6) as pool:
        result = list(pool.map(lambda _: create(client).status_code, range(6)))
    assert sorted(result) == [201, 201, 429, 429, 429, 429]


def test_simultaneous_revision_and_consent(client):
    url, owner, guest = opened(client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        change = pool.submit(
            client.put, url + "/request", headers=owner, json={"packet": ENCODED, "revision": 1}
        )
        share = pool.submit(client.post, url + "/uploads", headers={**guest, **key()}, json=metadata(b"1"))
        assert (change.result().status_code, share.result().status_code) in [(200, 409), (409, 201)]
    data = client.get(url, headers=guest).json()
    assert (data["state"], data["revision"]) in [("waiting", 2), ("uploading", 1)]


def test_global_upload_reservation(client, config):
    config.max_stored_bytes = 50
    rooms = [opened(client) for _ in range(3)]

    def reserve(args):
        url, _, guest = args
        return client.post(
            url + "/uploads", headers={**guest, **key()}, json=metadata(b"x" * 30)
        ).status_code

    with ThreadPoolExecutor(max_workers=3) as pool:
        assert sorted(pool.map(reserve, rooms)) == [201, 429, 429]


def test_offset_and_data_rollback_together(client):
    url, _, guest = opened(client)
    path, _, _ = begin(client, url, guest, b"abcd")
    engine = client.app.state.db.engine

    def fail_insert(_conn, _cursor, statement, _params, _context, _many):
        if statement.startswith("INSERT INTO block"):
            raise OperationalError("fixture", (), RuntimeError("test storage unavailable"))

    event.listen(engine, "before_cursor_execute", fail_insert)
    try:
        r = patch(client, path, guest, 0, b"abcd")
        assert r.status_code == 503 and "fixture" not in r.text and "unavailable" not in r.text
    finally:
        event.remove(engine, "before_cursor_execute", fail_insert)
    assert client.head(path, headers=guest).headers["Upload-Offset"] == "0"
    assert patch(client, path, guest, 0, b"abcd").status_code == 204


def test_lifespan_cleanup(config, clock):
    config.cleanup_interval_seconds = 0.1
    app = create_app(config, clock)
    with TestClient(app) as c:
        url, _, guest = opened(c)
        path = begin(c, url, guest, b"abcdef")[0]
        patch(c, path, guest, 0, b"abc").raise_for_status()
        clock.seconds += 3601
        limit = time.monotonic() + 3
        while time.monotonic() < limit:
            with app.state.db.transaction() as session:
                if session.scalar(select(Room)) is None:
                    assert session.scalar(select(Block)) is None
                    return
            time.sleep(0.025)
        raise AssertionError("Lifespan did not erase the expired room.")


def test_controlled_response_and_host_validation(client):
    r = client.get("/api/health")
    assert r.headers["referrer-policy"] == "no-referrer"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert client.get("/api/health", headers={"Host": "other.invalid"}).status_code == 400
    assert client.get("/api/health/").status_code == 404
    assert (
        client.post("/api/rooms", content=b"{bad", headers={"Content-Type": "application/json"}).status_code
        == 422
    )
