# ARJO Canvas Rust Core

By A.R.J. Proprietary A.R.J License; see the repository LICENSE file.

A small Rust/WebAssembly accelerator for scanline flood fill on large
canvases (up to 4096 x 4096). Measured 2026-12-16 including the copy
into and out of WebAssembly memory: about 2x faster than the
JavaScript reference at 1920 x 1080 and 4000 x 3000.

The JavaScript implementation in `core.js` remains the reference and
the fallback: results are identical, and the app is complete without
WebAssembly support.

Build with `./build.sh` (requires the `wasm32-unknown-unknown`
target). The output is `../rust-core.wasm`, loaded by
`../rust-core.js`.
