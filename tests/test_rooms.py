import base64
import re
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from api.database import Creation, Room
from api.main import create_app
from tests.helpers import ENCODED, PACKET, auth, create, key, opened


def test_roles_and_no_token_leaks(client, config):
    k = key()
    response = create(client, k)
    room = response.json()
    assert response.status_code == 201 and room["role"] == "owner"
    assert re.fullmatch("[0-9a-f]{32}", room["id"])
    assert room["state"] == "waiting" and room["revision"] == 1
    assert "no-store" in response.headers["cache-control"]
    assert room["owner_token"] != room["guest_token"]
    url = "/api/rooms/" + room["id"]
    for role in ["owner", "guest"]:
        assert re.fullmatch("[a-zA-Z0-9_-]{43}", room[role + "_token"])
        h = auth(room, role)
        status = client.get(url, headers=h)
        assert status.status_code == 200 and status.json()["role"] == role
        assert set(status.json()) == set(room) - {"owner_token", "guest_token"}
        packet = client.get(url + "/request", headers=h)
        assert packet.headers["etag"] == '"1"' and packet.content == PACKET
        assert "no-store" in packet.headers["cache-control"]
    assert (config.data_dir / "service.key").stat().st_mode & 0o077 == 0
    with client.app.state.db.transaction() as db:
        record = db.scalar(select(Room))
        logged = db.scalar(select(Creation))
        assert record.owner != room["owner_token"] and record.guest != room["guest_token"]
        assert logged.key_digest != k["Idempotency-Key"]
    for headers in [{}, {"Authorization": "Bearer " + "Z" * 43}, opened(client)[1]]:
        assert client.get(url, headers=headers).status_code == 404
        assert client.get(url + "/request", headers=headers).status_code == 404
        assert client.delete(url, headers=headers).status_code == 404
    assert client.get(url + "?token=" + room["guest_token"]).status_code == 404


def test_idempotent_creation_and_no_resurrection(client):
    k = key()
    first = create(client, k)
    retry = create(client, k)
    assert retry.status_code == 200 and retry.json() == first.json()
    assert create(client, k, ttl=45).status_code == 409
    data = first.json()
    url = "/api/rooms/" + data["id"]
    assert client.delete(url, headers=auth(data, "guest")).status_code == 204
    assert client.get(url, headers=auth(data, "owner")).status_code == 404
    assert create(client, k).status_code == 410


def test_concurrent_creation(client):
    k = key()
    with ThreadPoolExecutor(max_workers=5) as pool:
        out = list(pool.map(lambda _: create(client, k), range(5)))
    assert sorted(x.status_code for x in out) == [200, 200, 200, 200, 201]
    assert all(r.json() == out[0].json() for r in out)


def test_refuse_stale_revisions_and_wrong_roles(client):
    url, owner, guest = opened(client)
    body = {"revision": 1}
    change = {"packet": ENCODED, **body}
    assert client.post(url + "/decline", json=body, headers=owner).status_code == 403
    assert client.put(url + "/request", json=change, headers=guest).status_code == 403
    for _ in range(2):
        assert client.post(url + "/decline", json=body, headers=guest).json()["state"] == "declined"
    current = client.put(url + "/request", json=change, headers=owner).json()
    assert (current["state"], current["revision"]) == ("waiting", 2)
    assert client.put(url + "/request", json=change, headers=owner).status_code == 409
    assert client.post(url + "/decline", json=body, headers=guest).status_code == 409
    assert client.get(url + "/request", headers=guest).headers["etag"] == '"2"'


def test_expiry_erases_packet_and_later_tombstone(client, clock):
    k = key()
    data = create(client, k, 5).json()
    url = "/api/rooms/" + data["id"]
    clock.seconds += 300
    assert client.get(url, headers=auth(data, "guest")).status_code in (410, 404)
    db = client.app.state.db
    db.cleanup(clock.seconds)
    with db.transaction() as session:
        assert session.scalar(select(Room)) is None and session.scalar(select(Creation)) is not None
    assert create(client, k, 5).status_code == 410
    clock.seconds += 86400
    db.cleanup(clock.seconds)
    with db.transaction() as session:
        assert session.scalar(select(Creation)) is None


def test_room_restart(config, clock):
    k = key()
    with TestClient(create_app(config, clock)) as first:
        new = create(first, k).json()
    with TestClient(create_app(config, clock)) as second:
        assert create(second, k).json() == new
        assert second.get("/api/rooms/" + new["id"], headers=auth(new, "owner")).status_code == 200


@pytest.mark.parametrize(
    "extra",
    [
        {"ttl_minutes": 4},
        {"ttl_minutes": 1441},
        {"ttl_minutes": "60"},
        {"ttl_minutes": True},
        {"packet": "wrong"},
        {"packet": "X" * 9528},
        {"packet": base64.b64encode(PACKET[:8] + bytes(7136)).decode()},
        {"filename": "never-echo-this"},
    ],
)
def test_bad_requests(client, extra):
    r = client.post("/api/rooms", json={"packet": ENCODED, **extra}, headers=key())
    assert r.status_code == 422
    assert "never-echo-this" not in r.text and ENCODED not in r.text
    assert isinstance(r.json()["detail"], str)


def test_quotas_and_size_checks(client, config, clock):
    assert client.get("/api/health").json() == {"status": "ok", "protocol": 1}
    assert create(client, {"Idempotency-Key": "short"}).status_code == 422
    assert client.post("/api/rooms", content=b"A" * 13_000).status_code == 413
    assert client.post("/api/rooms", content=iter([b"A" * 6000, b"b" * 6500])).status_code == 413
    assert client.post("/api/rooms", headers={"Content-Encoding": "gzip"}).status_code == 415
    config.max_rooms = 1
    config.creates_per_minute = 1
    k = key()
    a = create(client, k)
    assert a.status_code == 201 and create(client, k).status_code == 200
    assert create(client).status_code == 429
    clock.seconds += 70
    assert create(client).status_code == 429
    assert client.delete("/api/rooms/" + a.json()["id"], headers=auth(a.json(), "owner")).status_code == 204
    assert create(client).status_code == 201
