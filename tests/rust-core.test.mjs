/* ARJO Canvas Rust core tests by A.R.J.
   Run: node --test tests/rust-core.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Core = require("../core.js");
const RustCore = require("../rust-core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function seededImage(width, height, seed) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  let state = seed >>> 0 || 1;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state >>> 24;
  };
  for (let i = 0; i < pixels.length; i += 4) {
    const v = rnd() < 200 ? 255 : rnd();
    pixels[i] = v; pixels[i + 1] = v; pixels[i + 2] = v; pixels[i + 3] = 255;
  }
  return pixels;
}

async function loadImpl() {
  const wasm = fs.readFileSync(path.join(root, "rust-core.wasm"));
  const impl = await RustCore.instantiateFromBytes(wasm);
  assert.ok(impl, "rust core instantiates");
  return impl;
}

test("rust flood fill is identical to the JavaScript reference", async () => {
  const impl = await loadImpl();
  const fill = { r: 217, g: 4, b: 41, a: 255 };
  for (const [width, height, tolerance] of
      [[64, 64, 0], [128, 96, 32], [256, 256, 40], [97, 61, 10], [512, 512, 40]]) {
    const base = seededImage(width, height, width * 31 + height);
    const jsPixels = new Uint8ClampedArray(base);
    const rustPixels = new Uint8ClampedArray(base);
    const jsChanged = Core.floodFillJs(jsPixels, width, height, 0, 0, fill, tolerance);
    const rustChanged = impl.floodFill(rustPixels, width, height, 0, 0, fill, tolerance);
    assert.equal(rustChanged, jsChanged, width + "x" + height);
    assert.deepEqual(rustPixels, jsPixels, width + "x" + height);
  }
  // Already-filled and out-of-bounds starts change nothing.
  const uniform = seededImage(32, 32, 5).fill(255);
  assert.equal(impl.floodFill(uniform, 32, 32, 0, 0,
    { r: 255, g: 255, b: 255, a: 255 }, 0), 0);
  assert.equal(impl.floodFill(uniform, 32, 32, -1, 0, fill, 0), 0);
});

test("core uses rust on large canvases and falls back on failure", async () => {
  const impl = await loadImpl();
  const fill = { r: 217, g: 4, b: 41, a: 255 };
  try {
    assert.equal(Core.setRustCore(impl), true);
    assert.equal(Core.rustCoreActive(), true);
    const base = seededImage(512, 512, 77);
    const viaCore = new Uint8ClampedArray(base);
    const viaJs = new Uint8ClampedArray(base);
    assert.equal(Core.floodFill(viaCore, 512, 512, 0, 0, fill, 40),
      Core.floodFillJs(viaJs, 512, 512, 0, 0, fill, 40));
    assert.deepEqual(viaCore, viaJs);

    assert.equal(Core.setRustCore({ floodFill() { throw new Error("boom"); } }), true);
    const fallback = new Uint8ClampedArray(base);
    assert.equal(Core.floodFill(fallback, 512, 512, 0, 0, fill, 40),
      Core.floodFillJs(new Uint8ClampedArray(base), 512, 512, 0, 0, fill, 40));
    assert.deepEqual(fallback, viaJs);

    assert.equal(Core.setRustCore(null), false);
    assert.equal(Core.rustCoreActive(), false);
  } finally {
    Core.setRustCore(null);
  }
});

test("rust core assets are wired into shell, cache, and packaging", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  assert.ok(read("index.html").includes('src="rust-core.js"'));
  assert.ok(read("index.html").includes("'wasm-unsafe-eval'"));
  assert.ok(read("sw.js").includes('"rust-core.wasm"'));
  const desktop = JSON.parse(read("desktop/package.json"));
  const fileSet = desktop.build.files.find((f) => f && typeof f === "object");
  assert.ok(fileSet && fileSet.filter.includes("rust-core.wasm"),
    "Windows asar includes rust-core.wasm at its root");
  assert.ok(read("mobile/scripts/stage-web.mjs").includes('"rust-core.wasm"'));
  assert.ok(fs.existsSync(path.join(root, "rust/src/lib.rs")));
  assert.ok(fs.statSync(path.join(root, "rust-core.wasm")).size < 64 * 1024);
});
