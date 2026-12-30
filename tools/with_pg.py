"""Run a command against an ephemeral PostgreSQL cluster on a private UNIX socket."""

import os
import shutil
import signal
import subprocess as sp
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Pass a test command, e.g. python tools/with_pg.py pytest -q")
    if os.getuid() == 0 or not all(shutil.which(x) for x in ("initdb", "pg_ctl", "postgres")):
        raise SystemExit("Run as a non-root user and place the PostgreSQL server bin directory on PATH.")
    with tempfile.TemporaryDirectory(prefix="oa-test-", dir="/tmp") as tmp:
        base = Path(tmp)
        data = base / "cluster"
        log = base / "postgres.log"
        env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
        sp.run(
            [
                "initdb",
                "--no-sync",
                "--auth-local=trust",
                "--auth-host=reject",
                "-U",
                "oa_test",
                "-D",
                data,
                "--no-locale",
                "--encoding=UTF8",
            ],
            stdout=sp.DEVNULL,
            check=True,
            env=env,
        )
        ctl = ["pg_ctl", "-D", data, "-w", "-t", "30"]
        options = f"-k {base} -h '' -p 54792 -c shared_buffers=16MB -c max_connections=35 -c jit=off"
        try:
            sp.run([*ctl, "-l", log, "-o", options, "start"], check=True, env=env)
        except sp.CalledProcessError:
            if log.is_file():
                print(log.read_text()[-900:], file=sys.stderr)
            raise

        # subprocess.run interrupts its child on an exception. Also shut down the
        # detached postmaster when a CI executor asks us to terminate early.
        def interrupted(signum, _frame):
            raise SystemExit(128 + signum)

        previous = signal.signal(signal.SIGTERM, interrupted)
        try:
            env["OA_TEST_PG"] = "postgresql://oa_test@/postgres?host=" + quote(tmp, safe="") + "&port=54792"
            return sp.run(sys.argv[1:], env=env, check=False).returncode
        finally:
            signal.signal(signal.SIGTERM, previous)
            sp.run([*ctl, "-m", "fast", "stop"], env=env, check=True)


if __name__ == "__main__":
    sys.exit(main())
