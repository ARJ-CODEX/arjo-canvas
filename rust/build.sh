#!/bin/sh
# Build the ARJO Canvas Rust core (WebAssembly) by A.R.J.
# Requires: rustup with the wasm32-unknown-unknown target.
set -eu
cd "$(dirname "$0")"
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/arjo_canvas_rust_core.wasm ../rust-core.wasm
echo "Built ../rust-core.wasm"
