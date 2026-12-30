#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../engine"
cargo build --locked --target wasm32-unknown-unknown --release --lib
target=$(cargo metadata --no-deps --format-version 1 | python3 -c 'import json,sys; print(json.load(sys.stdin)["target_directory"])')
mkdir -p ../web/public
cp "$target/wasm32-unknown-unknown/release/other_angle.wasm" ../web/public/angle.wasm
node tests/wasm.mjs
