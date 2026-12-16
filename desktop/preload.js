"use strict";
/* ARJO Canvas preload bridge by A.R.J. Exposes platform identity only;
   no filesystem, shell, or Node capability reaches the renderer. */
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("ARJOCanvasDesktop", Object.freeze({
  platform: "windows",
  shell: "electron"
}));
