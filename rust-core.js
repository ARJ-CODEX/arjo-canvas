/* ARJO Canvas Rust core loader by A.R.J.
   Loads the Rust/WebAssembly flood-fill module (rust-core.wasm, built
   from rust/src/lib.rs) for large canvases. Purely an accelerator:
   every failure path resolves to null and core.js keeps using its
   JavaScript implementation, so the app is complete with or without
   WebAssembly. No network use beyond the same-origin module. */
(function (global) {
  "use strict";

  var instance = null;
  var readyPromise = null;

  function wrap(inst) {
    var ex = inst.exports;
    if (!ex || typeof ex.flood_fill !== "function" ||
        typeof ex.alloc_u8 !== "function" ||
        typeof ex.dealloc_u8 !== "function" || !ex.memory) {
      return null;
    }
    return {
      floodFill: function (pixels, width, height, startX, startY, fill, tolerance) {
        if (!Number.isInteger(width) || !Number.isInteger(height) ||
            width <= 0 || height <= 0 || !Number.isFinite(startX) ||
            !Number.isFinite(startY) || !fill) {
          throw new Error("Rust core rejected the fill.");
        }
        var len = width * height * 4;
        var ptr = ex.alloc_u8(len);
        if (!ptr) throw new Error("Rust core allocation failed.");
        try {
          new Uint8Array(ex.memory.buffer, ptr, len).set(pixels.subarray(0, len));
          var changed = ex.flood_fill(ptr, width, height,
            Math.floor(startX), Math.floor(startY),
            fill.r & 0xff, fill.g & 0xff, fill.b & 0xff, fill.a & 0xff,
            tolerance & 0xff);
          /* Validate before copying back: an impossible result must
             leave the caller's pixels untouched so the JavaScript
             fallback in core.js runs on the original buffer, not on a
             half-filled one. */
          if (changed === 0xffffffff || changed > width * height) {
            throw new Error("Rust core rejected the fill.");
          }
          pixels.set(new Uint8Array(ex.memory.buffer, ptr, len));
          return changed;
        } finally {
          ex.dealloc_u8(ptr, len);
        }
      }
    };
  }

  function instantiateFromBytes(bytes) {
    if (typeof WebAssembly === "undefined") return Promise.resolve(null);
    return WebAssembly.instantiate(bytes, {}).then(function (result) {
      instance = wrap(result.instance);
      return instance;
    }).catch(function () { return null; });
  }

  function ready() {
    if (instance) return Promise.resolve(instance);
    if (readyPromise) return readyPromise;
    if (typeof WebAssembly === "undefined" || typeof fetch !== "function" ||
        (typeof location !== "undefined" && location.protocol === "file:")) {
      return Promise.resolve(null);
    }
    readyPromise = fetch("rust-core.wasm")
      .then(function (response) {
        if (!response.ok) throw new Error("Rust core unavailable.");
        return response.arrayBuffer();
      })
      .then(instantiateFromBytes)
      .catch(function () { return null; });
    return readyPromise;
  }

  var api = { ready: ready, instantiateFromBytes: instantiateFromBytes };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ARJOCanvasRustCore = api;
})(typeof window !== "undefined" ? window : globalThis);
