/* Round-2 hardening regressions (2026-12-22). Copyright (c) A.R.J.
   Evidence level E1: core logic runs for real; DOM wiring is asserted
   statically where no browser is available. Real-phone/desktop and
   real-browser checks remain NOT TESTED.
   Targets: draft-slot partial-write loss, multi-tab stale writes,
   import/merge/export races, unreadable-layer overwrite, extreme
   import aspect ratios, gallery/layer caps, Rust fallback integrity,
   and packaged-shell completeness (locale script, Android version). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("import fit: extreme aspect ratios still place at least one pixel", () => {
  const wide = Core.fitRect(8192, 1, 512, 512);
  assert.equal(wide.width, 512);
  assert.equal(wide.height, 1, "zero-height import would add a blank layer");
  const tall = Core.fitRect(1, 8192, 512, 512);
  assert.equal(tall.width, 1);
  assert.equal(tall.height, 512);
  const normal = Core.fitRect(1000, 500, 512, 512);
  assert.deepEqual([normal.width, normal.height, normal.x, normal.y], [512, 256, 0, 128],
    "neighbor: ordinary fit unchanged");
});

test("gallery cap keeps the newest artworks, not the first stored", () => {
  const list = Array.from({ length: 61 }, (_, i) => ({
    id: "p-" + i, name: "P" + i, width: 64, height: 64,
    createdAt: i, updatedAt: i, layers: [{ id: "l-" + i }]
  }));
  const kept = Core.sanitizeProjectList(list);
  assert.equal(kept.length, Core.MAX_PROJECTS);
  assert.equal(kept[0].id, "p-60", "newest artwork survives the cap");
  assert.ok(!kept.some((p) => p.id === "p-0"), "oldest is the one dropped");
  const small = Core.sanitizeProjectList(list.slice(0, 3));
  assert.deepEqual(small.map((p) => p.id), ["p-2", "p-1", "p-0"],
    "neighbor: under-cap ordering unchanged");
});

test("stored layers respect the canvas memory budget; presets keep 24", () => {
  const big = Core.sanitizeProject({
    id: "big", width: 4096, height: 4096,
    layers: Array.from({ length: 24 }, (_, i) => ({
      id: "l" + i, data: "data:image/png;base64,iVBORw0KGgo="
    }))
  });
  assert.equal(big.layers.length, Core.maxLayersForCanvas(4096, 4096));
  assert.ok(Core.snapshotPixelLoss(
    { layers: Array.from({ length: 24 }, (_, i) => ({
      id: "l" + i, data: "data:image/png;base64,iVBORw0KGgo=" })) }, big) > 0,
    "dropped layers are visible to save/draft refusal, not silent");
  const preset = Core.sanitizeProject({
    id: "poster", width: 1240, height: 1754,
    layers: Array.from({ length: 24 }, (_, i) => ({ id: "l" + i }))
  });
  assert.equal(preset.layers.length, 24, "neighbor: built-in presets keep full layers");
});

test("flood fill: invalid arguments change nothing; Rust failure falls back clean", () => {
  const w = 512, h = 512;
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels[i + 3] = 255;
  const fill = { r: 255, g: 0, b: 0, a: 255 };
  assert.equal(Core.floodFill(pixels, w, h, NaN, 0, fill, 0), 0);
  assert.equal(Core.floodFill(pixels, w, h, 0, 0, { r: NaN, g: 0, b: 0, a: 255 }, 0), 0);
  assert.equal(Core.floodFill(pixels, w, h, -1, 0, fill, 0), 0);
  assert.equal(pixels[0], 0, "invalid fills must not mutate the buffer");
  /* The rust-core.js wrapper validates the result before copying back
     and throws with the caller's buffer untouched; core then runs the
     JavaScript reference on the original pixels. */
  Core.setRustCore({ floodFill() { throw new Error("Rust core rejected the fill."); } });
  try {
    assert.equal(Core.floodFill(pixels, w, h, 0, 0, fill, 0), w * h);
    assert.deepEqual([...pixels.slice(0, 4)], [255, 0, 0, 255]);
  } finally { Core.setRustCore(null); }
  const wrapper = read("rust-core.js");
  assert.ok(wrapper.indexOf("changed > width * height") <
    wrapper.indexOf("pixels.set(new Uint8Array"),
    "wrapper validates the Rust result before copying pixels back");
});

test("export name can never become a path", async () => {
  assert.equal(Core.exportFileName("art", "png", "../../evil"), "art.png");
  assert.equal(Core.exportFileName("art", "png", 2), "art-2x.png",
    "neighbor: legitimate scale suffix unchanged");
  assert.equal(Core.exportFileName("art", "jpeg", 0.5), "art-0_5x.jpg");
  let wrote = false, clicked = false;
  const env = {
    Capacitor: { Plugins: {
      Filesystem: { writeFile: async () => { wrote = true; return { uri: "x" }; },
        deleteFile: async () => {} },
      Share: { share: async () => ({ activityType: "x" }) }
    } },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    document: { createElement: () => ({ click() { clicked = true; }, remove() {} }),
      body: { appendChild() {} } },
    setTimeout
  };
  for (const bad of ["../evil.png", "a/b.png", "a\\b.png", "..", ""]) {
    const result = await Core.saveExportBlob(new Blob(["x"]), bad, "image/png", env);
    assert.equal(result.status, "failed", JSON.stringify(bad));
  }
  assert.equal(wrote, false, "no cache write for a path-like name");
  assert.equal(clicked, false, "no download fallback for a path-like name");
});

test("draft slots: backup written before main, stale lists re-read", () => {
  const app = read("app.js");
  const persist = app.slice(app.indexOf("function persistDrafts()"));
  assert.ok(persist.indexOf("KEYS.draftBackup") < persist.indexOf("writeJSON(KEYS.draft,"),
    "shifting a draft into the backup slot is confirmed before the main slot is overwritten");
  assert.match(app, /refreshDraftsFromStorage\(current\.id\);/,
    "saving re-reads draft slots before clearing its own draft");
  assert.match(app, /That draft was already discarded in another tab\./);
  assert.match(app, /That recovery draft changed in another tab\./);
  assert.match(app, /already deleted in another tab/,
    "delete undo cannot resurrect an artwork another tab deleted");
  assert.match(app, /event\.key === KEYS\.settings/,
    "settings (saved palette) sync from other tabs instead of being clobbered");
});

test("loading guard: edits, save, export, and import cannot race a load", () => {
  const app = read("app.js");
  assert.match(app, /var loadingProject = false;/);
  assert.match(app, /if \(!current \|\| view !== "editor" \|\| loadingProject\) return;/,
    "strokes cannot start while layers are still loading");
  assert.match(app, /This artwork is still loading\. Wait a moment, then save again\./);
  assert.match(app, /if \(exportBusy \|\| loadingProject\) return;/);
  assert.match(app, /var targetProject = current;/,
    "import remembers its artwork");
  assert.match(app, /Import canceled because the artwork changed/,
    "a late import never lands on a different artwork");
  assert.match(app, /if \(current\.layers\.length >= layerLimit\(\)\) \{ toast\(layerLimitMessage\(\)\); return; \}\n      var dimensions/,
    "layer budget is re-checked when the import actually lands");
});

test("merge and visibility: no silent disappearance, undoable visibility", () => {
  const app = read("app.js");
  assert.match(app, /Merge a hidden layer\?/,
    "discarding hidden pixels on merge asks first");
  assert.match(app, /globalCompositeOperation = "destination-in"/,
    "survivor opacity is baked in so merged artwork is not dimmed twice");
  assert.match(app, /result\.survivor\.visible = result\.survivor\.visible \|\|/,
    "a visible layer merged into a hidden one stays visible");
  assert.match(app, /layer\.visible = !layer\.visible;[\s\S]{0,400}markChanged\(true\);/,
    "visibility toggle is a history step");
});

test("unreadable layers block save/draft instead of being overwritten blank", () => {
  const app = read("app.js");
  assert.match(app, /img\.naturalWidth !== project\.width/,
    "size-mismatched stored pixels are treated as unreadable, not cropped");
  assert.match(app, /Saving is paused: a layer could not be read/);
  assert.match(app, /no recovery draft was written/);
  assert.match(app, /unreadableLayers is deliberately not reset/,
    "undo cannot re-enable saving over the original copy");
  assert.match(app, /if \(!c \|\| c\.width !== current\.width \|\| c\.height !== current\.height\) return null;/,
    "export fails rather than omitting a visible layer");
});

test("packaged shells include every script index.html loads", () => {
  const html = read("index.html");
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.includes("locale-en.js"));
  const stage = read("mobile/scripts/stage-web.mjs");
  const desktop = JSON.parse(read("desktop/package.json"));
  const sw = read("sw.js");
  for (const script of scripts) {
    assert.ok(stage.includes('"' + script + '"'), "Android staging includes " + script);
    const fileSet = desktop.build.files.find((f) => f && typeof f === "object");
    assert.ok(fileSet && fileSet.from === ".." && fileSet.to === "." &&
      fileSet.filter.includes(script),
      "Windows package includes " + script + " at the asar root");
    assert.ok(sw.includes('"' + script + '"'), "offline shell caches " + script);
  }
});

test("Android workflow: density icons, synced version, unmasked release failure", () => {
  const wf = read(".github/workflows/android.yml");
  assert.match(wf, /apply-android-icons\.mjs/,
    "prepared per-density launcher icons are used, not one 512px copy everywhere");
  assert.match(wf, /apply-android-version\.mjs/);
  assert.doesNotMatch(wf, /assembleRelease \|\| true/,
    "a failed release build must fail the workflow, not ship debug silently");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arjo-canvas-version-"));
  try {
    const gradle = path.join(dir, "build.gradle");
    fs.writeFileSync(gradle,
      "android { defaultConfig { versionCode 1\n versionName \"1.0\" } }\n");
    execFileSync(process.execPath,
      [path.join(root, "mobile/scripts/apply-android-version.mjs"), gradle, "1.0.4"],
      { encoding: "utf8" });
    const patched = fs.readFileSync(gradle, "utf8");
    assert.match(patched, /versionCode 10004/);
    assert.match(patched, /versionName "1\.0\.4"/);
    assert.throws(() => execFileSync(process.execPath,
      [path.join(root, "mobile/scripts/apply-android-version.mjs"), gradle, "1.0"],
      { encoding: "utf8", stdio: "pipe" }), "neighbor: malformed version is refused");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
