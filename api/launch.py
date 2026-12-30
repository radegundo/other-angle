"""Private foreground launcher. The optional TLS key stays outside the project."""

import argparse
import os
from pathlib import Path

import uvicorn

from .config import Settings
from .main import create_app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=8765, type=int)
    parser.add_argument("--cert", type=Path)
    parser.add_argument("--key", type=Path)
    args = parser.parse_args()
    if bool(args.cert) != bool(args.key):
        parser.error("--cert and --key must be supplied together")
    if not 1 <= args.port <= 65535:
        parser.error("Use a port between 1 and 65535")
    os.umask(0o077)
    config = Settings()
    if not (config.web_dir / "index.html").is_file():
        parser.error("Missing web application. Run python tools/build_web.py first.")
    uvicorn.run(
        create_app(config),
        host=args.host,
        port=args.port,
        access_log=False,
        server_header=False,
        ws="none",
        ssl_certfile=args.cert,
        ssl_keyfile=args.key,
        timeout_graceful_shutdown=10,
    )


if __name__ == "__main__":
    main()
