"""Run private end-to-end TLS delivery checks against a temporary local server only.

The script accepts no network target. Use with_pg.py to supply a disposable PG cluster.
Use --application DIR to check an extracted distribution, including its launcher and lockfile.
"""

import argparse
import base64
import hashlib
import json
import os
import secrets
import shutil
import signal
import socket
import ssl
import subprocess as sp
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from pathlib import Path

import av
import httpx
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[1]
COUNT = 24
PARALLEL = 6
STEP = 65536


def digest(data):
    return hashlib.sha256(data).hexdigest()


def key():
    return {"Idempotency-Key": secrets.token_urlsafe(24)}


def token(data, role):
    return {"Authorization": "Bearer " + data[role + "_token"]}


def silent(root, out):
    sp.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-y",
            "-i",
            root / "web/public/demo/launch_b.mp4",
            "-vf",
            "trim=start=7.34:end=12.34,setpts=PTS-STARTPTS",
            "-an",
            "-map_metadata",
            "-1",
            "-threads",
            "2",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            out,
        ],
        check=True,
    )
    with av.open(str(out)) as clip:
        timestamps = [frame.time for frame in clip.decode(video=0)]
        assert len(timestamps) == 150 and timestamps[0] == 0 and timestamps[-1] < 5
        assert clip.duration == 5_000_000 and len(clip.streams) == 1
    data = out.read_bytes()
    assert len(data) > STEP * 3
    return data


@contextmanager
def child(command, cwd, env, log):
    process = sp.Popen(command, cwd=cwd, env=env, stdout=log, stderr=log, start_new_session=True)
    try:
        yield process
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(15)
            except sp.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()


def local_proxy(root, base, url, upstream, log):
    # Exercise the example's actual request limit and forwarding rules. Keep
    # listeners, certificates, logs and Caddy's state local to this test.
    binary = shutil.which("caddy")
    if not binary:
        raise SystemExit("--caddy needs a local caddy executable on PATH")
    example = (root / "docs/Caddyfile.example").read_text()
    assert example.count("{$OA_DOMAIN} {") == example.count("127.0.0.1:8765") == 1
    site = example.replace("127.0.0.1:8765", f"127.0.0.1:{upstream}").replace(
        "{$OA_DOMAIN} {", "{$OA_DOMAIN} {\n\tbind 127.0.0.1\n\ttls local-cert.pem local-key.pem"
    )
    config = base / "Caddyfile"
    config.write_text("{\n\tadmin off\n\tauto_https off\n}\n" + site)
    env = {"HOME": str(base), "XDG_CONFIG_HOME": str(base), "XDG_DATA_HOME": str(base), "OA_DOMAIN": url}
    return child([binary, "run", "--config", config], base, env, log)


@contextmanager
def temporary_service(root, base, *, caddy=False):
    cert = base / "local-cert.pem"
    key_file = base / "local-key.pem"
    sp.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "1",
            "-subj",
            "/CN=127.0.0.1",
            "-addext",
            "subjectAltName=IP:127.0.0.1",
            "-out",
            cert,
            "-keyout",
            key_file,
        ],
        check=True,
        stderr=sp.DEVNULL,
    )
    with socket.socket() as sock, socket.socket() as backend:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        backend.bind(("127.0.0.1", 0))
        upstream = backend.getsockname()[1] if caddy else port
    ctx = ssl.create_default_context(cafile=str(cert))
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith("OA_") and k not in ("VIRTUAL_ENV", "PYTHONPATH")
    }
    env["OA_DATA_DIR"] = str(base / "private")
    env["UV_PROJECT_ENVIRONMENT"] = str(base / "runtime")
    if pg := os.getenv("OA_TEST_PG"):
        if not (
            pg.startswith("postgresql://oa_test@/postgres?host=%2Ftmp%2Foa-test-")
            and pg.endswith("&port=54792")
        ):
            raise SystemExit("Use the disposable cluster supplied by tools/with_pg.py.")
        env["OA_DATABASE_URL"] = pg
    log = base / "launch.log"
    url = f"https://127.0.0.1:{port}"
    with (
        log.open("wb") as stream,
        httpx.Client(base_url=url, verify=ctx, timeout=30, trust_env=False) as client,
        ExitStack() as processes,
    ):
        command = [root / "start", "--port", str(upstream)]
        if not caddy:
            command.extend(["--key", key_file, "--cert", cert])
        running = [processes.enter_context(child(command, root, env, stream))]
        if caddy:
            running.append(processes.enter_context(local_proxy(root, base, url, upstream, stream)))
        until = time.monotonic() + 120
        while time.monotonic() < until:
            if any(process.poll() is not None for process in running):
                raise RuntimeError("The launch failed. " + log.read_text()[-650:])
            try:
                health = client.get("/api/health")
                if health.status_code == 200 and health.json() == {"status": "ok", "protocol": 1}:
                    break
            except httpx.ConnectError:
                pass
            time.sleep(0.15)
        else:
            raise RuntimeError("Local HTTPS service did not start.")
        assert "Other Angle" in client.get("/").raise_for_status().text
        assert (
            client.get("/angle.wasm").raise_for_status().content
            == (root / "web/public/angle.wasm").read_bytes()
        )
        yield client
    assert "Bearer " not in log.read_text() and "/api/rooms/" not in log.read_text()


def round_trip(client, packet, clip, i, *, recreate=None):
    header = key()
    body = {"packet": base64.b64encode(packet).decode(), "ttl_minutes": 5}
    response = client.post("/api/rooms", headers=header, json=body).raise_for_status()
    created = response.json()
    assert client.post("/api/rooms", headers=header, json=body).json() == created
    path = "/api/rooms/" + created["id"]
    guest, owner = token(created, "guest"), token(created, "owner")
    assert client.get(path + "/request", headers=guest).content == packet
    meta = {
        "revision": 1,
        "start_ms": 7340,
        "duration_ms": 5000,
        "size": len(clip),
        "mime": "video/mp4",
        "sha256": digest(clip),
    }
    approval = {**guest, **key()}
    item = client.post(path + "/uploads", headers=approval, json=meta).raise_for_status().json()
    route = path + "/uploads/" + item["upload_id"]
    pos = 0
    stop_at = (i % 3) * STEP
    while pos < len(clip):
        block = clip[pos : pos + STEP]

        def send(offset, payload):
            return client.patch(
                route,
                headers={
                    **guest,
                    "Content-Type": "application/offset+octet-stream",
                    "Upload-Offset": str(offset),
                },
                content=payload,
            )

        answer = send(pos, block)
        if pos == stop_at:
            # Treat the PATCH response as lost. Reopen the approval and recover only from HEAD.
            if recreate:
                recreate()
                # Persist the service key too. The same creation must still recover the two roles.
                latest = client.post("/api/rooms", headers=header, json=body).raise_for_status().json()
                assert all(
                    latest[k] == created[k]
                    for k in ("id", "revision", "expires_at", "owner_token", "guest_token")
                )
                assert latest["state"] == "uploading" and latest["offset"] == pos + len(block)
            replay = client.post(path + "/uploads", headers=approval, json=meta).raise_for_status().json()
            assert replay["upload_id"] == item["upload_id"]
            ack = client.head(route, headers=guest).raise_for_status()
            next_byte = int(ack.headers["Upload-Offset"])
            # A stale duplicate is a separate negative probe. It must not move the cursor.
            assert send(pos, block).status_code == 409
        else:
            next_byte = int(answer.raise_for_status().headers["Upload-Offset"])
        assert pos + len(block) == next_byte
        pos = next_byte

    def finalize():
        for _ in range(5):
            r = client.post(route + "/complete", headers=guest)
            if r.status_code != 503:
                return r.raise_for_status().json()
            time.sleep(0.25)
        raise RuntimeError("Verifier did not complete")

    first = finalize()
    if recreate:
        recreate()
    assert first["state"] == "ready" and finalize() == first
    download = client.get(path + "/delivery", headers=owner).raise_for_status()
    assert download.content == clip and download.headers["Content-Type"] == "video/mp4"
    partial = client.get(path + "/delivery", headers={**owner, "Range": "bytes=65534-65538"})
    assert partial.status_code == 206 and partial.content == clip[65534:65539]
    assert partial.headers["content-range"] == f"bytes 65534-65538/{len(clip)}"
    assert "no-store" in partial.headers["cache-control"]
    assert client.get(path + "/delivery", headers=guest).status_code == 403
    assert client.delete(path, headers=guest).status_code == 204
    assert client.get(path, headers=owner).status_code == 404
    return first["delivery_id"]


def run(root, *, caddy=False):
    with tempfile.TemporaryDirectory(prefix="oa-exchange-") as tmp:
        base = Path(tmp)
        clip = silent(root, base / "silent.mp4")
        packet = (root / "engine/vectors/seed.angle").read_bytes()
        with (
            temporary_service(root, base, caddy=caddy) as client,
            ThreadPoolExecutor(max_workers=PARALLEL) as pool,
        ):
            ids = list(pool.map(lambda i: round_trip(client, packet, clip, i), range(COUNT)))
            assert len(ids) == len(set(ids)) == COUNT
    return {
        "transport": "HTTPS with an ephemeral loopback certificate verified by the client",
        "tls_termination": "Caddy" if caddy else "Uvicorn",
        "store": "PostgreSQL" if os.getenv("OA_TEST_PG") else "SQLite",
        "concurrent_clients": PARALLEL,
        "rooms": COUNT,
        "reissued_creations": COUNT,
        "ignored_patch_responses": COUNT,
        "resumes_via_head": COUNT,
        "stale_patch_conflicts": COUNT,
        "finalization_attempts_minimum": COUNT * 2,
        "distinct_delivery_ids": len(set(ids)),
        "byte_identical_downloads": COUNT,
        "verified_byte_ranges": COUNT,
        "denied_guest_downloads": COUNT,
        "withdrawals": COUNT,
        "media": "One silent Artemis I H.264 export reused for transport testing. The sound packet is a separate protocol fixture.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--caddy", action="store_true", help="Terminate TLS at a disposable loopback Caddy")
    parser.add_argument("--application", type=Path, default=ROOT)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = json.dumps(run(args.application.resolve(), caddy=args.caddy), indent=2) + "\n"
    if args.output:
        args.output.write_text(report)
    print(report)
