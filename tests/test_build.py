"""A source update must invalidate both the private and the served editor."""

import os
import runpy
import shutil
import subprocess
import sys
from pathlib import Path


def test_reuse_requires_current_source_and_both_build_products(tmp_path):
    root = Path(__file__).resolve().parents[1]
    script = tmp_path / "tools/build_web.py"
    script.parent.mkdir()
    shutil.copyfile(root / "tools/build_web.py", script)
    for name in (
        "index.html",
        "worker.template",
        "package.json",
        "package-lock.json",
        "tsconfig.json",
        "vite.config.ts",
        "src/App.tsx",
        "public/demo/camera.mp4",
        "dist/index.html",
        "dist/sw.js",
    ):
        path = tmp_path / "web" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(name)
    outputs = tmp_path / "artifacts"
    outputs.mkdir()
    portable = outputs / "OtherAngle-offline.html"
    portable.write_text("demo")
    digest = runpy.run_path(str(script))["input_digest"]()
    (outputs / "web-inputs.sha256").write_text(digest + "\n")

    def run(flag):
        # Even if npm is installed locally, this check must never run it.
        return subprocess.run(
            [sys.executable, script, flag],
            env={**os.environ, "PATH": str(tmp_path)},
            text=True,
            capture_output=True,
            check=False,
            timeout=10,
        )

    source = tmp_path / "web/src/App.tsx"
    assert run("--ensure").returncode == 0
    original = source.stat()
    source.write_text("new/App.tsx")
    os.utime(source, ns=(original.st_atime_ns, original.st_mtime_ns))
    assert "outdated" in run("--check").stderr
    assert "Install Node" in run("--ensure").stderr
    source.write_text("src/App.tsx")
    assert run("--check").returncode == 0
    for path in (portable, tmp_path / "web/dist/sw.js", tmp_path / "web/public/demo/camera.mp4"):
        saved = path.read_bytes()
        path.unlink()
        assert "outdated" in run("--check").stderr
        path.write_bytes(saved)
    assert run("--ensure").returncode == 0
