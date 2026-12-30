import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256

import imageio_ffmpeg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from api import uploads
from api.database import Block, Room, UsedApproval
from api.main import create_app
from api.schema import SEGMENT
from tests.helpers import ENCODED, key, opened


@pytest.fixture(scope="session")
def clips(tmp_path_factory):
    base = tmp_path_factory.mktemp("clips")

    def encode(name, options=(), duration=5):
        path = base / name
        codec = "libx264" if name.endswith(".mp4") else "libvpx"
        subprocess.run(
            [
                imageio_ffmpeg.get_ffmpeg_exe(),
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=128x80:rate=25",
                *(["-f", "lavfi", "-i", "sine=f=512", "-c:a", "aac"] if name == "audio.mp4" else []),
                "-t",
                str(duration),
                "-c:v",
                codec,
                "-threads",
                "1",
                "-g",
                "50",
                *options,
                str(path),
            ],
            check=True,
        )
        return path.read_bytes()

    return {
        "mp4": encode("example.mp4"),
        "webm": encode("example.webm"),
        "tagged": encode("tagged.mp4", ["-metadata", "title=source private name"]),
        "long": encode("long.mp4", duration=8),
        "short": encode("short.mp4", duration=2),
        "audio": encode("audio.mp4"),
    }


def metadata(data, kind="mp4"):
    return {
        "size": len(data),
        "duration_ms": 5000,
        "revision": 1,
        "start_ms": 7340,
        "mime": "video/" + kind,
        "sha256": sha256(data).hexdigest(),
    }


def begin(c, url, guest, data, kind="mp4", **edits):
    k = {**key(), **guest}
    meta = {**metadata(data, kind), **edits}
    r = c.post(url + "/uploads", json=meta, headers=k)
    assert r.status_code == 201, r.text
    return url + "/uploads/" + r.json()["upload_id"], k, meta


def patch(c, path, h, offset, data):
    return c.patch(
        path, headers={**h, "Content-Type": uploads.PATCH_TYPE, "Upload-Offset": str(offset)}, content=data
    )


@pytest.mark.parametrize("kind", ["mp4", "webm"])
def test_resume_finalize_ranges_and_withdrawal(client, clips, kind):
    data = clips[kind]
    url, owner, guest = opened(client)
    path, approval, meta = begin(client, url, guest, data, kind)
    assert client.get(url + "/delivery", headers=owner).status_code == 409
    assert client.head(path, headers=guest).headers["upload-length"] == str(len(data))
    assert client.head(path, headers=owner).status_code == 403
    assert client.post(path + "/complete", headers=guest).status_code == 409
    first = patch(client, path, guest, 0, data[:321])
    assert first.status_code == 204 and first.headers["upload-offset"] == "321"
    assert patch(client, path, guest, 0, data[:321]).status_code == 409
    resumed = client.post(url + "/uploads", json=meta, headers=approval)
    assert resumed.status_code == 200 and resumed.json()["offset"] == 321
    assert client.post(url + "/uploads", json={**meta, "start_ms": 0}, headers=approval).status_code == 409
    assert client.post(url + "/uploads", json=meta, headers={**guest, **key()}).status_code == 409
    assert client.head(path, headers=guest).headers["upload-offset"] == "321"
    assert patch(client, path, guest, 321, data[321:]).status_code == 204
    ready = client.post(path + "/complete", headers=guest)
    assert ready.status_code == 200, ready.text
    assert ready.json()["state"] == "ready" and ready.json()["delivery_id"]
    assert client.post(path + "/complete", headers=guest).json() == ready.json()
    assert client.post(url + "/uploads", json=meta, headers=approval).json() == ready.json()
    assert client.head(path, headers=guest).headers["upload-offset"] == str(len(data))
    assert client.get(url + "/delivery", headers=guest).status_code == 403
    assert client.delete(path, headers=guest).status_code == 409
    assert client.post(url + "/decline", json={"revision": 1}, headers=guest).status_code == 409
    assert (
        client.put(url + "/request", json={"packet": ENCODED, "revision": 1}, headers=owner).status_code
        == 409
    )
    receipt = client.get(url + "/delivery", headers=owner)
    assert receipt.content == data and receipt.headers["content-type"] == "video/" + kind
    assert receipt.headers["etag"] == '"' + meta["sha256"] + '"'
    for value, expected in [
        ("0-14", data[:15]),
        ("-17", data[-17:]),
        ("8-", data[8:]),
        ("9-9999999", data[9:]),
    ]:
        r = client.get(url + "/delivery", headers={**owner, "Range": "bytes=" + value})
        assert r.status_code == 206 and r.content == expected
        assert r.headers["content-range"].endswith("/" + str(len(data)))
    for value in ["-0", "-", "25-2", "99999999-", "1-3,8-9", "bad", "2-" + "0" * 75]:
        r = client.get(url + "/delivery", headers={**owner, "Range": "bytes=" + value})
        assert r.status_code == 416 and r.headers["content-range"] == "bytes */" + str(len(data))
    assert (
        client.get(url + "/delivery", headers={**owner, "Range": "bytes=0-5", "If-Range": '"old"'}).content
        == data
    )
    assert client.delete(url, headers=guest).status_code == 204
    assert client.get(url + "/delivery", headers=owner).status_code == 404
    with client.app.state.db.transaction() as db:
        assert all(db.scalar(select(table)) is None for table in (Block, Room, UsedApproval))


def test_reject_stale_approval_and_wrong_room(client, clips):
    url, owner, guest = opened(client)
    data = clips["mp4"]
    other = opened(client)[2]
    endpoint = url + "/uploads"
    assert client.post(endpoint, json=metadata(data), headers={**key(), **owner}).status_code == 403
    assert client.post(endpoint, json=metadata(data), headers={**key(), **other}).status_code == 404
    client.put(url + "/request", json={"revision": 1, "packet": ENCODED}, headers=owner).raise_for_status()
    assert client.post(endpoint, json=metadata(data), headers={**key(), **guest}).status_code == 409
    path, _, _ = begin(client, url, guest, data, revision=2)
    for h, code in [(owner, 403), (other, 404)]:
        assert patch(client, path, h, 0, data).status_code == code
        assert client.delete(path, headers=h).status_code == code
        assert client.post(path + "/complete", headers=h).status_code == code
    assert patch(client, path + "1", guest, 0, data).status_code == 404
    assert client.head(path, headers=guest).headers["upload-offset"] == "0"


def test_discard_corrupt_file(client, clips):
    data = clips["mp4"]
    url, owner, guest = opened(client)
    path, h, m = begin(client, url, guest, data)
    assert patch(client, path, guest, 0, data[:-1] + bytes([data[-1] ^ 1])).status_code == 204
    assert client.post(path + "/complete", headers=guest).status_code == 422
    assert client.get(url + "/delivery", headers=owner).status_code == 409
    assert client.delete(path, headers=guest).status_code == 204
    assert client.post(url + "/uploads", headers=h, json=m).status_code == 409
    new = begin(client, url, guest, data)[0]
    assert new != path and client.head(path, headers=guest).status_code == 404


def test_reject_non_excerpts(client, clips):
    for data in [
        clips["long"],
        clips["short"],
        clips["tagged"],
        clips["audio"],
        clips["webm"],
        b"fakeftypbad",
    ]:
        url, owner, guest = opened(client)
        path, _, _ = begin(client, url, guest, data)
        assert patch(client, path, guest, 0, data).status_code == 204
        assert client.post(path + "/complete", headers=guest).status_code == 422
        assert client.get(url + "/delivery", headers=owner).status_code == 409


def test_offset_boundaries_and_limits(client, clips, config):
    url, _owner, guest = opened(client)
    for bad in [
        {"revision": -1},
        {"duration_ms": 4900},
        {"duration_ms": 5000.0},
        {"mime": "audio/ogg"},
        {"size": 0},
        {"size": 33_554_433},
        {"start_ms": 86_400_001},
        {"sha256": "W" * 64},
        {"source": "secret"},
    ]:
        r = client.post(
            url + "/uploads", headers={**key(), **guest}, json={**metadata(clips["mp4"]), **bad}
        )
        assert r.status_code == 422, r.text
    data = b"b" * (SEGMENT + 432)
    config.max_stored_bytes = len(data)
    path, _, _ = begin(client, url, guest, data)
    u2, _, g2 = opened(client)
    assert client.post(u2 + "/uploads", headers={**key(), **g2}, json=metadata(data)).status_code == 429
    assert patch(client, path, guest, -1, b"a").status_code == 422
    assert patch(client, path, guest, 0, b"").status_code == 422
    assert patch(client, path, guest, 0, data).status_code == 413
    assert (
        client.patch(path, headers={**guest, "Content-Type": "text/plain"}, content=b"x").status_code == 415
    )
    for i in range(8):
        assert patch(client, path, guest, i, data[i : i + 1]).status_code == 204
    assert patch(client, path, guest, 8, data[8 : 8 + SEGMENT]).status_code == 204
    assert patch(client, path, guest, SEGMENT + 8, data[-425:]).status_code == 413
    assert patch(client, path, guest, SEGMENT + 8, data[-424:]).status_code == 204
    with client.app.state.db.transaction() as db:
        assert db.scalar(select(func.count()).select_from(Block)) == 2
        room = db.scalar(select(Room).where(Room.size > 0))
        assert uploads.read(db, room, SEGMENT - 3, SEGMENT + 7) == data[SEGMENT - 3 : SEGMENT + 7]
    assert client.delete(path, headers=guest).status_code == 204
    begin(client, u2, g2, data)


def test_midway_restart(config, clock, clips):
    data = clips["mp4"]
    with TestClient(create_app(config, clock)) as c:
        url, owner, guest = opened(c)
        path, _, _ = begin(c, url, guest, data)
        assert patch(c, path, guest, 0, data[:888]).status_code == 204
    with TestClient(create_app(config, clock)) as c:
        assert c.head(path, headers=guest).headers["upload-offset"] == "888"
        assert patch(c, path, guest, 888, data[888:]).status_code == 204
        assert c.post(path + "/complete", headers=guest).status_code == 200
    with TestClient(create_app(config, clock)) as c:
        assert c.get(url + "/delivery", headers=owner).content == data


def test_competing_writers_and_finalizers(client, clips):
    url, owner, guest = opened(client)
    data = clips["mp4"]

    def approve(_):
        return client.post(url + "/uploads", json=metadata(data), headers={**key(), **guest})

    with ThreadPoolExecutor(max_workers=5) as pool:
        r = list(pool.map(approve, range(5)))
        assert sorted(x.status_code for x in r) == [201, 409, 409, 409, 409]
        path = url + "/uploads/" + next(x.json()["upload_id"] for x in r if x.status_code == 201)
        responses = list(pool.map(lambda _: patch(client, path, guest, 0, data), range(5)))
        assert sorted(x.status_code for x in responses) == [204, 409, 409, 409, 409]
        done = list(pool.map(lambda _: client.post(path + "/complete", headers=guest), range(5)))
        assert all(r.status_code == 200 for r in done) and len({r.json()["delivery_id"] for r in done}) == 1
    assert client.get(url + "/delivery", headers=owner).content == data


def test_withdraw_during_verification(client, clips, monkeypatch):
    url, owner, guest = opened(client)
    data = clips["mp4"]
    path, _, _ = begin(client, url, guest, data)
    patch(client, path, guest, 0, data).raise_for_status()
    started = threading.Event()
    release = threading.Event()

    def verify(*_):
        started.set()
        assert release.wait(5)

    monkeypatch.setattr(uploads, "verify_media", verify)
    with ThreadPoolExecutor() as pool:
        done = pool.submit(client.post, path + "/complete", headers=guest)
        assert started.wait(5)
        try:
            assert client.delete(url, headers=guest).status_code == 204
        finally:
            release.set()
        assert done.result().status_code == 404
    assert client.get(url + "/delivery", headers=owner).status_code == 404


def test_expiry_erases_partial_bytes(client, clock, clips):
    url, _, guest = opened(client)
    path, _, _ = begin(client, url, guest, clips["mp4"])
    patch(client, path, guest, 0, clips["mp4"][:100]).raise_for_status()
    clock.seconds += 3600
    assert client.head(path, headers=guest).status_code in (404, 410)
    store = client.app.state.db
    store.cleanup(clock.seconds)
    with store.transaction() as db:
        assert db.scalar(select(Block)) is None
        assert db.scalar(select(UsedApproval)) is None
