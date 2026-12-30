"""Check the real Compose volumes through two container replacements.

Run with python -m tools.compose_check and a local Docker Engine. Only the
randomly named test project created by this command is taken down.
"""

import json
import os
import secrets
import subprocess as sp
import sys
import tempfile
from pathlib import Path

import httpx

from tools.exercise import ROOT, STEP, round_trip, silent


def run():
    project = "angle-check-" + secrets.token_hex(8)
    env = {
        **os.environ,
        "OA_DB_PASSWORD": secrets.token_urlsafe(34),
        "OA_ALLOWED_HOSTS": "127.0.0.1,localhost",
    }

    def compose(*args):
        return sp.check_output(
            [
                "docker",
                "compose",
                "--project-name",
                project,
                "--env-file",
                os.devnull,
                "--file",
                str(ROOT / "compose.yaml"),
                *args,
            ],
            cwd=ROOT,
            env=env,
            text=True,
        ).strip()

    def start(option):
        compose("up", option, "--detach", "--wait", "--wait-timeout", "120")
        endpoint = compose("port", "app", "8765")
        if endpoint != "127.0.0.1:8765":
            raise RuntimeError("The test expects the packaged loopback port.")
        ids = set(compose("ps", "--quiet").splitlines())
        assert len(ids) == 2
        return ids

    with (
        tempfile.TemporaryDirectory(prefix="angle-exchange-") as tmp,
        httpx.Client(
            base_url="http://127.0.0.1:8765", trust_env=False, headers={"Connection": "close"}, timeout=30
        ) as client,
    ):
        packet = (ROOT / "engine/vectors/seed.angle").read_bytes()
        clip = silent(ROOT, Path(tmp) / "roof.mp4")
        generations = []
        try:

            def check(option):
                ids = start(option)
                assert all(ids.isdisjoint(group) for group in generations)
                generations.append(ids)
                assert client.get("/api/health").json() == {"status": "ok", "protocol": 1}
                assert b"Other Angle" in client.get("/").raise_for_status().content
                assert (
                    client.get("/angle.wasm").raise_for_status().content
                    == (ROOT / "web/public/angle.wasm").read_bytes()
                )
                print(
                    f"Healthy app and database, generation {len(generations)}", file=sys.stderr, flush=True
                )

            check("--build")
            verified = round_trip(client, packet, clip, 1, recreate=lambda: check("--force-recreate"))
            assert verified and len(generations) == 3
        finally:
            compose("down", "--volumes", "--rmi", "local")

    return {
        "store": "PostgreSQL",
        "container_pairs_started": len(generations),
        "recovered_offset_bytes": 2 * STEP,
        "verified_bytes": len(clip),
        "delivery_id_stable_after_recreation": True,
        "withdrawal_confirmed": True,
    }


if __name__ == "__main__":
    print(json.dumps(run(), indent=2))
