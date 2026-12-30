# Launch and verification

[Home](../README.md) · [Data lifetime and concurrency](architecture.md) · [Interview guide](interview.md)

## Fastest route

Unpack the private ZIP with a tool that preserves executable bits and enter `OtherAngle/`. The film and the offline HTML in `artifacts/` open locally without an installation. For a live room on one computer, start the relay on the local loopback address.

```sh
./start
```

Open [127.0.0.1 on port 8765](http://127.0.0.1:8765/). This address is local to the computer running the server. Use the same hostname in both tabs. A phone’s loopback address points to the phone itself. To stop the service, press Ctrl+C in its terminal. The app keeps active rooms until withdrawal or expiry, including across restarts.

### Requirements

- The launcher uses Bash and [uv](https://docs.astral.sh/uv/). Python 3.11–3.14 is allowed by the lock. The checked environment used Python 3.13, Node 24, npm 11 and Linux. A first installation needs access to package registries or a populated cache.
- A source checkout needs Node and npm on its first launch. After a pull, restart with `./start`. The launcher checks the contents of the editor source, assets, build script, configuration and package lock. It rebuilds the served editor and the offline file together when inputs change. The private bundle already includes both and starts without npm. The checked-in WebAssembly binary lets you start without installing Rust.
- Recent Chromium with WebAssembly, Web Audio and WebCodecs was used for browser testing. Codec support varies. For file-only use, open the HTML as a page in the browser, outside an attachment preview. Invitations require a served app on localhost or HTTPS.
- On a platform without a Bash launcher, use the manual commands below in the checkout. The Android app requires its own [build tools](../android/README.md).

### Manual launch and development

```sh
uv sync --frozen
npm --prefix web ci --no-fund --no-audit
uv run --frozen python tools/build_web.py
uv run --frozen python -m api.launch
```

With the relay running, `npm --prefix web run dev` runs the local Vite UI with a proxy for `/api`. Use the packed client to check the service worker and offline behavior. `/api/health` executes a database query and returns `{"status":"ok","protocol":1}`. No room key is needed to check health.

## A private server for two devices

Only use a host you control with authorization to run the service and a certificate trusted by both devices. Keep the application at the origin root. Keep unrelated applications on another origin. The guest URL fragment is a capability. Do not copy it into tickets or logs.

- **Direct TLS.** Set `OA_ALLOWED_HOSTS` to the actual DNS name without a port, optionally keeping `127.0.0.1,localhost` for local checks. Select a private interface address and existing certificates outside the source tree. The following variables are placeholders supplied by the operator.

```sh
export OA_ALLOWED_HOSTS="$PRIVATE_HOST,127.0.0.1,localhost"
./start --host "$PRIVATE_IP" --port 8765 --cert "$TLS_CERT_FILE" --key "$TLS_KEY_FILE"
```

- **Reverse proxy.** Leave the relay on loopback. Set `OA_DOMAIN` for the proxy and include it in `OA_ALLOWED_HOSTS` for the app. [The Caddy example](Caddyfile.example) preserves the same origin and sets a 2 MB request limit above the 1 MiB part limit. Preserve authorization, HEAD, PATCH and Range. Never cache `/api/`, log headers, enable body capture or attach third-party scripts. See [Caddy’s reverse proxy guide](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
- **PostgreSQL.** Provision a private database with a dedicated role able to create and modify tables in its own schema. Supply `OA_DATABASE_URL` from a private environment or secret manager. The service accepts `postgresql://` and `postgresql+psycopg://` connection strings. Use authenticated, certificate-verified TLS for a remote database. A new database starts empty. Selecting PostgreSQL does not transfer existing SQLite rooms. Keep the same service key if you restart the relay for these rooms.

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `OA_DATA_DIR` | `var/` | Private state, SQLite file and generated `service.key`. Keep this directory outside web assets. |
| `OA_DATABASE_URL` | Local SQLite | Optional database override. Never include a real value in the repository. |
| `OA_SECRET` | Random file in private state | Optional stable secret with at least 32 bytes. Keep it private across restarts. The service checks that its generated file has no group or world permissions. |
| `OA_ALLOWED_HOSTS` | Loopback names and the test host | Comma-separated Host header allowlist. Narrow this for a real deployment. |
| `OA_MAX_ROOMS` | 250 | Limit on active rooms. |
| `OA_CREATES_PER_MINUTE` | 30 | Global admission limit over the preceding minute. Idempotent retries reuse a room. |
| `OA_MAX_STORED_BYTES` | 536870912 | Capacity reserved by approved uploads and deliveries, excluding database overhead. |
| `OA_CLEANUP_INTERVAL_SECONDS` | 45 | Delay between sweeps of inaccessible expired data. |
| `OA_WEB_DIR` | `web/dist/` | Optional alternative build directory. Never point it at the project root. |

The enforced approval ceiling is 32 MiB per excerpt. End a room to free its reservation or discard a partial delivery before trying again. A new service key changes the ability to reissue a creation response. Existing bearer tokens still match their stored digests. To invalidate access, delete the room or let it expire.

### Optional Compose recipe

[Compose](../compose.yaml) provisions a PostgreSQL 17 service and a read-only app container, with separate volumes for database and relay state. It publishes only `127.0.0.1:8765`. Generate a new URL-safe `OA_DB_PASSWORD` and store it privately before first use. Supply the same value again after restart. A changed environment value alone does not rotate a password inside an initialized database. Use `config --quiet` to avoid displaying the expanded secret.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
docker compose down
```

To test recovery on a local Docker Engine, leave loopback port 8765 free and run the [isolated Compose check](../tools/compose_check.py) from the project root. It creates a randomly named project and its own database password. It replaces both containers after a write and again after delivery, keeping the volumes each time. It checks the recovered offset, guest access, delivery ID and file bytes, then removes its own test containers, image and volumes.

```sh
uv run --frozen python -m tools.compose_check
```

The local check passed on rootless Docker with PostgreSQL 17.12. This exercise uses the published loopback HTTP port. The separate HTTPS exercise uses a temporary certificate. See [Compose dependency health](https://docs.docker.com/compose/how-tos/startup-order/) and [uv in Docker](https://docs.astral.sh/uv/guides/integration/docker/).

## Repeat the checks

Use a separate test environment. Keep real media, credentials and production databases away from these commands. The tests generate and remove their own temporary rooms. `CHROMIUM` can point to an existing browser executable. If there is no system Chromium on PATH, install the matching Playwright build locally using `uv run playwright install chromium`.

```sh
uv sync --frozen
npm --prefix web ci --no-fund --no-audit
uv run --frozen python tools/build_web.py
npm --prefix web test
uv run --frozen python tools/plan.py check
uv run --frozen ruff format --check api tests tools
uv run --frozen ruff check --config pyproject.toml api tests tools
uv run --frozen python -m pytest -q
uv run --frozen python tools/exercise.py
```

The default suite uses SQLite. For both stores, put `initdb`, `postgres` and `pg_ctl` on PATH and run the next commands as an ordinary Linux user. Each command creates a new PostgreSQL cluster on a private temporary UNIX socket, with TCP disabled. The HTTPS exercises require OpenSSL. They start the actual launcher in a fresh Python environment with a one-use certificate, verify that certificate in the client, then stop the service and discard the data.

```sh
uv run --frozen python tools/with_pg.py python -m pytest -q
uv run --frozen python tools/with_pg.py python tools/exercise.py
```

### Repeat the delivery test behind Caddy

With `caddy` on PATH, pass `--caddy` to exercise the [example proxy](Caddyfile.example). The test selects two temporary loopback ports and runs the relay over HTTP behind Caddy. It sets an explicit one-day test certificate, disables automatic HTTPS and the admin listener, and stores the proxy state in the temporary directory. The test client verifies this certificate. It never needs a public hostname or a change to the system trust store.

```sh
uv run --frozen python tools/exercise.py --caddy
uv run --frozen python tools/with_pg.py python tools/exercise.py --caddy
```

Check the output for 24 verified byte ranges, 24 distinct delivery IDs and 24 withdrawals in each run. A partial response crosses an upload boundary. The client checks its bytes, status, content range and cache policy.

### Other clients and the matching engine

To run the two optional interoperability cases, first build and test Android as described in [Android setup](../android/README.md). Use JDK 17 with `java` and `javac` on PATH and the same `GRADLE_USER_HOME` that built the debug classes. On Linux the following command launches a local JVM peer and a browser. The test verifies both transfer directions on each store. It needs no device.

```sh
uv run --frozen python tools/with_pg.py python -m pytest -q tests/browser/interop.py
```

For the engine, use Rust with the `wasm32-unknown-unknown` target. The following rebuild also checks the portable packet and the known offset in Node. Repack the web client after modifying WebAssembly.

```sh
rustup target add wasm32-unknown-unknown
(cd engine && cargo fmt --check && cargo test --locked)
(cd engine && cargo clippy --locked --all-targets -- -D warnings)
./tools/wasm.sh
uv run --frozen python tools/build_web.py
```

See [audio measurements](benchmark.md) for reproduction with separately obtained data, [Android](../android/README.md) for JVM and instrumentation checks, and [the walkthrough notes](interview.md) to regenerate the MP4.

## Common failures

| Symptom | Recovery |
| --- | --- |
| Invite controls are missing | Open the served build over loopback or trusted HTTPS. The offline file has no server. |
| Browser rejects the source or encoder | Try a five-second or longer H.264 MP4 with sound. WebM support depends on the device. |
| Two proposals or no answer | Pick a less repetitive sound. The app deliberately lets a person choose or decline. |
| Guest sees an old revision | Refresh the room and review the changed request. Old approvals cannot publish it. |
| Connection interrupted after approval | Keep the guest tab, reopen it if needed and press **Resume transfer**. If the recovery file was cleared, discard the incomplete transfer and approve a new preview. |
| Original recording needed | Reselect the exact requester file. The app confirms the sound packet for the saved time. |
| Server busy | Wait for capacity. A stale partial upload can be discarded. Check the health endpoint and available disk without printing credentials. |
| Database is unavailable after restart | Check the private data directory, file ownership, database endpoint and service secret. Avoid deleting volumes or changing keys as a first response. |
