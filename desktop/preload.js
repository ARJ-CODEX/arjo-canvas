"use strict";
/* ARJO Canvas preload bridge by A.R.J. Exposes platform identity and one
   narrow export-save call; no filesystem, shell, or Node capability
   reaches the renderer. The main process owns the Save-As dialog and the
   file write, and reports saved/canceled/failed back honestly. */
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("ARJOCanvasDesktop", Object.freeze({
  platform: "windows",
  shell: "electron",
  saveExport: (request) => ipcRenderer.invoke("arjo-canvas:save-export", request)
}));
