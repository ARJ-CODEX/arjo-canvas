/* Round-3 Qwen regressions (2026-12-22). Copyright (c) A.R.J.
   Evidence level E1: core logic runs for real; packaging config and DOM
   wiring are asserted statically. No Windows installer was built and
   real Windows/phone remain NOT TESTED.
   Targets: H1 Windows asar white-screen (packaging file set), M1 image
   decode memory guard (header check before decode), M2 recovery-draft
   size cap. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

/* ---------- H1: Windows asar must contain the whole runtime ---------- */

function packagedFiles() {
  const desktop = JSON.parse(read("desktop/package.json"));
  const files = desktop.build.files;
  assert.equal(desktop.build.asar, true, "asar packaging stays on");
  /* Plain "../x" globs are matched inside the app dir (desktop/) and
     match nothing there: that is the white-screen bug. Forbid them. */
  for (const entry of files) {
    if (typeof entry === "string") {
      assert.ok(!entry.startsWith("../"),
        "no ../ glob patterns in build.files: " + entry);
      assert.ok(fs.existsSync(path.join(root, "desktop", entry)),
        "desktop-local packaged file exists: " + entry);
    }
  }
  const fileSets = files.filter((f) => f && typeof f === "object");
  assert.equal(fileSets.length, 1, "exactly one FileSet for shared assets");
  const [fileSet] = fileSets;
  assert.equal(fileSet.from, "..", "shared assets come from the repo root");
  assert.equal(fileSet.to, ".",
    "shared assets land at the asar root, beside main.js (appRoot)");
  const packaged = new Set(files.filter((f) => typeof f === "string"));
  for (const name of fileSet.filter) {
    assert.ok(!name.includes("/") && !name.includes("*"),
      "filter names are plain root files: " + name);
    assert.ok(fs.existsSync(path.join(root, name)),
      "packaged asset exists in repo: " + name);
    packaged.add(name);
  }
  return packaged;
}

test("H1: every runtime asset referenced by index.html is packaged", () => {
  const packaged = packagedFiles();
  const html = read("index.html");
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)]
    .map((m) => m[1])
    .filter((ref) => !/^(https?:|data:|blob:)/.test(ref));
  assert.ok(refs.length >= 8, "index.html references found: " + refs.join(","));
  for (const ref of refs) {
    assert.ok(packaged.has(ref), "index.html asset packaged: " + ref);
  }
});

test("H1: manifest icons, service-worker shell, and wasm are packaged", () => {
  const packaged = packagedFiles();
  const manifest = JSON.parse(read("manifest.webmanifest"));
  for (const icon of manifest.icons) {
    assert.ok(packaged.has(icon.src), "manifest icon packaged: " + icon.src);
  }
  const sw = read("sw.js");
  const shellBlock = sw.slice(sw.indexOf("var SHELL"), sw.indexOf("];", sw.indexOf("var OPTIONAL")));
  const shellAssets = [...shellBlock.matchAll(/"([^"]+)"/g)]
    .map((m) => m[1]).filter((a) => a !== "./" && a.includes("."));
  assert.ok(shellAssets.length >= 10, "sw shell assets found");
  for (const asset of shellAssets) {
    assert.ok(packaged.has(asset), "offline-shell asset packaged: " + asset);
  }
  /* Assets referenced from JS at runtime, not from markup. */
  assert.ok(packaged.has("rust-core.wasm"), "rust-core.wasm packaged");
  assert.match(read("rust-core.js"), /fetch\("rust-core\.wasm"\)/);
  assert.ok(packaged.has("sw.js"), "service worker packaged");
  assert.match(read("app.js"), /serviceWorker\.register\("sw\.js"\)/);
});

test("H1: main.js loadFile/preload/icon targets are packaged", () => {
  const packaged = packagedFiles();
  const main = read("desktop/main.js");
  assert.match(main, /loadFile\(path\.join\(appRoot\(\), "index\.html"\)\)/);
  assert.ok(packaged.has("index.html"), "loadFile target packaged");
  assert.match(main, /preload: path\.join\(__dirname, "preload\.js"\)/);
  assert.ok(packaged.has("preload.js"), "preload packaged");
  assert.ok(packaged.has("main.js"), "main packaged");
  assert.match(main, /icon: path\.join\(appRoot\(\), "icon-512\.png"\)/);
  assert.ok(packaged.has("icon-512.png"), "window icon packaged");
  /* appRoot must check the packaged location (beside main.js) first. */
  assert.match(main, /candidates = \[__dirname, path\.join\(__dirname, "\.\."\)\]/);
  /* CSP must still allow the wasm accelerator and same-origin scripts. */
  assert.match(read("index.html"), /script-src 'self' 'wasm-unsafe-eval'/);
  /* Android staging and Windows packaging cover the same asset set. */
  const stage = read("mobile/scripts/stage-web.mjs");
  for (const name of packaged) {
    if (["main.js", "preload.js", "package.json"].includes(name)) continue;
    assert.ok(stage.includes('"' + name + '"'),
      "Android staging also includes " + name);
  }
});

/* ---------- M1: header guard before decode ---------- */

function pngHeader(width, height) {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.set([0, 0, 0, 13], 8);
  b.set([0x49, 0x48, 0x44, 0x52], 12); /* IHDR */
  const view = new DataView(b.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return b;
}
function gifHeader(width, height) {
  const b = new Uint8Array(13);
  b.set([...("GIF89a")].map((c) => c.charCodeAt(0)), 0);
  b[6] = width & 0xff; b[7] = width >> 8;
  b[8] = height & 0xff; b[9] = height >> 8;
  return b;
}
function jpegHeader(width, height, orientation) {
  const parts = [[0xff, 0xd8]];
  if (orientation) {
    /* APP1 Exif, little-endian TIFF, one IFD entry: orientation. */
    const app1 = [0xff, 0xe1, 0, 34,
      ...[..."Exif"].map((c) => c.charCodeAt(0)), 0, 0,
      0x49, 0x49, 42, 0, 8, 0, 0, 0, /* TIFF header, IFD at +8 */
      1, 0, /* one entry */
      0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0,
      0, 0, 0, 0];
    parts.push(app1);
  }
  parts.push([0xff, 0xc0, 0, 17, 8,
    height >> 8, height & 0xff, width >> 8, width & 0xff,
    3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return new Uint8Array(parts.flat());
}
function webpHeader(kind, width, height) {
  const b = new Uint8Array(30);
  const put = (i, s) => b.set([...s].map((c) => c.charCodeAt(0)), i);
  put(0, "RIFF"); put(8, "WEBP"); put(12, kind);
  if (kind === "VP8X") {
    const w = width - 1, h = height - 1;
    b[24] = w & 0xff; b[25] = (w >> 8) & 0xff; b[26] = (w >> 16) & 0xff;
    b[27] = h & 0xff; b[28] = (h >> 8) & 0xff; b[29] = (h >> 16) & 0xff;
  } else if (kind === "VP8L") {
    b[20] = 0x2f;
    const bits = (width - 1) | ((height - 1) << 14);
    b[21] = bits & 0xff; b[22] = (bits >> 8) & 0xff;
    b[23] = (bits >> 16) & 0xff; b[24] = (bits >> 24) & 0xff;
  } else { /* "VP8 " lossy */
    b[23] = 0x9d; b[24] = 0x01; b[25] = 0x2a;
    b[26] = width & 0xff; b[27] = (width >> 8) & 0x3f;
    b[28] = height & 0xff; b[29] = (height >> 8) & 0x3f;
  }
  return b;
}

test("M1: header dimensions parse for PNG/GIF/JPEG/WebP without decode", () => {
  assert.deepEqual(Core.imageHeaderDimensions(pngHeader(4000, 3000)),
    { width: 4000, height: 3000, format: "png" });
  assert.deepEqual(Core.imageHeaderDimensions(gifHeader(640, 480)),
    { width: 640, height: 480, format: "gif" });
  assert.deepEqual(Core.imageHeaderDimensions(jpegHeader(4032, 3024)),
    { width: 4032, height: 3024, format: "jpeg" });
  assert.deepEqual(Core.imageHeaderDimensions(webpHeader("VP8X", 1920, 1080)),
    { width: 1920, height: 1080, format: "webp" });
  assert.deepEqual(Core.imageHeaderDimensions(webpHeader("VP8L", 800, 600)),
    { width: 800, height: 600, format: "webp" });
  assert.deepEqual(Core.imageHeaderDimensions(webpHeader("VP8 ", 1024, 768)),
    { width: 1024, height: 768, format: "webp" });
  /* A real shipped PNG parses to its true size. */
  const icon = fs.readFileSync(path.join(root, "icon-512.png"));
  assert.deepEqual(Core.imageHeaderDimensions(new Uint8Array(icon)),
    { width: 512, height: 512, format: "png" });
});

test("M1: hostile declared dimensions are rejected from the header alone", () => {
  for (const bytes of [pngHeader(30000, 30000), jpegHeader(20000, 20000),
    gifHeader(65535, 65535), webpHeader("VP8X", 100000, 100000),
    pngHeader(8192, 8192) /* side ok, 67 MP over the pixel cap */]) {
    const header = Core.imageHeaderDimensions(bytes);
    assert.ok(header, "header parsed");
    const check = Core.validateImportDimensions(header.width, header.height);
    assert.equal(check.ok, false,
      `rejected before decode: ${header.width}x${header.height}`);
    assert.match(check.reason, /too large in pixels/);
  }
  assert.equal(Core.validateImportDimensions(8192, 4096).ok, true,
    "boundary size still allowed");
  for (const junk of [null, undefined, new Uint8Array(0),
    new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    pngHeader(0, 100), jpegHeader(0, 0)]) {
    assert.equal(Core.imageHeaderDimensions(junk), null,
      "unreadable header returns null, never a guessed size");
  }
});

test("M1: EXIF orientation swaps JPEG dimensions for fitting", () => {
  assert.deepEqual(Core.imageHeaderDimensions(jpegHeader(4032, 3024, 6)),
    { width: 3024, height: 4032, format: "jpeg" });
  assert.deepEqual(Core.imageHeaderDimensions(jpegHeader(4032, 3024, 1)),
    { width: 4032, height: 3024, format: "jpeg" });
});

test("M1: import checks the header before decoding, downscales decode", () => {
  const app = read("app.js");
  const importFn = app.slice(app.indexOf("function importImage"),
    app.indexOf("function buildExportCanvas"));
  const headerAt = importFn.indexOf("imageHeaderDimensions");
  const decodeAt = importFn.indexOf("createImageBitmap(file");
  const imageAt = importFn.indexOf("decodeWithImage();");
  assert.ok(headerAt >= 0 && headerAt < decodeAt && headerAt < imageAt,
    "header guard runs before any decode is invoked");
  assert.match(importFn, /validateImportDimensions\(header\.width, header\.height\)/);
  assert.match(importFn, /resizeWidth: Math\.max\(1, fit\.width\)/,
    "bitmap decode is downscaled to the placed size");
  assert.match(importFn, /imageOrientation: "from-image"/);
  assert.match(importFn, /bitmap\.width - fit\.width/,
    "a bitmap that ignored resize/orientation falls back instead of distorting");
  assert.match(importFn, /That image could not be read\. Try a different file\./,
    "unreadable header is an honest reject");
});

/* ---------- M2: recovery-draft cap ---------- */

test("M2: draft size cap is bounded and honest at the boundary", () => {
  assert.equal(Core.MAX_DRAFT_BYTES, 4 * 1024 * 1024);
  assert.equal(Core.validateDraftSize(1).ok, true);
  assert.equal(Core.validateDraftSize(Core.MAX_DRAFT_BYTES).ok, true);
  const over = Core.validateDraftSize(Core.MAX_DRAFT_BYTES + 1);
  assert.equal(over.ok, false);
  assert.match(over.reason, /too large for a recovery draft/);
  assert.match(over.reason, /Save or export/);
  for (const bad of [0, -1, Number.NaN, "big", undefined]) {
    assert.equal(Core.validateDraftSize(bad).ok, false,
      "invalid draft size refused: " + String(bad));
  }
});

test("M2: over-cap draft touches no slot and warns, never false success", () => {
  const app = read("app.js");
  const writeDraft = app.slice(app.indexOf("function writeDraft"),
    app.indexOf("function scheduleDraft"));
  const capAt = writeDraft.indexOf("validateDraftSize(snapshot.length)");
  const persistAt = writeDraft.indexOf("persistDrafts()");
  const refreshAt = writeDraft.indexOf("refreshDraftsFromStorage(parsed.id)");
  assert.ok(capAt >= 0 && capAt < refreshAt && capAt < persistAt,
    "cap is checked before slots are re-read or written");
  assert.match(writeDraft, /if \(!draftSize\.ok\) \{ warnDraftOnce\(draftSize\.reason\); return false; \}/,
    "over-cap draft warns and reports not-protected");
  assert.match(writeDraft, /parsed\.thumb = null;/,
    "stale gallery thumbnail does not eat draft quota");
  /* Existing honest paths stay: quota failure still warns, success is
     only reported after persistDrafts confirms the write. */
  assert.match(writeDraft, /Recovery draft could not be stored: device storage is full\./);
  assert.ok(writeDraft.indexOf("draftWarned = false") > persistAt,
    "warning re-arms only after a confirmed draft write");
});
