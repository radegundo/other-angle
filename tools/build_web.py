"""Bundle the same application for a same-origin service and an offline HTML file."""

import base64
import hashlib
import json
import re
import subprocess as sp
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
PUBLIC = WEB / "dist"
PORTABLE = ROOT / "artifacts/OtherAngle-offline.html"


def inline(file: Path):
    content = base64.b64encode(file.read_bytes()).decode()
    mime = {
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".mp4": "video/mp4",
        ".webp": "image/webp",
        ".wasm": "application/wasm",
    }[file.suffix]
    return "data:" + mime + ";base64," + content


def pack():
    files = sorted(p for p in PUBLIC.rglob("*") if p.is_file() and p.name != "sw.js")
    static = {"/" + p.relative_to(PUBLIC).as_posix(): p for p in files}
    digest = hashlib.sha256()
    for path, file in static.items():
        digest.update(path.encode())
        digest.update(file.read_bytes())
    worker = (WEB / "worker.template").read_text()
    digest.update(worker.encode())
    version = "other-angle-shell-" + digest.hexdigest()[:20]
    (PUBLIC / "sw.js").write_text(
        worker.replace("__CACHE_VERSION__", version).replace("__ASSETS__", json.dumps(["/", *static]))
    )
    html = static["/index.html"].read_text()
    (css_file,) = PUBLIC.glob("assets/*.css")
    (js_file,) = PUBLIC.glob("assets/*.js")
    css = css_file.read_text()
    script = js_file.read_text()
    for path, file in static.items():
        if file.suffix == ".woff2":
            css = css.replace(path, inline(file))
    assert "url(/assets/" not in css and "</style" not in css.lower()
    data = {
        name: inline(file)
        for name, file in static.items()
        if name.startswith("/demo/") or name == "/angle.wasm"
    }
    value = json.dumps(data, separators=(",", ":"))
    html = re.sub('<link rel="manifest"[^>]+>', "", html)
    html = html.replace('href="/mark.svg"', 'href="' + inline(static["/mark.svg"]) + '"')
    html = re.sub('<script type="module" [^>]+></script>', "", html)
    html = re.sub('<link rel="stylesheet" [^>]+>', lambda _: "<style>" + css + "</style>", html)
    csp = (
        "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: data:; "
        "style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; worker-src data: blob:; "
        "font-src data:; connect-src data: blob:; form-action 'none'; base-uri 'none'"
    )
    html = html.replace(
        "<head>", "<head>" + '<meta http-equiv="Content-Security-Policy" content="' + csp + '">'
    )
    assert "</script" not in script.lower() and "</script" not in value.lower()
    html = html.replace(
        "</body>",
        '<script type="application/json" id="offline-resources">'
        + value
        + "</script>"
        + '<script type="module">'
        + script
        + "</script></body>",
    )
    PORTABLE.parent.mkdir(exist_ok=True)
    PORTABLE.write_text(html)
    print(f"Built {version} and {PORTABLE.name} ({PORTABLE.stat().st_size:,} bytes)")


if __name__ == "__main__":
    sp.run(["npm", "run", "build"], cwd=WEB, check=True)
    pack()
