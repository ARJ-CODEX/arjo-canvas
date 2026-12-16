/* ARJO Canvas heavy-volume stress tests by A.R.J.
   Large canvases, maximum layers and projects, hostile stored/imported
   data, long-session operation volume, quota-adjacent sizes, and timing.
   Thresholds are generous ceilings that catch pathological regressions,
   not micro-benchmarks. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));

function timed(label, budgetMs, fn) {
  const started = performance.now();
  const result = fn();
  const elapsed = performance.now() - started;
  console.log(`stress ${label}: ${Math.round(elapsed)} ms (budget ${budgetMs} ms)`);
  assert.ok(elapsed < budgetMs, `${label} took ${Math.round(elapsed)} ms`);
  return result;
}

test("stress: maximum gallery of maximum-layer projects sanitizes fast", () => {
  const hostile = Array.from({ length: 500 }, (_, i) => ({
    format: "arjo-canvas-project",
    id: `project-${i}`,
    name: `<b>Art ${i}</b> ${"x".repeat(200)}`,
    width: 1240, height: 1754, paper: "crimson",
    layers: Array.from({ length: 80 }, (_, j) => ({
      id: `layer-${j}`, name: `L${j}`, visible: j % 2 === 0,
      opacity: j / 10, data: j === 0 ? "data:image/png;base64,iVBORw0KGgo=" : "evil"
    })),
    createdAt: i % 3 === 0 ? 1e20 : Date.now() - i,
    updatedAt: i % 5 === 0 ? -99 : Date.now() - i
  }));
  const list = timed("sanitize 500 hostile projects", 3000,
    () => Core.sanitizeProjectList(hostile));
  assert.equal(list.length, Core.MAX_PROJECTS);
  for (const project of list) {
    assert.equal(project.layers.length, Core.MAX_LAYERS);
    assert.ok(project.createdAt >= 0 && project.createdAt <= 4102444800000);
    assert.ok(!project.name.includes("<"));
  }
});

test("stress: flood fill on a large layer is iterative and bounded", () => {
  const width = 2048, height = 2048;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const changed = timed("flood fill 2048x2048", 8000, () =>
    Core.floodFill(pixels, width, height, 1024, 1024,
      { r: 217, g: 4, b: 41, a: 255 }, 0));
  assert.equal(changed, width * height);
});

test("stress: long drawing session geometry and brush volume", () => {
  timed("200k radial symmetry + brush samples", 5000, () => {
    let checksum = 0;
    for (let i = 0; i < 200000; i += 1) {
      const points = Core.symmetryPoints(i % 1240, i % 1754, 1240, 1754, "radial");
      const dynamics = Core.brushDynamics(
        ["pen", "marker", "airbrush", "eraser"][i % 4], 1 + (i % 200), 1, (i % 120) / 100);
      checksum += points.length + dynamics.size;
    }
    assert.ok(Number.isFinite(checksum) && checksum > 0);
  });
});

test("stress: history byte cap bounds a long large-canvas session", () => {
  const history = Core.createHistory(Core.HISTORY_LIMIT, 4 * 1024 * 1024);
  const snapshot = "x".repeat(1024 * 1024); /* ~1 MB serialized layer set */
  timed("60 pushes of 1 MB snapshots", 3000, () => {
    for (let i = 0; i < 60; i += 1) history.push(snapshot + i);
  });
  assert.ok(history.size() <= 5, `history kept ${history.size()} entries`);
  assert.ok(history.canUndo());
  assert.ok(history.undo().startsWith("x"));
});

test("stress: every preset exports at every scale it should", () => {
  for (const preset of Core.CANVAS_PRESETS) {
    for (const scale of [0.5, 1, 2]) {
      assert.ok(Core.exportSize(preset.width, preset.height, scale, false),
        `${preset.id} free ${scale}x`);
    }
    for (const scale of [3, 4]) {
      const size = Core.exportSize(preset.width, preset.height, scale, true);
      assert.ok(size, `${preset.id} Pro ${scale}x`);
      assert.ok(size.width * size.height <= Core.MAX_EXPORT_PIXELS);
    }
  }
  assert.equal(Core.exportSize(4096, 4096, 4, true), null);
  assert.equal(Core.exportSize(Number.NaN, 100, 1, true), null);
  assert.equal(Core.exportSize(-100, 100, 1, true), null);
  assert.equal(Core.exportSize(100, 100, Number.NaN, true), null);
});

test("stress: hostile import dimensions and files are refused", () => {
  assert.equal(Core.validateImportDimensions(30000, 30000).ok, false);
  assert.equal(Core.validateImportDimensions(8193, 10).ok, false);
  assert.equal(Core.validateImportDimensions(0, 100).ok, false);
  assert.equal(Core.validateImportDimensions(Number.NaN, 100).ok, false);
  assert.equal(Core.validateImportDimensions(8192, 4096).ok, true);
  assert.equal(Core.fitRect(0, 0, 100, 100), null);
  assert.equal(Core.fitRect(Number.NaN, 10, 100, 100), null);
  for (let i = 0; i < 1000; i += 1) {
    assert.equal(Core.validateImportFile({ type: "image/png", size: 25 * 1024 * 1024 + 1 + i }).ok, false);
  }
});

test("stress: layer budget preserves presets, caps oversized canvases", () => {
  for (const preset of Core.CANVAS_PRESETS) {
    assert.equal(Core.maxLayersForCanvas(preset.width, preset.height), Core.MAX_LAYERS, preset.id);
  }
  assert.equal(Core.maxLayersForCanvas(4096, 4096), 4);
  assert.ok(Core.maxLayersForCanvas(4096, 1024) < Core.MAX_LAYERS);
  assert.equal(Core.maxLayersForCanvas(Number.NaN, 10), 1);
});

test("stress: timestamps and pressure edge cases stay sane", () => {
  assert.ok(Core.sanitizeTimestamp(1e20) <= 4102444800000);
  assert.ok(Core.sanitizeTimestamp(-5) >= 0);
  assert.equal(Core.sanitizeTimestamp(null, 1234), 1234);
  assert.equal(Core.sanitizeTimestamp("2026-01-01", 1234), 1234);
  const firm = Core.brushDynamics("pen", 20, 1, 5);
  assert.deepEqual([firm.size, firm.opacity], [20, 1]);
  assert.ok(Core.brushDynamics("marker", 20, 1, 0.1).opacity <
    Core.brushDynamics("marker", 20, 1, 1).opacity);
  assert.ok(Core.brushDynamics("airbrush", 20, 1, 0.1).opacity <
    Core.brushDynamics("airbrush", 20, 1, 1).opacity);
});

test("stress: layer operations at the limit stay pure and fast", () => {
  let layers = [Core.createLayer("Base")];
  timed("build to layer limit + 1000 rejected adds", 3000, () => {
    while (layers.length < Core.MAX_LAYERS) layers = Core.addLayer(layers).layers;
    for (let i = 0; i < 1000; i += 1) {
      assert.equal(Core.addLayer(layers), null);
      assert.equal(Core.duplicateLayer(layers, layers[0].id), null);
    }
  });
  assert.equal(layers.length, Core.MAX_LAYERS);
});
