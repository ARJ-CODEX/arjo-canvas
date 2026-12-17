/* ARJO Canvas browser check by A.R.J.
   Serves the app package locally and drives it in real headless Chromium
   over CDP at desktop (1440x1000) and phone (390x844) sizes: create, draw
   with several tools, layers, symmetry, undo/redo, save, gallery, import,
   export download, guide, Pro, Escape/back, reduced motion, overflow,
   touch targets, and clean screenshots.
   Usage: node tests/browser-check.mjs [chromium-path] */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chromiumCandidates = [
  process.argv[2],
  process.env.CHROMIUM,
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell`,
  "/opt/meta-chromium/chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome"
].filter(Boolean);
const chromium = chromiumCandidates.find((candidate) => fs.existsSync(candidate)) || chromiumCandidates[0];
const MIME = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".md": "text/markdown", ".wasm": "application/wasm"
};
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = path.join(root, urlPath === "/" ? "index.html" : urlPath);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("not found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const debugPort = 20000 + Math.floor(Math.random() * 20000);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "arjo-canvas-chrome-"));
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), "arjo-canvas-downloads-"));
const browser = spawn(chromium, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
  "about:blank"
], { stdio: "ignore" });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function check(condition, label) {
  console.log(`${condition ? "PASS" : "FAIL"} ${label}`);
  if (!condition) failures += 1;
}

async function waitForDebugger() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not ready yet */ }
    await sleep(250);
  }
  throw new Error("Chromium debugging endpoint did not start.");
}

const ws = new WebSocket(await waitForDebugger());
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let messageId = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  }
  if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
    consoleErrors.push(message.params.args.map((a) => a.value || a.description || "").join(" "));
  }
  if (message.method === "Runtime.exceptionThrown") {
    consoleErrors.push(message.params.exceptionDetails.text || "exception");
  }
};
function send(method, params = {}) {
  messageId += 1;
  const id = messageId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression, awaitPromise: true, returnByValue: true
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || "evaluate failed");
  }
  return result.result.value;
}
async function screenshot(name) {
  await evaluate(`(() => {
    document.getElementById('toast').hidden = true;
    const hint = document.getElementById('stage-hint');
    if (hint) hint.classList.add('faded');
    return true;
  })()`);
  await sleep(450);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  const file = path.join(root, "docs", name);
  fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
  console.log(`screenshot docs/${name}`);
}
async function setViewport(width, height, mobile) {
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: Boolean(mobile)
  });
  await sleep(350);
}
const state = () => evaluate("window.ARJOCanvasApp.getState()");
async function waitForApp() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if (await evaluate("Boolean(window.ARJOCanvasApp)")) return;
    } catch { /* navigation in progress */ }
    await sleep(250);
  }
  throw new Error("App did not start after reload.");
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  try {
    await send("Browser.setDownloadBehavior", {
      behavior: "allow", downloadPath: downloads, eventsEnabled: true
    });
  } catch {
    await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  }
  await setViewport(1440, 1000, false);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/index.html` });
  await waitForApp();
  await sleep(400);

  check(await evaluate("document.title.includes('ARJO Canvas')"), "page title");
  check((await state()).view === "gallery", "starts in gallery");
  check(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),
    "no horizontal overflow on desktop gallery");

  /* Create a project through the real form. */
  await evaluate("document.getElementById('btn-new-artwork').click()");
  await evaluate(`(() => {
    document.getElementById('new-name').value = 'Crimson Study';
    document.getElementById('new-size').value = 'square';
    document.getElementById('new-paper').value = 'black';
    document.getElementById('new-project-form').requestSubmit();
    return true;
  })()`);
  await sleep(700);
  let current = await state();
  check(current.view === "editor" && current.current.name === "Crimson Study", "project created and opened");
  check(current.current.width === 1024 && current.current.layers === 1, "canvas size and first layer");

  /* Drawing helper: real pointer events on the stage. */
  await evaluate(`window.__draw = (points, pressure = 0.7) => {
    const stage = document.getElementById('stage');
    const rect = document.getElementById('canvas').getBoundingClientRect();
    const toClient = ([fx, fy]) => ({
      clientX: rect.left + fx * rect.width,
      clientY: rect.top + fy * rect.height
    });
    const fire = (type, point) => stage.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 7, pointerType: 'pen', isPrimary: true,
      pressure, ...toClient(point)
    }));
    fire('pointerdown', points[0]);
    for (const point of points.slice(1)) fire('pointermove', point);
    fire('pointerup', points[points.length - 1]);
    return true;
  }; true`);

  const curve = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24;
    curve.push([0.18 + 0.6 * t, 0.72 - 0.42 * t + 0.07 * Math.sin(t * Math.PI * 2)]);
  }
  await evaluate(`window.__draw(${JSON.stringify(curve)})`);
  await sleep(250);
  check((await state()).dirty === true, "stroke marks project dirty");
  check((await state()).canUndo === true, "stroke is undoable");

  /* Gold ellipse + filled triangle + marker + airbrush on new layers. */
  await evaluate("document.getElementById('btn-add-layer').click()");
  await sleep(150);
  check((await state()).current.layers === 2, "layer added");
  await evaluate(`(() => {
    document.querySelector('[data-tool="ellipse"]').click();
    document.querySelector('.swatch[data-color="#d4af37"]').click();
    return true;
  })()`);
  await evaluate("window.__draw([[0.30,0.22],[0.52,0.40],[0.70,0.58]])");
  await evaluate(`(() => {
    document.querySelector('[data-tool="triangle"]').click();
    document.getElementById('shape-fill').click();
    document.querySelector('.swatch[data-color="#ff3355"]').click();
    return true;
  })()`);
  await evaluate("window.__draw([[0.16,0.82],[0.32,0.70],[0.48,0.58]])");
  await evaluate(`(() => {
    document.getElementById('shape-fill').click();
    document.querySelector('[data-tool="marker"]').click();
    document.querySelector('.swatch[data-color="#f0cd69"]').click();
    return true;
  })()`);
  await evaluate("window.__draw([[0.14,0.30],[0.30,0.24],[0.46,0.30],[0.60,0.22]])");
  await evaluate(`document.querySelector('[data-tool="airbrush"]').click(); true`);
  await evaluate("window.__draw([[0.78,0.28],[0.80,0.30],[0.82,0.28]])");
  await sleep(350);

  /* Symmetry stroke (four-way mirror, free). */
  await evaluate(`(() => {
    const select = document.getElementById('symmetry-select');
    select.value = 'quad';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-tool="pen"]').click();
    document.querySelector('.swatch[data-color="#d90429"]').click();
    return true;
  })()`);
  await evaluate("window.__draw([[0.22,0.20],[0.30,0.28],[0.36,0.22]])");
  await evaluate(`(() => {
    const select = document.getElementById('symmetry-select');
    select.value = 'none';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(250);

  /* Canvas actually contains painted pixels. */
  const painted = await evaluate(`(() => {
    const canvas = document.getElementById('canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0, gold = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i] > 150 && data[i] > data[i+1] * 1.8) red += 1;
      if (data[i] > 150 && data[i+1] > 105 && data[i+2] < 130) gold += 1;
    }
    return { red, gold };
  })()`);
  check(painted.red > 200, `red artwork painted (${painted.red} samples)`);
  check(painted.gold > 100, `gold artwork painted (${painted.gold} samples)`);

  await screenshot("screenshot-editor-desktop.png");

  /* Layer reorder, visibility, merge, undo/redo. */
  await evaluate(`(() => {
    const rows = document.querySelectorAll('.layer-row');
    rows[0].querySelectorAll('.layer-actions .btn')[1].click(); // move top layer down
    return true;
  })()`);
  await sleep(200);
  await evaluate("document.getElementById('btn-undo').click()");
  await sleep(400);
  check((await state()).canRedo === true, "undo enables redo");
  await evaluate("document.getElementById('btn-redo').click()");
  await sleep(400);
  check((await state()).current.layers === 2, "redo restores layer state");

  /* Flood fill inside the ellipse region on the active layer. */
  await evaluate(`(() => {
    document.querySelector('[data-tool="fill"]').click();
    document.querySelector('.swatch[data-color="#5b2a86"]').click();
    return true;
  })()`);
  await evaluate("window.__draw([[0.50,0.40]])");
  await sleep(300);
  await evaluate("document.getElementById('btn-undo').click()");
  await sleep(400);

  /* Import an image through the file input. */
  const layersBefore = (await state()).current.layers;
  await evaluate(`(async () => {
    const c = document.createElement('canvas');
    c.width = 120; c.height = 80;
    const x = c.getContext('2d');
    x.fillStyle = '#d90429'; x.fillRect(0, 0, 120, 80);
    x.fillStyle = '#d4af37'; x.beginPath(); x.arc(60, 40, 24, 0, 7); x.fill();
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'reference.png', { type: 'image/png' });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const input = document.getElementById('import-input');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sleep(600);
  check((await state()).current.layers === layersBefore + 1, "image imported onto its own layer");
  await evaluate("document.getElementById('btn-undo').click()");
  await sleep(400);
  check((await state()).current.layers === layersBefore, "import undone");

  /* Zoom controls. */
  await evaluate("document.getElementById('btn-zoom-in').click()");
  await sleep(150);
  const zoomLabel = await evaluate("document.getElementById('btn-zoom-fit').textContent");
  check(/%$/.test(zoomLabel), `zoom label updates (${zoomLabel})`);
  await evaluate("document.getElementById('btn-zoom-fit').click()");
  await sleep(250);

  /* Export dialog + real download at 2x PNG. */
  await evaluate("document.getElementById('btn-export-open').click()");
  await sleep(300);
  check(await evaluate("!document.getElementById('export-dialog').hidden"), "export dialog opens");
  await evaluate(`(() => {
    const scale = document.getElementById('export-scale');
    scale.value = '2';
    scale.dispatchEvent(new Event('change', { bubbles: true }));
    return document.getElementById('export-size').textContent;
  })()`);
  const exportSummary = await evaluate("document.getElementById('export-size').textContent");
  check(exportSummary.includes("2048 x 2048"), `export summary (${exportSummary})`);
  await evaluate("document.getElementById('btn-export').click()");
  let downloaded = [];
  for (let i = 0; i < 60; i += 1) {
    await sleep(250);
    downloaded = fs.readdirSync(downloads).filter((name) => !name.endsWith(".crdownload"));
    if (downloaded.length > 0) break;
  }
  check(downloaded.some((name) => name.endsWith(".png")), `PNG downloaded (${downloaded.join(",")})`);
  check(await evaluate("document.getElementById('export-dialog').hidden"), "export dialog closes");

  /* Pro-gated scale is refused politely in the dialog. */
  await evaluate("document.getElementById('btn-export-open').click()");
  await sleep(250);
  await evaluate(`(() => {
    const scale = document.getElementById('export-scale');
    scale.value = '3';
    scale.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  check(await evaluate("document.getElementById('btn-export').disabled"),
    "3x export gated for free version");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(250);
  check(await evaluate("document.getElementById('export-dialog').hidden"), "Escape closes export dialog");

  /* Save, back to gallery, gallery shows the project. */
  await evaluate("document.getElementById('btn-save').click()");
  await sleep(500);
  check((await state()).dirty === false, "save clears dirty flag");
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(500);
  check((await state()).view === "gallery", "back returns to gallery without prompt when saved");
  check(await evaluate("document.querySelectorAll('.project-card').length === 1"),
    "gallery lists saved project");
  check(await evaluate("document.querySelector('.project-card h3').textContent === 'Crimson Study'"),
    "project name rendered as text");
  await screenshot("screenshot-gallery-desktop.png");

  /* Guide and Pro sheets, Escape back. */
  await evaluate("document.querySelector('[data-open-guide]').click()");
  await sleep(450);
  check((await state()).view === "guide", "guide opens");
  check(await evaluate("document.getElementById('guide-content').textContent.includes('Troubleshooting')"),
    "guide content rendered");
  await screenshot("screenshot-guide-desktop.png");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(350);
  check((await state()).view === "gallery", "Escape leaves guide");
  await evaluate("document.querySelector('[data-open-pro]').click()");
  await sleep(450);
  check((await state()).view === "pro", "Pro page opens");
  await evaluate(`(() => {
    document.getElementById('license-input').value = 'ARJO-XXXX-XXXX-XXXX-XXXX';
    document.getElementById('license-form').requestSubmit();
    return true;
  })()`);
  await sleep(250);
  check(await evaluate("document.getElementById('license-message').textContent.length > 10"),
    "invalid license key rejected with guidance");
  check((await state()).pro === false, "still free after invalid key");
  await screenshot("screenshot-pro-desktop.png");
  await evaluate("document.querySelector('#view-pro [data-close-sheet]').click()");
  await sleep(350);

  /* Hostile stored data cannot inject markup. */
  await evaluate(`(() => {
    const evil = [{
      format: 'arjo-canvas-project', id: 'project-evil', width: 256, height: 256,
      name: '<img src=x onerror="window.__pwned=1">', paper: 'black',
      layers: [{ id: 'layer-1', name: '<svg onload=1>', visible: true, opacity: 1, data: null }],
      activeLayerId: 'layer-1', createdAt: 1, updatedAt: Date.now()
    }];
    localStorage.setItem('arjo-canvas.projects.v1', JSON.stringify(evil));
    return true;
  })()`);
  await send("Page.reload");
  await waitForApp();
  await sleep(400);
  check(await evaluate("window.__pwned === undefined"), "hostile project name does not execute");
  check(await evaluate("document.querySelectorAll('.project-card img').length <= 1"),
    "hostile markup not injected into gallery");
  await evaluate("localStorage.clear(); true");
  await send("Page.reload");
  await sleep(1100);


  /* ---------- Draft preview, two-slot protection, quota, delete undo ---------- */
  await evaluate(`(() => {
    const make = (id, name, w, h) => ({
      format: 'arjo-canvas-project', id, name, width: w, height: h, paper: 'black',
      layers: [{ id: 'layer-1', name: 'Layer 1', visible: true, opacity: 1, data: null },
               { id: 'layer-2', name: 'Layer 2', visible: true, opacity: 1, data: null }],
      activeLayerId: 'layer-2', createdAt: Date.now() - 60000, updatedAt: Date.now() - 30000
    });
    localStorage.setItem('arjo-canvas.draft.v1',
      JSON.stringify(make('project-draft-a', 'Recovered Sketch', 960, 1280)));
    localStorage.setItem('arjo-canvas.draft-backup.v1',
      JSON.stringify(make('project-draft-b', 'Second Draft', 512, 512)));
    return true;
  })()`);
  await send("Page.reload");
  await waitForApp();
  await sleep(400);
  check(await evaluate("!document.getElementById('draft-banner').hidden"),
    "draft banner shows after reload");
  const draftDetails = await evaluate("document.getElementById('draft-details').textContent");
  check(draftDetails.includes("Recovered Sketch") && draftDetails.includes("960 x 1280") &&
    draftDetails.includes("2 layers"), `draft preview details (${draftDetails})`);
  check((await state()).draftCount === 2, "two recovered drafts protected");
  await screenshot("screenshot-draft-desktop.png");
  await evaluate("document.getElementById('btn-restore-draft').click()");
  await sleep(700);
  check((await state()).view === "editor" && (await state()).current.name === "Recovered Sketch",
    "draft restored into editor");
  await evaluate(`window.__draw = (points, pressure = 0.7) => {
    const stage = document.getElementById('stage');
    const rect = document.getElementById('canvas').getBoundingClientRect();
    const fire = (type, [fx, fy]) => stage.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 9, pointerType: 'pen', isPrimary: true, pressure,
      clientX: rect.left + fx * rect.width, clientY: rect.top + fy * rect.height
    }));
    fire('pointerdown', points[0]);
    for (const point of points.slice(1)) fire('pointermove', point);
    fire('pointerup', points[points.length - 1]);
    return true;
  }; true`);
  await evaluate("window.__draw([[0.2,0.3],[0.5,0.5],[0.8,0.35]])");
  await sleep(1100); /* draft debounce */
  check((await state()).draftCount === 2,
    "editing restored draft does not overwrite the second recovered draft");
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(400);
  await evaluate("document.getElementById('btn-confirm-yes').click()");
  await sleep(500);
  check((await state()).view === "gallery", "left restored draft for gallery");
  await evaluate("document.getElementById('btn-discard-draft').click()");
  await sleep(350);
  await evaluate("document.getElementById('btn-confirm-yes').click()");
  await sleep(450);
  const secondDetails = await evaluate("document.getElementById('draft-details').textContent");
  check(secondDetails.includes("Second Draft"),
    `second draft surfaces after first is discarded (${secondDetails})`);
  await evaluate("document.getElementById('btn-discard-draft').click()");
  await sleep(350);
  await evaluate("document.getElementById('btn-confirm-yes').click()");
  await sleep(450);
  check(await evaluate("document.getElementById('draft-banner').hidden"),
    "draft banner clears when no drafts remain");

  /* Quota failure while drafting must warn, never fail silently. */
  await evaluate("document.getElementById('btn-new-artwork').click()");
  await evaluate(`(() => {
    document.getElementById('new-name').value = 'Quota Study';
    document.getElementById('new-size').value = 'small';
    document.getElementById('new-project-form').requestSubmit();
    return true;
  })()`);
  await sleep(700);
  await evaluate(`(() => {
    window.__realSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (String(key).includes('draft')) throw new DOMException('full', 'QuotaExceededError');
      return window.__realSetItem.call(this, key, value);
    };
    return true;
  })()`);
  await evaluate("window.__draw([[0.2,0.5],[0.8,0.5]])");
  await sleep(1200);
  const quotaToast = await evaluate("document.getElementById('toast').textContent");
  check(quotaToast.includes("Recovery draft could not be stored"),
    `draft quota failure warns (${quotaToast})`);
  await evaluate("Storage.prototype.setItem = window.__realSetItem; true");
  await evaluate("document.getElementById('btn-save').click()");
  await sleep(500);
  check((await state()).dirty === false, "save still works after draft quota failure");
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(500);

  /* Project delete can be undone. */
  const cardsBefore = await evaluate("document.querySelectorAll('.project-card').length");
  await evaluate(`(() => {
    const buttons = document.querySelectorAll('.project-card .project-actions .btn');
    buttons[buttons.length - 1].click();
    return true;
  })()`);
  await sleep(400);
  await evaluate("document.getElementById('btn-confirm-yes').click()");
  await sleep(500);
  check(await evaluate("document.querySelectorAll('.project-card').length") === cardsBefore - 1,
    "project deleted after confirmation");
  check(await evaluate("Boolean(document.querySelector('#toast .toast-action'))"),
    "delete offers undo");
  await evaluate("document.querySelector('#toast .toast-action').click()");
  await sleep(500);
  check(await evaluate("document.querySelectorAll('.project-card').length") === cardsBefore,
    "undo restores deleted project");

  /* Long-session stress: many layers and strokes stay interactive. */
  await evaluate("document.querySelector('.project-card .btn-primary').click()");
  await sleep(700);
  const stress = await evaluate(`(() => {
    const started = performance.now();
    for (let i = 0; i < 8; i += 1) document.getElementById('btn-add-layer').click();
    for (let strokeIndex = 0; strokeIndex < 60; strokeIndex += 1) {
      const points = [];
      for (let i = 0; i <= 20; i += 1) {
        const t = i / 20;
        points.push([0.1 + 0.8 * t, 0.15 + 0.7 * ((strokeIndex % 10) / 10) + 0.03 * Math.sin(t * 9)]);
      }
      window.__draw(points);
    }
    return {
      ms: performance.now() - started,
      heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1
    };
  })()`);
  console.log(`stress long session: ${Math.round(stress.ms)} ms, heap ${stress.heapMb} MB`);
  check(stress.ms < 20000, `long session stays interactive (${Math.round(stress.ms)} ms)`);
  check((await state()).current.layers >= 9, "stress layers created");
  check((await state()).canUndo === true, "stress session remains undoable");
  await evaluate("document.getElementById('btn-save').click()");
  await sleep(900);
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(500);
  await evaluate("localStorage.clear(); true");
  await send("Page.reload");
  await waitForApp();
  await sleep(400);

  /* ---------- Phone layout ---------- */
  await setViewport(390, 844, true);
  await sleep(400);
  check(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),
    "no horizontal overflow on phone gallery");
  await screenshot("screenshot-gallery-mobile.png");
  await evaluate("document.getElementById('btn-new-artwork').click()");
  await evaluate(`(() => {
    document.getElementById('new-name').value = 'Pocket Sketch';
    document.getElementById('new-size').value = 'portrait';
    document.getElementById('new-paper').value = 'crimson';
    document.getElementById('new-project-form').requestSubmit();
    return true;
  })()`);
  await sleep(700);
  check((await state()).view === "editor", "phone editor opens");
  await evaluate(`window.__draw = (points, pressure = 0.6) => {
    const stage = document.getElementById('stage');
    const rect = document.getElementById('canvas').getBoundingClientRect();
    const fire = (type, [fx, fy]) => stage.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true, pressure,
      clientX: rect.left + fx * rect.width, clientY: rect.top + fy * rect.height
    }));
    fire('pointerdown', points[0]);
    for (const point of points.slice(1)) fire('pointermove', point);
    fire('pointerup', points[points.length - 1]);
    return true;
  }; true`);
  const wave = [];
  for (let i = 0; i <= 20; i += 1) {
    const t = i / 20;
    wave.push([0.16 + 0.68 * t, 0.55 - 0.28 * Math.sin(t * Math.PI)]);
  }
  await evaluate(`window.__draw(${JSON.stringify(wave)})`);
  await evaluate(`document.querySelector('[data-tool="ellipse"]').click(); true`);
  await evaluate("window.__draw([[0.28,0.18],[0.72,0.44]])");
  await sleep(400);
  check(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),
    "no horizontal overflow on phone editor");
  const smallTargets = await evaluate(`(() => {
    let small = 0;
    document.querySelectorAll('#view-editor button').forEach((button) => {
      const rect = button.getBoundingClientRect();
      if (rect.width > 0 && (rect.height < 43.5 || rect.width < 24)) small += 1;
    });
    return small;
  })()`);
  check(smallTargets === 0, `all editor touch targets at least 44px tall (${smallTargets} small)`);
  await screenshot("screenshot-editor-mobile.png");

  /* Studio sheet on phone + Escape closes it. */
  await evaluate("document.getElementById('btn-open-inspector').click()");
  await sleep(500);
  check(await evaluate("document.getElementById('inspector').classList.contains('open')"),
    "studio sheet opens on phone");
  await screenshot("screenshot-studio-mobile.png");
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(400);
  check(await evaluate("!document.getElementById('inspector').classList.contains('open')"),
    "Escape closes studio sheet");

  /* Unsaved back asks first; cancelling stays in the editor. */
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(400);
  check(await evaluate("!document.getElementById('confirm-dialog').hidden"),
    "unsaved back asks for confirmation");
  await evaluate("document.getElementById('btn-confirm-no').click()");
  await sleep(300);
  check((await state()).view === "editor", "cancelling keeps editing");
  await evaluate("document.getElementById('btn-save').click()");
  await sleep(450);
  await evaluate("document.getElementById('btn-editor-back').click()");
  await sleep(450);
  check((await state()).view === "gallery", "saved back needs no confirmation");

  /* Reduced motion emulation disables animation. */
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }]
  });
  await sleep(300);
  const motion = await evaluate(`(() => {
    const card = document.querySelector('.project-card');
    return {
      matches: matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration: card ? getComputedStyle(card).animationDuration : 'none'
    };
  })()`);
  check(motion.matches && parseFloat(motion.duration) < 0.001,
    `reduced motion respected (${motion.duration})`);
  await send("Emulation.setEmulatedMedia", { features: [] });

  /* Offline shell registered and caches the package. */
  const swState = await evaluate(`(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const registration = await navigator.serviceWorker.getRegistration();
    return registration ? 'registered' : 'missing';
  })()`);
  check(swState === "registered", `service worker ${swState}`);

  /* Rust/WebAssembly flood-fill accelerator loads under the app CSP. */
  const rustActive = await evaluate(`(async () => {
    for (let i = 0; i < 40 && !window.ARJOCanvasCore.rustCoreActive(); i += 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
    return window.ARJOCanvasCore.rustCoreActive();
  })()`);
  check(rustActive === true, "rust core active in browser");

  /* Performance audit: a long stroke must stay interactive. */
  await evaluate("document.querySelector('.project-card .btn-primary').click()");
  await sleep(700);
  const perf = await evaluate(`(() => {
    const points = [];
    for (let i = 0; i <= 300; i += 1) {
      const t = i / 300;
      points.push([0.1 + 0.8 * t, 0.5 + 0.3 * Math.sin(t * Math.PI * 6)]);
    }
    const started = performance.now();
    window.__draw(points);
    return performance.now() - started;
  })()`);
  check(perf < 2500, `300-point stroke stays interactive (${Math.round(perf)} ms)`);
  await sleep(400);

  check(consoleErrors.length === 0,
    `no console errors${consoleErrors.length ? ": " + consoleErrors.join(" | ") : ""}`);
} finally {
  try { ws.close(); } catch { /* already closed */ }
  browser.kill("SIGTERM");
  await sleep(400);
  try { browser.kill("SIGKILL"); } catch { /* already exited */ }
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
  fs.rmSync(downloads, { recursive: true, force: true });
}

console.log(failures === 0 ? "\nBrowser check: all passed." : `\nBrowser check: ${failures} failure(s).`);
process.exit(failures === 0 ? 0 : 1);
