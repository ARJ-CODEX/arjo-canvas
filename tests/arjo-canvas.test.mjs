/* ARJO Canvas automated tests by A.R.J.
   Covers the pure core, hostile-data boundaries, and package rules:
   brand separation, language, license, manifest, CSP, offline shell. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

/* ---------- Colors and contrast ---------- */
test("hex colors validate and normalize", () => {
  assert.equal(Core.isValidHexColor("#D90429"), true);
  assert.equal(Core.isValidHexColor("red"), false);
  assert.equal(Core.isValidHexColor("#12345"), false);
  assert.equal(Core.isValidHexColor(null), false);
  assert.equal(Core.normalizeHexColor("#D90429"), "#d90429");
  assert.equal(Core.normalizeHexColor("javascript:alert(1)"), "#d90429");
  assert.deepEqual(Core.hexToRgb("#d4af37"), { r: 212, g: 175, b: 55 });
  assert.equal(Core.rgbToHex(217, 4, 41), "#d90429");
  assert.equal(Core.rgbToHex(999, -5, 0), "#ff0000");
});

test("brand text colors meet WCAG contrast on brand backgrounds", () => {
  assert.ok(Core.contrastRatio("#f5ead2", "#0b0b0f") > 12);
  assert.ok(Core.contrastRatio("#f5ead2", "#8f021c") > 7);
  assert.ok(Core.contrastRatio("#241a05", "#d4af37") > 7);
  assert.ok(Core.contrastRatio("#d8c3b8", "#17101a") > 7);
});

/* ---------- Sanitizing hostile data ---------- */
test("names strip markup and control characters", () => {
  assert.equal(Core.sanitizeName("<script>alert(1)</script>"), "script alert(1) /script");
  assert.equal(Core.sanitizeName("  My   Art  "), "My Art");
  assert.equal(Core.sanitizeName(""), "Untitled artwork");
  assert.equal(Core.sanitizeName(42), "Untitled artwork");
  assert.ok(Core.sanitizeName("x".repeat(500)).length <= 80);
});

test("canvas sizes enforce bounds and pixel ceiling", () => {
  assert.deepEqual(Core.validateCanvasSize(1024, 1024), { width: 1024, height: 1024 });
  assert.equal(Core.validateCanvasSize(10, 1024), null);
  assert.equal(Core.validateCanvasSize(99999, 10), null);
  assert.deepEqual(Core.validateCanvasSize(4096, 4096), { width: 4096, height: 4096 });
  assert.equal(Core.validateCanvasSize("wide", null), null);
  assert.equal(Core.presetById("poster").height, 1754);
  assert.equal(Core.presetById("nope").id, "square");
});

test("sanitizeProject rejects hostile structures", () => {
  assert.equal(Core.sanitizeProject(null), null);
  assert.equal(Core.sanitizeProject("x"), null);
  assert.equal(Core.sanitizeProject({ format: "other", width: 100, height: 100, layers: [{}] }), null);
  assert.equal(Core.sanitizeProject({ width: 100, height: 100, layers: [] }), null);
  assert.equal(Core.sanitizeProject({ width: 5, height: 5, layers: [{}] }), null);
  const evil = Core.sanitizeProject({
    format: "arjo-canvas-project",
    id: "../../etc/passwd",
    name: "<img src=x onerror=alert(1)>",
    width: 512, height: 512, paper: "url(evil)",
    layers: [
      { id: "layer-1", name: "<b>Base</b>", visible: "yes", opacity: 99,
        data: "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==" },
      { id: "layer-1", name: "Dupe id", opacity: -3, data: "data:image/png;base64,iVBORw0KGgo=" },
      "not-a-layer",
      null
    ],
    activeLayerId: "missing",
    thumb: "https://evil.example/x.png",
    createdAt: "yesterday"
  });
  assert.ok(evil);
  assert.ok(!evil.name.includes("<"));
  assert.equal(evil.paper, "black");
  assert.equal(evil.layers.length, 2);
  assert.equal(evil.layers[0].data, null);
  assert.equal(evil.layers[0].opacity, 1);
  assert.equal(evil.layers[1].opacity, 0.05);
  assert.notEqual(evil.layers[0].id, evil.layers[1].id);
  assert.equal(evil.activeLayerId, evil.layers[0].id);
  assert.equal(evil.thumb, null);
  assert.ok(Core.isValidId(evil.id));
});

test("sanitizeProject caps layers and list size, sorts by recency", () => {
  const manyLayers = {
    width: 256, height: 256,
    layers: Array.from({ length: 60 }, (_, i) => ({ id: `layer-${i}`, name: `L${i}` }))
  };
  assert.equal(Core.sanitizeProject(manyLayers).layers.length, Core.MAX_LAYERS);
  const list = Core.sanitizeProjectList([
    { id: "project-a", width: 256, height: 256, layers: [{}], updatedAt: 100 },
    { id: "project-b", width: 256, height: 256, layers: [{}], updatedAt: 300 },
    { id: "project-a", width: 256, height: 256, layers: [{}], updatedAt: 200 },
    "junk", null, 42
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "project-b");
  assert.deepEqual(Core.sanitizeProjectList("nope"), []);
  assert.deepEqual(Core.sanitizeProjectList(null), []);
});

test("createProject produces a valid, sanitized project", () => {
  const project = Core.createProject({ name: "Sunset", width: 960, height: 1280, paper: "crimson" });
  assert.equal(project.layers.length, 1);
  assert.equal(project.paper, "crimson");
  assert.deepEqual(Core.sanitizeProject(JSON.parse(JSON.stringify(project))).name, "Sunset");
  const fallback = Core.createProject({ width: -1, height: "x", paper: "evil" });
  assert.equal(fallback.width, 1024);
  assert.equal(fallback.paper, "black");
});

/* ---------- Layer operations ---------- */
test("layer add/remove/move/duplicate/merge are pure and bounded", () => {
  const base = [Core.createLayer("Base"), Core.createLayer("Top")];
  const added = Core.addLayer(base, "Extra");
  assert.equal(added.layers.length, 3);
  assert.equal(base.length, 2);
  assert.equal(Core.addLayer(Array.from({ length: Core.MAX_LAYERS }, () => Core.createLayer("x"))), null);

  assert.equal(Core.removeLayer([base[0]], base[0].id), null);
  assert.equal(Core.removeLayer(base, "missing"), null);
  assert.equal(Core.removeLayer(base, base[1].id).length, 1);

  const moved = Core.moveLayer(base, base[0].id, 1);
  assert.equal(moved[1].id, base[0].id);
  assert.equal(Core.moveLayer(base, base[1].id, 1), null);
  assert.equal(Core.moveLayer(base, base[0].id, -1), null);
  assert.equal(Core.moveLayer(base, "missing", 1), null);

  const duplicated = Core.duplicateLayer(base, base[0].id);
  assert.equal(duplicated.layers.length, 3);
  assert.equal(duplicated.layers[1].id, duplicated.layer.id);
  assert.notEqual(duplicated.layer.id, base[0].id);
  assert.ok(duplicated.layer.name.includes("copy"));

  const merged = Core.mergeLayerDown(base, base[1].id);
  assert.equal(merged.layers.length, 1);
  assert.equal(merged.survivor.id, base[0].id);
  assert.equal(Core.mergeLayerDown(base, base[0].id), null);
});

/* ---------- Symmetry and geometry ---------- */
test("symmetry maps points for every mode", () => {
  assert.deepEqual(Core.symmetryPoints(10, 20, 100, 80, "none"), [{ x: 10, y: 20 }]);
  assert.deepEqual(Core.symmetryPoints(10, 20, 100, 80, "vertical"),
    [{ x: 10, y: 20 }, { x: 90, y: 20 }]);
  assert.deepEqual(Core.symmetryPoints(10, 20, 100, 80, "horizontal"),
    [{ x: 10, y: 20 }, { x: 10, y: 60 }]);
  assert.equal(Core.symmetryPoints(10, 20, 100, 80, "quad").length, 4);
  const radial = Core.symmetryPoints(75, 40, 100, 80, "radial");
  assert.equal(radial.length, 8);
  for (const point of radial) {
    assert.ok(Math.abs(Math.hypot(point.x - 50, point.y - 40) - 25) < 0.001);
  }
  assert.equal(Core.isValidSymmetry("quad", false), true);
  assert.equal(Core.isValidSymmetry("radial", false), false);
  assert.equal(Core.isValidSymmetry("radial", true), true);
  assert.equal(Core.isValidSymmetry("diagonal", true), false);
});

test("shape geometry normalizes drag direction", () => {
  assert.deepEqual(Core.normalizeRect(90, 80, 10, 20), { x: 10, y: 20, width: 80, height: 60 });
  const triangle = Core.trianglePoints(0, 0, 100, 50);
  assert.deepEqual(triangle[0], { x: 50, y: 0 });
  const fit = Core.fitRect(200, 100, 100, 100);
  assert.deepEqual([fit.width, fit.height, fit.x, fit.y], [100, 50, 0, 25]);
});

/* ---------- Flood fill ---------- */
test("flood fill respects boundaries, tolerance, and bounds", () => {
  const width = 6, height = 4;
  const pixels = new Uint8ClampedArray(width * height * 4);
  // Vertical wall at x=3.
  for (let y = 0; y < height; y += 1) {
    const i = (y * width + 3) * 4;
    pixels[i] = 255; pixels[i + 3] = 255;
  }
  const changed = Core.floodFill(pixels, width, height, 0, 0, { r: 217, g: 4, b: 41, a: 255 }, 10);
  assert.equal(changed, 3 * height);
  assert.equal(pixels[0], 217);
  const right = (0 * width + 5) * 4;
  assert.equal(pixels[right], 0);
  assert.equal(Core.floodFill(pixels, width, height, -1, 0, { r: 1, g: 1, b: 1, a: 1 }), 0);
  assert.equal(Core.floodFill(pixels, width, height, 0, 0, { r: 217, g: 4, b: 41, a: 255 }), 0);
  assert.equal(Core.floodFill(null, width, height, 0, 0, { r: 1, g: 1, b: 1, a: 1 }), 0);
});

test("flood fill handles a large empty layer without recursion", () => {
  const width = 512, height = 512;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const changed = Core.floodFill(pixels, width, height, 256, 256, { r: 212, g: 175, b: 55, a: 255 }, 0);
  assert.equal(changed, width * height);
});

/* ---------- History ---------- */
test("history undo/redo, branching, and cap", () => {
  const history = Core.createHistory(3);
  assert.equal(history.undo(), null);
  history.push("a"); history.push("b"); history.push("c"); history.push("d");
  assert.equal(history.size(), 3);
  assert.equal(history.undo(), "c");
  assert.equal(history.undo(), "b");
  assert.equal(history.canUndo(), false);
  assert.equal(history.redo(), "c");
  history.push("e");
  assert.equal(history.canRedo(), false);
  assert.equal(history.undo(), "c");
  history.clear();
  assert.equal(history.size(), 0);
});

/* ---------- Export and import ---------- */
test("export sizes respect free and Pro scales", () => {
  assert.deepEqual(Core.exportSize(1024, 1024, 2, false), { width: 2048, height: 2048, scale: 2 });
  assert.deepEqual(Core.exportSize(1024, 512, 0.5, false), { width: 512, height: 256, scale: 0.5 });
  assert.equal(Core.exportSize(1024, 1024, 3, false), null);
  assert.deepEqual(Core.exportSize(1024, 1024, 3, true), { width: 3072, height: 3072, scale: 3 });
  assert.equal(Core.exportSize(4096, 4096, 4, true), null);
  assert.equal(Core.exportSize(1024, 1024, 7, true), null);
  assert.equal(Core.exportFileName("My Sunset!", "png", 2), "my-sunset-2x.png");
  assert.equal(Core.exportFileName("My Sunset!", "jpeg", 1), "my-sunset.jpg");
  assert.equal(Core.exportFileName("<script>", "png", 0.5), "script-0_5x.png");
  assert.equal(Core.exportFileName("", "png", 1), "arjo-canvas.png");
});

test("import validation rejects wrong types and oversize files", () => {
  assert.equal(Core.validateImportFile({ type: "image/png", size: 1000 }).ok, true);
  assert.equal(Core.validateImportFile({ type: "text/html", size: 1000 }).ok, false);
  assert.equal(Core.validateImportFile({ type: "image/svg+xml", size: 1000 }).ok, false);
  assert.equal(Core.validateImportFile({ type: "image/png", size: 0 }).ok, false);
  assert.equal(Core.validateImportFile({ type: "image/png", size: 26 * 1024 * 1024 }).ok, false);
  assert.equal(Core.validateImportFile(null).ok, false);
});

/* ---------- Brush dynamics ---------- */
test("brush dynamics respond to tool and pressure safely", () => {
  const pen = Core.brushDynamics("pen", 20, 1, 0);
  assert.deepEqual([pen.size, pen.opacity], [20, 1]);
  const light = Core.brushDynamics("pen", 20, 1, 0.2);
  const firm = Core.brushDynamics("pen", 20, 1, 1);
  assert.ok(light.size < firm.size);
  assert.ok(Core.brushDynamics("marker", 20, 1, 0).opacity <= 0.55);
  assert.ok(Core.brushDynamics("airbrush", 20, 1, 0).size > 20);
  assert.ok(Core.brushDynamics("pen", 9999, 5, Number.NaN).size <= 200);
  assert.deepEqual(Core.smoothPoint(null, { x: 5, y: 6 }), { x: 5, y: 6 });
  assert.deepEqual(Core.smoothPoint({ x: 0, y: 0 }, { x: 10, y: 10 }, 0.5), { x: 5, y: 5 });
});

/* ---------- Licensing ---------- */
function issueKey(body12) {
  // Mirrors the issuer-side checksum documented in core.js, so the test can
  // mint a structurally valid key without any secret in the repository.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const body = "ARJO" + body12;
  let hash = 0x811c9dc5;
  for (const ch of body) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let check = "";
  for (let j = 0; j < 4; j += 1) check += alphabet[(hash >> (j * 5)) % alphabet.length];
  return body + check;
}

test("license keys verify format and checksum only", () => {
  const key = issueKey("K7M2QX9P4T8R");
  assert.equal(key.length, 20);
  assert.equal(Core.validateLicenseKey(key).ok, true);
  assert.equal(Core.validateLicenseKey(Core.formatLicenseKey(key).toLowerCase()).ok, true);
  assert.equal(Core.formatLicenseKey(key).split("-").length, 5);
  assert.equal(Core.validateLicenseKey("ARJO-XXXX-XXXX-XXXX-XXXX").ok, false);
  assert.equal(Core.validateLicenseKey("").ok, false);
  assert.equal(Core.validateLicenseKey(null).ok, false);
  assert.equal(Core.validateLicenseKey(key.slice(0, 19) + "A").ok, false);
  const entitlement = Core.sanitizeEntitlement({ pro: true, key, activatedAt: 123 });
  assert.equal(entitlement.pro, true);
  assert.equal(Core.sanitizeEntitlement({ pro: true, key: "fake" }).pro, false);
  assert.equal(Core.sanitizeEntitlement("pro").pro, false);
  assert.equal(Core.hasEntitlement(entitlement, "radial-symmetry"), true);
  assert.equal(Core.hasEntitlement({ pro: false }, "radial-symmetry"), false);
  assert.equal(Core.hasEntitlement({ pro: false }, "pen"), true);
});

test("settings sanitize hostile values", () => {
  const settings = Core.sanitizeSettings({
    tool: "eval", color: "red; background:url(evil)", brushSize: 99999,
    brushOpacity: -2, symmetry: "spiral", shapeFill: "yes",
    recentColors: ["#D90429", "evil", "#d4af37"], reducedMotion: 1
  });
  assert.equal(settings.tool, "pen");
  assert.equal(settings.color, "#d90429");
  assert.equal(settings.brushSize, 200);
  assert.equal(settings.brushOpacity, 0.05);
  assert.equal(settings.symmetry, "none");
  assert.equal(settings.shapeFill, false);
  assert.deepEqual(settings.recentColors, ["#d90429", "#d4af37"]);
  assert.equal(settings.reducedMotion, false);
});

/* ---------- Package rules ---------- */
const textFiles = [
  "index.html", "style.css", "core.js", "guide.js", "app.js", "sw.js",
  "manifest.webmanifest", "icon.svg", "README.md", "GUIDE.md", "CHANGELOG.md",
  "LICENSE", "package.json", "docs/RESEARCH.md", "docs/LESSONS_LEARNED.md",
  "mobile/package.json", "mobile/capacitor.config.json",
  "mobile/scripts/stage-web.mjs", "mobile/scripts/apply-android-icons.mjs",
  "desktop/package.json", "desktop/main.js", "desktop/preload.js"
];

test("exactly one brand: ARJO present, the other brand absent", () => {
  for (const file of textFiles) {
    const content = read(file);
    assert.ok(!new RegExp("for" + "ge", "i").test(content), `${file} must not mention the other brand`);
  }
  assert.ok(read("index.html").includes("ARJO"));
});

test("no competitor, company, or creator names in visible content", () => {
  // Names are assembled from fragments so this test file itself stays clean.
  const banned = ["photo" + "shop", "pro" + "create", "kri" + "ta",
    "clip" + " studio", "ib" + "is", "sketch" + "book", "ado" + "be",
    "auto" + "desk", "medi" + "bang", "re" + "belle", "co" + "rel",
    "savage" + " interactive", "apple" + " pencil"];
  for (const file of textFiles) {
    const content = read(file).toLowerCase();
    for (const name of banned) {
      assert.ok(!content.includes(name), `${file} must not name ${name}`);
    }
  }
});

test("only A.R.J credit and the official channel URL appear", () => {
  const html = read("index.html");
  const urls = html.match(/https?:\/\/[^\s"']+/g) || [];
  for (const url of urls) assert.ok(url.startsWith("https://github.com/ARJ-CODEX") || url.startsWith("https://arj-apps.pages.dev") || url.startsWith("https://arj-donate.pages.dev"), url);
  assert.ok(read("LICENSE").includes("A.R.J Proprietary License"));
  assert.ok(read("LICENSE").includes("All rights reserved"));
  assert.ok(!/MIT License/.test(read("LICENSE")));
  for (const file of ["core.js", "app.js", "style.css", "sw.js"]) {
    assert.ok(read(file).includes("A.R.J"), `${file} credits A.R.J`);
  }
});

test("no external resources, fonts, or trackers", () => {
  for (const file of ["index.html", "style.css", "app.js", "core.js", "guide.js", "sw.js"]) {
    const content = read(file);
    assert.ok(!/@import|fonts\.googleapis|cdn\.|googleapis|analytics|gtag/i.test(content), file);
    const external = (content.match(/https?:\/\/[^\s"')]+/g) || [])
      .filter((url) => url.includes("://") && !url.startsWith("https://github.com/ARJ-CODEX") && !url.startsWith("https://arj-apps.pages.dev") && !url.startsWith("https://arj-donate.pages.dev"));
    assert.deepEqual(external, [], `${file} external URLs`);
  }
  assert.ok(read("style.css").includes("system-ui"));
});

test("content security policy is strict and scripts are external", () => {
  const html = read("index.html");
  assert.ok(html.includes("Content-Security-Policy"));
  assert.ok(html.includes("default-src 'self'"));
  assert.ok(html.includes("object-src 'none'"));
  assert.ok(!/<script(?![^>]+src=)/.test(html), "no inline scripts");
  assert.ok(!/\son\w+=/.test(html), "no inline event handlers");
  assert.ok(!read("app.js").includes("innerHTML"), "app renders text only");
  assert.ok(!read("app.js").includes("eval("));
});

test("manifest is accurate and every declared icon exists", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "ARJO Canvas");
  assert.equal(manifest.lang, "en");
  assert.equal(manifest.theme_color, "#8f021c");
  for (const icon of manifest.icons) {
    assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
  }
  const sizes = manifest.icons.map((icon) => icon.sizes);
  for (const required of ["48x48", "72x72", "96x96", "144x144", "192x192", "512x512", "any"]) {
    assert.ok(sizes.includes(required), required);
  }
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
  for (const file of ["favicon.ico", "desktop/icon.ico", "apple-touch-icon.png",
    "mobile/resources/icon.png", "mobile/resources/icon-foreground.png",
    "mobile/resources/icon-background.png"]) {
    assert.ok(fs.existsSync(path.join(root, file)), file);
  }
});

test("offline shell tolerates missing binary icons", () => {
  const sw = read("sw.js");
  assert.ok(sw.includes("OPTIONAL"));
  assert.ok(sw.includes(".catch("));
  assert.ok(sw.includes("cache.addAll(SHELL)"));
  for (const asset of ["index.html", "style.css", "core.js", "guide.js", "app.js", "icon.svg"]) {
    assert.ok(sw.includes(asset), asset);
  }
});

test("shells are configured for Android and Windows", () => {
  const capacitor = JSON.parse(read("mobile/capacitor.config.json"));
  assert.equal(capacitor.appId, "com.arj.arjocanvas");
  assert.equal(capacitor.appName, "ARJO Canvas");
  assert.equal(capacitor.server.cleartext, false);
  const mobile = JSON.parse(read("mobile/package.json"));
  assert.ok(mobile.dependencies["@capacitor/android"]);
  assert.ok(mobile.dependencies["@capacitor/app"]);
  const desktop = JSON.parse(read("desktop/package.json"));
  assert.equal(desktop.build.appId, "com.arj.arjocanvas");
  assert.equal(desktop.build.win.icon, "icon.ico");
  const main = read("desktop/main.js");
  assert.ok(main.includes("contextIsolation: true"));
  assert.ok(main.includes("nodeIntegration: false"));
  assert.ok(main.includes("sandbox: true"));
  assert.ok(main.includes("requestSingleInstanceLock"));
});

test("accessibility and motion rules are present in the stylesheet", () => {
  const css = read("style.css");
  assert.ok(css.includes("prefers-reduced-motion"));
  assert.ok(css.includes("body.reduced-motion"));
  assert.ok(css.includes("min-height: 44px"));
  assert.ok(css.includes(":focus-visible"));
  assert.ok(!/#ffffff|#fff\b|(?<!-)white(?!-space)/i.test(css.replace(/No pure white anywhere/, "")),
    "no white in the interface palette");
  const html = read("index.html");
  assert.ok(html.includes('lang="en"'));
  assert.ok(html.includes("aria-label"));
  assert.ok(html.includes("skip-link"));
});

test("guide exists in the repository and inside the app", () => {
  const guide = read("GUIDE.md");
  for (const topic of ["Getting started", "Layers", "Exporting", "Troubleshooting",
    "Data safety", "Android", "Windows", "Accessibility"]) {
    assert.ok(guide.includes(topic), topic);
  }
  const inApp = read("guide.js");
  for (const topic of ["Getting started", "Layers", "Troubleshooting", "Accessibility"]) {
    assert.ok(inApp.includes(topic), topic);
  }
  assert.ok(read("README.md").includes("github.com/ARJ-CODEX"));
  assert.ok(read("CHANGELOG.md").includes("1.0.0"));
});

test("no fake payment, wallet, or card collection anywhere", () => {
  for (const file of textFiles) {
    const content = read(file).toLowerCase();
    assert.ok(!/0x[a-f0-9]{40}/.test(content), `${file} wallet address`);
    assert.ok(!content.includes("card number"), file);
    assert.ok(!content.replaceAll("no pro checkout is configured", "").replaceAll("no pro checkout, sponsor link, crypto gateway, or wallet address is configured", "").includes("checkout"), file);
  }
  assert.ok(read("index.html").includes("never asks for card or"));
});

/* ---------- Verification fixes: storage, restore, calculations ---------- */
test("export, fit, timestamp, and pressure edge cases are safe", () => {
  assert.equal(Core.exportSize(Number.NaN, 100, 1, true), null);
  assert.equal(Core.exportSize(-100, 100, 1, true), null);
  assert.deepEqual(Core.exportSize(1240, 1754, 4, true),
    { width: 4960, height: 7016, scale: 4 }, "poster preset exports at Pro 4x");
  assert.equal(Core.fitRect(0, 0, 100, 100), null);
  assert.equal(Core.validateImportDimensions(30000, 30000).ok, false);
  assert.equal(Core.validateImportDimensions(4000, 3000).ok, true);
  const project = Core.sanitizeProject({ width: 100, height: 100, layers: [{}],
    createdAt: 1e20, updatedAt: null });
  assert.ok(project.createdAt <= 4102444800000 && project.updatedAt >= 0);
  assert.equal(Core.brushDynamics("pen", 20, 1, 5).size, 20);
  assert.equal(Core.maxLayersForCanvas(1240, 1754), Core.MAX_LAYERS);
  assert.ok(Core.maxLayersForCanvas(4096, 4096) < Core.MAX_LAYERS);
});

test("history drops oldest steps under the byte cap", () => {
  const history = Core.createHistory(30, 3000);
  for (let i = 0; i < 10; i += 1) history.push("x".repeat(1000) + i);
  assert.ok(history.size() <= 4);
  assert.ok(history.canUndo());
});

test("draft safety, delete undo, and quota warnings are wired", () => {
  const app = read("app.js");
  for (const marker of ["draftBackup", "Undo delete", "Recovery draft could not be stored",
    "backup before restore", "gallery is full", "validateImportDimensions",
    "maxLayersForCanvas"]) {
    assert.ok(app.includes(marker), marker);
  }
  const html = read("index.html");
  assert.ok(html.includes("draft-details") && html.includes("draft-thumb"));
  const sw = read("sw.js");
  assert.ok(sw.includes("arjo-canvas-shell-v10"));
  assert.ok(sw.includes("Stale-while-revalidate"));
  const css = read("style.css");
  assert.ok(css.includes("font-size: 0.85rem"), "readable tool labels");
  assert.ok(!/font-size: 0\.[0-7]/.test(css), "no tiny fonts");
  for (const marker of ["preserveCorrupt", "refreshProjectsFromStorage", '"storage"', "No room for a backup copy", "Discarding failed"]) assert.ok(app.includes(marker), marker);
  assert.ok(!css.includes("font-size: 0.66rem"));
});
