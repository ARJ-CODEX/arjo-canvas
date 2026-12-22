/* Behavioral tests for the Android export save path (pre-dump hardening).
   Copyright (c) A.R.J. Evidence level E1: bridges are mocked, but the
   real Core.saveExportBlob decision logic runs end to end. Real-phone
   share/save remains E4 NOT TESTED.
   Regression target: blob a[download] in the manual Android WebView
   shell silently saved nothing while the app toasted success. */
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

const pngBlob = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])],
  { type: "image/png" });

function capacitorEnv(shareImpl) {
  const calls = { write: [], share: [], del: [] };
  const env = {
    Capacitor: { Plugins: {
      Filesystem: {
        writeFile: async (opts) => { calls.write.push(opts);
          return { uri: "content://cache/" + opts.path }; },
        deleteFile: async (opts) => { calls.del.push(opts); }
      },
      Share: { share: async (opts) => { calls.share.push(opts);
        if (shareImpl) return shareImpl(opts); } }
    } }
  };
  return { env, calls };
}

test("export: Capacitor writes cache file and shares files:[uri], success only after share resolves", async () => {
  const { env, calls } = capacitorEnv();
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "shared");
  assert.equal(calls.write.length, 1);
  assert.equal(calls.write[0].directory, "CACHE");
  assert.equal(Buffer.from(calls.write[0].data, "base64")[0], 137);
  assert.deepEqual(calls.share[0].files, ["content://cache/art.png"]);
  assert.equal(calls.share[0].url, undefined, "file:// url sharing is forbidden");
});

test("export: share cancel is honest and the temp copy is cleaned", async () => {
  const { env, calls } = capacitorEnv(() => { throw new Error("Share canceled"); });
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "canceled");
  assert.equal(calls.del.length, 1, "temp copy deleted on cancel");
});

test("export: share failure is not success and the temp copy is cleaned", async () => {
  const { env, calls } = capacitorEnv(() => { throw new Error("no activity"); });
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "failed");
  assert.equal(calls.del.length, 1);
});

test("export: previous temp copy is cleaned on the next export, not left forever", async () => {
  const { env, calls } = capacitorEnv();
  await Core.saveExportBlob(pngBlob(), "one.png", "image/png", env);
  await Core.saveExportBlob(pngBlob(), "two.png", "image/png", env);
  assert.ok(calls.del.some((d) => d.path === "one.png"));
});

test("export: native save bridge receives base64 and reports saving, never success", async () => {
  const seen = [];
  const env = { ArjoNativeSave: { saveBase64: (n, m, b) => seen.push([n, m, b]) },
    ArjNative: { exitApp() {} } };
  const result = await Core.saveExportBlob(pngBlob(), "art.jpg", "image/jpeg", env);
  assert.equal(result.status, "saving");
  assert.equal(seen[0][0], "art.jpg");
  assert.equal(seen[0][1], "image/jpeg");
  assert.equal(Buffer.from(seen[0][2], "base64")[1], 80);
});

test("export: bridge throwing is a failure, not a success", async () => {
  const env = { ArjoNativeSave: { saveBase64() { throw new Error("busy"); } } };
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "failed");
});

test("export: manual Android shell without a save bridge is unavailable, never fake-downloaded", async () => {
  let clicked = false;
  const env = { ArjNative: { exitApp() {} },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    document: { createElement: () => ({ click() { clicked = true; }, remove() {} }),
      body: { appendChild() {} } },
    setTimeout };
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "unavailable");
  assert.equal(clicked, false, "no blob download attempt inside the shell");
});

test("export: web/desktop still downloads via blob anchor", async () => {
  const seen = {};
  const env = {
    URL: { createObjectURL: () => "blob:ok", revokeObjectURL() {} },
    document: { createElement: () => ({ click() { seen.clicked = true; },
        remove() {}, set href(v) { seen.href = v; }, set download(v) { seen.name = v; } }),
      body: { appendChild() {} } },
    setTimeout };
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "downloaded");
  assert.equal(seen.clicked, true);
  assert.equal(seen.name, "art.png");
});

test("export: empty and oversize blobs fail honestly on the native path", async () => {
  const { env } = capacitorEnv();
  assert.equal((await Core.saveExportBlob(new Blob([]), "a.png", "image/png", env)).status,
    "failed");
  const big = { size: Core.MAX_NATIVE_EXPORT_BYTES + 1,
    arrayBuffer: async () => new ArrayBuffer(0) };
  const result = await Core.saveExportBlob(big, "a.png", "image/png", env);
  assert.equal(result.status, "failed");
  assert.equal(result.reason, "too-large");
});

test("export: share sheet closing with no target named is unconfirmed, never success", async () => {
  const { env, calls } = capacitorEnv(() => ({ activityType: "" }));
  const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
  assert.equal(result.status, "unconfirmed");
  assert.equal(calls.del.length, 0, "temp copy kept in case a target still reads it");
  const named = capacitorEnv(() => ({ activityType: "com.example.files" }));
  assert.equal((await Core.saveExportBlob(pngBlob(), "art.png", "image/png", named.env)).status,
    "shared");
});

test("export: desktop Save-As cancel is canceled, confirmed write is saved, junk is failed", async () => {
  for (const [reply, expected] of [
    [{ status: "canceled" }, "canceled"],
    [{ status: "saved" }, "saved"],
    [{ status: "failed" }, "failed"],
    [{ status: "exported" }, "failed"],
    [null, "failed"]
  ]) {
    const seen = [];
    const env = { ARJOCanvasDesktop: { saveExport: async (req) => { seen.push(req); return reply; } } };
    const result = await Core.saveExportBlob(pngBlob(), "art.png", "image/png", env);
    assert.equal(result.status, expected, JSON.stringify(reply));
    assert.equal(seen[0].name, "art.png");
    assert.equal(seen[0].mime, "image/png");
    assert.equal(Buffer.from(seen[0].base64, "base64")[0], 137);
  }
  const throwing = { ARJOCanvasDesktop: { saveExport: async () => { throw new Error("ipc"); } } };
  assert.equal((await Core.saveExportBlob(pngBlob(), "art.png", "image/png", throwing)).status,
    "failed");
});

test("export: desktop main validates save requests before any dialog or write", async () => {
  const vm = await import("node:vm");
  const main = read("desktop/main.js");
  const start = main.indexOf("const MAX_EXPORT_BYTES");
  const end = main.indexOf("async function handleSaveExport");
  assert.ok(start >= 0 && end > start, "validator present in desktop main");
  const context = { path, Buffer };
  vm.createContext(context);
  vm.runInContext(main.slice(start, end) +
    "\nthis.validate = validateSaveExportRequest;", context);
  const good = Buffer.from([137, 80, 78, 71]).toString("base64");
  assert.ok(context.validate({ name: "art.png", mime: "image/png", base64: good }));
  assert.ok(context.validate({ name: "art.jpg", mime: "image/jpeg", base64: good }));
  for (const bad of [
    { name: "../art.png", mime: "image/png", base64: good },
    { name: "a/b.png", mime: "image/png", base64: good },
    { name: "art.exe", mime: "image/png", base64: good },
    { name: "art.png", mime: "image/jpeg", base64: good },
    { name: "art.png", mime: "image/png", base64: "not base64!" },
    { name: "art.png", mime: "image/png", base64: "" },
    null, "art.png"
  ]) assert.equal(context.validate(bad), null, JSON.stringify(bad));
  assert.match(main, /choice\.canceled \|\| !choice\.filePath\) return \{ status: "canceled" \}/);
  assert.match(read("desktop/preload.js"), /arjo-canvas:save-export/);
});

test("save/recovery: oversized layer pixels are detected instead of silently blanked", () => {
  const project = Core.createProject({ name: "Big", width: 64, height: 64 });
  project.layers[0].data = "data:image/png;base64," + "A".repeat(12 * 1024 * 1024 + 4);
  const sanitized = Core.sanitizeProject(JSON.parse(JSON.stringify(project)));
  assert.equal(sanitized.layers[0].data, null, "sanitizer drops oversized pixels");
  assert.equal(Core.snapshotPixelLoss(project, sanitized), 1,
    "the loss must be visible to save/draft callers");
  const small = Core.createProject({ name: "Small", width: 64, height: 64 });
  small.layers[0].data = "data:image/png;base64,iVBORw0KGgo=";
  assert.equal(Core.snapshotPixelLoss(small,
    Core.sanitizeProject(JSON.parse(JSON.stringify(small)))), 0);
  assert.equal(Core.snapshotPixelLoss(small, null), 1);
  assert.equal(Core.snapshotPixelLoss(null, sanitized), 0);
});

test("export wiring: app toasts success only for saved/shared and guards double-tap", () => {
  const app = read("app.js");
  assert.match(app, /Core\.saveExportBlob\(blob, name, mime, window\)/);
  assert.match(app, /result\.status === "saved"/);
  assert.match(app, /result\.status === "shared"/);
  assert.match(app, /result\.status === "unconfirmed"/);
  assert.match(app, /Share closed without confirming a save\. Nothing was confirmed saved\./);
  assert.match(app, /Download started for " \+ name/);
  assert.doesNotMatch(app, /toast\("Exported " \+ name/,
    "unconfirmed export must never toast Exported success");
  assert.match(app, /Export canceled\. Nothing was saved\./);
  assert.match(app, /if \(exportBusy \|\| loadingProject\) return;/);
  assert.doesNotMatch(app, /link\.download = Core\.exportFileName/,
    "the old unconditional blob-download export must stay gone");
});

test("save/recovery wiring: failures surface and drafts never silently overwrite", () => {
  const app = read("app.js");
  assert.match(app, /window\.localStorage\.getItem\(key\) === serialized/,
    "writes are read-back verified before success");
  assert.equal((app.match(/Core\.snapshotPixelLoss\(rawSnapshot/g) || []).length, 2,
    "both gallery save and recovery draft refuse blanking saves");
  assert.match(app, /var draftCleared = persistDrafts\(\);/,
    "save checks whether the old recovery draft was cleared");
  assert.match(app, /refreshDraftsFromStorage\(parsed\.id\);/,
    "draft write re-reads slots so another tab's draft survives");
  assert.match(app, /draftWarned = false; \/\* a later failure is a new episode/,
    "draft warnings re-arm after a successful draft");
  assert.match(app, /var protectedByDraft = flushDraft\(\);/,
    "leave warning is based on a confirmed draft, not an assumption");
  assert.match(app, /no recovery draft could be stored/,
    "unprotected unsaved work is named honestly");
});

test("multi-tab and undo guards stay wired", () => {
  const app = read("app.js");
  assert.match(app, /if \(!Array\.isArray\(rawFromTab\)\) return;/,
    "storage event must not wipe the gallery on unreadable data");
  assert.match(app, /refreshProjectsFromStorage\(\);\n      if \(projects\.some/,
    "undo delete re-reads storage first");
  assert.match(app, /generation !== restoreGeneration/,
    "rapid undo/redo restores are generation-guarded");
});

test("lockfiles exist beside every manifest and workflows install with npm ci", () => {
  for (const dir of [".", "mobile", "desktop"]) {
    const lock = JSON.parse(read(path.join(dir, "package-lock.json")));
    const manifest = JSON.parse(read(path.join(dir, "package.json")));
    assert.equal(lock.name, manifest.name, dir + " lockfile name");
    assert.equal(lock.version, manifest.version, dir + " lockfile version");
  }
  const mobile = JSON.parse(read("mobile/package.json"));
  assert.ok(mobile.dependencies["@capacitor/filesystem"], "filesystem plugin declared");
  assert.ok(mobile.dependencies["@capacitor/share"], "share plugin declared");
  for (const wf of [".github/workflows/android.yml", ".github/workflows/windows.yml"]) {
    assert.match(read(wf), /run: npm ci/, wf + " must use npm ci");
    assert.doesNotMatch(read(wf), /run: npm install/, wf + " must not float installs");
  }
  const gitignore = read(".gitignore");
  assert.match(gitignore, /node_modules\//);
  assert.match(gitignore, /\*\.keystore/);
  assert.doesNotMatch(gitignore, /package-lock/, "lockfiles must not be ignored");
});
