"use strict";
/* ARJO Canvas Windows desktop shell by A.R.J.
   Secure Electron configuration: sandboxed renderer, context isolation,
   no Node access, no remote content, least-privilege preload bridge. */
const { app, BrowserWindow, shell, session, dialog, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

let mainWindow = null;
let quitting = false;
const childProcesses = new Set();
const timers = new Set();

function trackChildProcess(child) {
  if (!child || typeof child.kill !== "function") return child;
  childProcesses.add(child);
  child.once("exit", () => childProcesses.delete(child));
  child.once("error", () => childProcesses.delete(child));
  return child;
}
function stopChildProcesses() {
  for (const timer of [...timers]) { clearTimeout(timer); timers.delete(timer); }
  for (const child of [...childProcesses]) {
    try { if (!child.killed) child.kill("SIGTERM"); } catch { /* already exited */ }
  }
  const timer = setTimeout(() => {
    for (const child of [...childProcesses]) {
      try { if (!child.killed) child.kill("SIGKILL"); } catch { /* already exited */ }
    }
    childProcesses.clear();
  }, 1500);
  timer.unref();
}
function appRoot() {
  // Packaged: shared app files sit beside main.js inside the asar.
  // Development: they sit in the parent folder.
  const candidates = [__dirname, path.join(__dirname, "..")];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return __dirname;
}
function isAllowedNavigation(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "file:") return false;
    const indexUrl = pathToFileURL(path.join(appRoot(), "index.html")).toString();
    return url === indexUrl || url.startsWith(`${indexUrl}#`);
  } catch { return false; }
}
/* Export save: the renderer sends only a plain file name, a PNG/JPEG mime
   type, and base64 bytes. Anything else is refused before a dialog opens,
   so a compromised renderer cannot turn this into a general file write. */
const MAX_EXPORT_BYTES = 36 * 1024 * 1024;
function validateSaveExportRequest(request) {
  if (!request || typeof request !== "object") return null;
  const { name, mime, base64 } = request;
  if (typeof name !== "string" || name.length > 120 ||
      /[\\/:*?"<>|\u0000-\u001f]/.test(name) ||
      name !== path.basename(name)) return null;
  const ext = path.extname(name).toLowerCase();
  if ((ext !== ".png" && ext !== ".jpg") ||
      (ext === ".png" && mime !== "image/png") ||
      (ext === ".jpg" && mime !== "image/jpeg")) return null;
  if (typeof base64 !== "string" || base64.length === 0 ||
      base64.length > Math.ceil(MAX_EXPORT_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > MAX_EXPORT_BYTES) return null;
  return { name, ext, bytes };
}
async function handleSaveExport(event, request) {
  const senderUrl = event && event.senderFrame && event.senderFrame.url;
  if (!senderUrl || !isAllowedNavigation(senderUrl)) return { status: "failed" };
  const valid = validateSaveExportRequest(request);
  if (!valid) return { status: "failed" };
  try {
    const choice = await dialog.showSaveDialog(mainWindow, {
      title: "Save ARJO Canvas export",
      defaultPath: valid.name,
      filters: [{ name: valid.ext === ".png" ? "PNG image" : "JPEG image",
        extensions: [valid.ext.slice(1)] }]
    });
    if (choice.canceled || !choice.filePath) return { status: "canceled" };
    await fs.promises.writeFile(choice.filePath, valid.bytes);
    return { status: "saved" };
  } catch {
    return { status: "failed" };
  }
}
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 560,
    show: false,
    backgroundColor: "#16040a",
    autoHideMenuBar: true,
    title: "ARJO Canvas",
    icon: path.join(appRoot(), "icon-512.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false
    }
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  mainWindow.webContents.on("will-attach-webview", (event) => event.preventDefault());
  mainWindow.on("closed", () => { mainWindow = null; });

  /* Back law (2026-12-17): closing the window asks Stay/Exit in-app first,
     with a warning when unsaved work or a running operation would be lost. */
  {
    const w = mainWindow;
    let allowClose = false, exitPromptOpen = false;
    w.on("close", (event) => {
      if (allowClose) return;
      event.preventDefault();
      if (exitPromptOpen) return;
      exitPromptOpen = true;
      w.webContents.executeJavaScript(
        "window.__arjRequestExit ? window.__arjRequestExit() : true")
        .then((ok) => {
          exitPromptOpen = false;
          if (ok) { allowClose = true; if (!w.isDestroyed()) w.close(); }
        })
        .catch(() => {
          exitPromptOpen = false; allowClose = true;
          if (!w.isDestroyed()) w.close();
        });
    });
    w.webContents.on("will-prevent-unload", (event) => {
      if (allowClose) event.preventDefault();
    });
  }

  mainWindow.loadFile(path.join(appRoot(), "index.html"));
}
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
    // ARJO Canvas needs no device permissions at all.
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.on("will-download", (_event, item) => {
      // Fallback only: exports use the save-export IPC below, whose
      // dialog cancel/write outcome is reported back to the renderer.
      // A plain download click could never prove the file was saved.
      item.setSaveDialogOptions({
        title: "Save ARJO Canvas result",
        defaultPath: item.getFilename()
      });
    });
    ipcMain.handle("arjo-canvas:save-export", handleSaveExport);
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}
let quitCleanupDone = false;
app.on("before-quit", (event) => {
  quitting = true;
  if (quitCleanupDone || childProcesses.size === 0) { stopChildProcesses(); return; }
  event.preventDefault();
  stopChildProcesses();
  const timer = setTimeout(() => { quitCleanupDone = true; app.quit(); }, 1600);
  timer.unref();
});
app.on("window-all-closed", () => {
  stopChildProcesses();
  if (process.platform !== "darwin" || quitting) app.quit();
});
process.on("SIGTERM", () => { stopChildProcesses(); app.quit(); });
process.on("SIGINT", () => { stopChildProcesses(); app.quit(); });
module.exports = { isAllowedNavigation, trackChildProcess, stopChildProcesses,
  validateSaveExportRequest };
