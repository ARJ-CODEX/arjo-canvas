/* ARJO Canvas core logic by A.R.J.
   Pure, dependency-free functions shared by the Android and Windows apps
   and exercised directly by the automated test suite. No DOM access here. */
(function (global) {
  "use strict";

  var VERSION = "1.0.2";
  var MAX_LAYERS = 24;
  var MAX_PROJECTS = 60;
  var MAX_CANVAS_SIDE = 4096;
  var MIN_CANVAS_SIDE = 64;
  var MAX_NAME_LENGTH = 80;
  var MAX_IMPORT_BYTES = 25 * 1024 * 1024;
  var HISTORY_LIMIT = 30;
  var MAX_IMPORT_SIDE = 8192;
  var MAX_IMPORT_PIXELS = 33554432;
  var MAX_EXPORT_SIDE = 8192;
  /* Covers every built-in preset at 4x, including the poster preset. */
  var MAX_EXPORT_PIXELS = 36000000;
  /* Total layer pixels kept in memory; every built-in preset still
     allows the full 24 layers, only oversized stored canvases are capped. */
  var LAYER_PIXEL_BUDGET = 67108864;
  var HISTORY_MAX_BYTES = 48 * 1024 * 1024;
  var MAX_TIMESTAMP = 4102444800000; /* 2100-01-01 UTC */

  var TOOLS = ["pen", "marker", "airbrush", "eraser", "fill", "line",
    "rectangle", "ellipse", "triangle", "picker", "pan"];
  var SYMMETRY_MODES = ["none", "vertical", "horizontal", "quad", "radial"];
  var PAPER_COLORS = {
    black: "#101016",
    crimson: "#2a060d",
    parchment: "#e8dcc0",
    gold: "#241a05",
    transparent: "transparent"
  };
  var CANVAS_PRESETS = [
    { id: "square", label: "Square 1024 x 1024", width: 1024, height: 1024 },
    { id: "portrait", label: "Portrait 960 x 1280", width: 960, height: 1280 },
    { id: "landscape", label: "Landscape 1280 x 960", width: 1280, height: 960 },
    { id: "wide", label: "Wide 1600 x 900", width: 1600, height: 900 },
    { id: "poster", label: "Poster 1240 x 1754", width: 1240, height: 1754 },
    { id: "small", label: "Small 512 x 512", width: 512, height: 512 }
  ];
  var PALETTE = [
    "#d90429", "#ff3355", "#8f021c", "#d4af37", "#f0cd69", "#a8842a",
    "#101016", "#3a3a46", "#f5ead2", "#e8dcc0", "#1d6f5f", "#2e9e7b",
    "#14507a", "#2f8fd0", "#5b2a86", "#9b4dca", "#c25e10", "#e8912d",
    "#7a1f3d", "#d14d7e", "#4a6741", "#8fae6b", "#6b4a2a", "#b08954"
  ];
  /* Free tier is genuinely complete. Pro adds convenience extras only. */
  var PRO_FEATURES = ["radial-symmetry", "export-3x", "export-4x", "saved-palettes"];
  var FREE_EXPORT_SCALES = [0.5, 1, 2];
  var PRO_EXPORT_SCALES = [3, 4];

  function clamp(value, min, max) {
    var n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }
  function sanitizeTimestamp(value, fallback) {
    var n = typeof value === "number" ? value : NaN;
    if (!Number.isFinite(n) || n < 0 || n > MAX_TIMESTAMP) {
      return typeof fallback === "number" && Number.isFinite(fallback) ? fallback : Date.now();
    }
    return Math.round(n);
  }
  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }
  function sanitizeText(value, maxLength) {
    if (typeof value !== "string") return "";
    /* Strip control characters and angle brackets; text is only ever
       rendered with textContent, this is defence in depth. */
    var cleaned = value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
    return cleaned.slice(0, maxLength || MAX_NAME_LENGTH);
  }
  function sanitizeName(value, fallback) {
    var name = sanitizeText(value, MAX_NAME_LENGTH);
    return name || fallback || "Untitled artwork";
  }
  function isValidHexColor(value) {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
  }
  function normalizeHexColor(value, fallback) {
    return isValidHexColor(value) ? value.toLowerCase() : (fallback || "#d90429");
  }
  function hexToRgb(hex) {
    var c = normalizeHexColor(hex);
    return {
      r: parseInt(c.slice(1, 3), 16),
      g: parseInt(c.slice(3, 5), 16),
      b: parseInt(c.slice(5, 7), 16)
    };
  }
  function rgbToHex(r, g, b) {
    function part(n) {
      var s = Math.round(clamp(n, 0, 255)).toString(16);
      return s.length === 1 ? "0" + s : s;
    }
    return "#" + part(r) + part(g) + part(b);
  }
  function colorWithAlpha(hex, alpha) {
    var rgb = hexToRgb(hex);
    return "rgba(" + rgb.r + "," + rgb.g + "," + rgb.b + "," + clamp(alpha, 0, 1) + ")";
  }
  /* Relative luminance / contrast per WCAG 2.2. */
  function luminance(hex) {
    var rgb = hexToRgb(hex);
    function channel(v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
  }
  function contrastRatio(a, b) {
    var la = luminance(a), lb = luminance(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function validateCanvasSize(width, height) {
    var w = Math.round(Number(width)), h = Math.round(Number(height));
    if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
    if (w < MIN_CANVAS_SIDE || h < MIN_CANVAS_SIDE) return null;
    if (w > MAX_CANVAS_SIDE || h > MAX_CANVAS_SIDE) return null;
    if (w * h > 16777216) return null; /* 16 megapixel safety ceiling */
    return { width: w, height: h };
  }
  function presetById(id) {
    for (var i = 0; i < CANVAS_PRESETS.length; i += 1) {
      if (CANVAS_PRESETS[i].id === id) return CANVAS_PRESETS[i];
    }
    return CANVAS_PRESETS[0];
  }

  function maxLayersForCanvas(width, height) {
    var size = validateCanvasSize(width, height);
    if (!size) return 1;
    var byBudget = Math.floor(LAYER_PIXEL_BUDGET / (size.width * size.height));
    return Math.max(1, Math.min(MAX_LAYERS, byBudget));
  }
  var idCounter = 0;
  function makeId(prefix, now) {
    idCounter += 1;
    var stamp = (typeof now === "number" ? now : Date.now()).toString(36);
    var random = Math.floor(Math.random() * 0xffffffff).toString(36);
    return (prefix || "id") + "-" + stamp + "-" + idCounter.toString(36) + "-" + random;
  }
  function isValidId(value) {
    return typeof value === "string" && /^[a-zA-Z0-9-]{3,80}$/.test(value);
  }

  function createLayer(name, now) {
    return {
      id: makeId("layer", now),
      name: sanitizeName(name, "Layer"),
      visible: true,
      opacity: 1,
      data: null /* PNG data URL, filled by the renderer */
    };
  }
  function sanitizeLayer(raw, index) {
    if (!isPlainObject(raw)) return null;
    var data = null;
    if (typeof raw.data === "string" &&
        /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw.data) &&
        raw.data.length <= 12 * 1024 * 1024) {
      data = raw.data;
    }
    return {
      id: isValidId(raw.id) ? raw.id : makeId("layer"),
      name: sanitizeName(raw.name, "Layer " + ((index || 0) + 1)),
      visible: raw.visible !== false,
      opacity: clamp(raw.opacity === undefined ? 1 : raw.opacity, 0.05, 1),
      data: data
    };
  }
  function createProject(options, now) {
    var opts = isPlainObject(options) ? options : {};
    var size = validateCanvasSize(opts.width, opts.height) || { width: 1024, height: 1024 };
    var paper = Object.prototype.hasOwnProperty.call(PAPER_COLORS, opts.paper)
      ? opts.paper : "black";
    var stamp = typeof now === "number" ? now : Date.now();
    return {
      format: "arjo-canvas-project",
      version: 1,
      id: makeId("project", stamp),
      name: sanitizeName(opts.name, "Untitled artwork"),
      width: size.width,
      height: size.height,
      paper: paper,
      layers: [createLayer("Layer 1", stamp)],
      activeLayerId: null,
      createdAt: stamp,
      updatedAt: stamp
    };
  }
  /* Hostile-data boundary: anything read from storage or a file passes
     through here before the UI touches it. Returns null when unusable. */
  function sanitizeProject(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.format !== undefined && raw.format !== "arjo-canvas-project") return null;
    var size = validateCanvasSize(raw.width, raw.height);
    if (!size) return null;
    if (!Array.isArray(raw.layers) || raw.layers.length === 0) return null;
    var layers = [];
    var seen = {};
    for (var i = 0; i < raw.layers.length && layers.length < MAX_LAYERS; i += 1) {
      var layer = sanitizeLayer(raw.layers[i], i);
      if (!layer) continue;
      if (seen[layer.id]) layer.id = makeId("layer");
      seen[layer.id] = true;
      layers.push(layer);
    }
    if (layers.length === 0) return null;
    var active = layers[0].id;
    for (var j = 0; j < layers.length; j += 1) {
      if (layers[j].id === raw.activeLayerId) active = layers[j].id;
    }
    var created = sanitizeTimestamp(raw.createdAt);
    var updated = sanitizeTimestamp(raw.updatedAt, created);
    return {
      format: "arjo-canvas-project",
      version: 1,
      id: isValidId(raw.id) ? raw.id : makeId("project"),
      name: sanitizeName(raw.name, "Untitled artwork"),
      width: size.width,
      height: size.height,
      paper: Object.prototype.hasOwnProperty.call(PAPER_COLORS, raw.paper) ? raw.paper : "black",
      layers: layers,
      activeLayerId: active,
      thumb: (typeof raw.thumb === "string" &&
        /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw.thumb) &&
        raw.thumb.length <= 512 * 1024) ? raw.thumb : null,
      createdAt: created,
      updatedAt: updated
    };
  }
  function sanitizeProjectList(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    for (var i = 0; i < raw.length && out.length < MAX_PROJECTS; i += 1) {
      var project = sanitizeProject(raw[i]);
      if (!project || seen[project.id]) continue;
      seen[project.id] = true;
      out.push(project);
    }
    out.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    return out;
  }

  /* Layer list operations. Layers are stored bottom-first: index 0 is the
     bottom layer, the last index is the top layer. All functions return a
     new array and never mutate their input. */
  function addLayer(layers, name, now) {
    if (!Array.isArray(layers) || layers.length >= MAX_LAYERS) return null;
    var layer = createLayer(name || ("Layer " + (layers.length + 1)), now);
    return { layers: layers.concat([layer]), layer: layer };
  }
  function removeLayer(layers, id) {
    if (!Array.isArray(layers) || layers.length <= 1) return null;
    var next = layers.filter(function (l) { return l.id !== id; });
    return next.length === layers.length ? null : next;
  }
  function moveLayer(layers, id, direction) {
    if (!Array.isArray(layers)) return null;
    var index = -1;
    for (var i = 0; i < layers.length; i += 1) if (layers[i].id === id) index = i;
    var target = index + (direction > 0 ? 1 : -1);
    if (index < 0 || target < 0 || target >= layers.length) return null;
    var next = layers.slice();
    var moved = next.splice(index, 1)[0];
    next.splice(target, 0, moved);
    return next;
  }
  function duplicateLayer(layers, id, now) {
    if (!Array.isArray(layers) || layers.length >= MAX_LAYERS) return null;
    var index = -1;
    for (var i = 0; i < layers.length; i += 1) if (layers[i].id === id) index = i;
    if (index < 0) return null;
    var source = layers[index];
    var copy = {
      id: makeId("layer", now),
      name: sanitizeName(source.name + " copy", "Layer copy"),
      visible: source.visible,
      opacity: source.opacity,
      data: source.data
    };
    var next = layers.slice();
    next.splice(index + 1, 0, copy);
    return { layers: next, layer: copy };
  }
  /* Merge a layer into the one below it. Pixel compositing is done by the
     renderer; this returns the resulting list and the surviving layer. */
  function mergeLayerDown(layers, id) {
    if (!Array.isArray(layers)) return null;
    var index = -1;
    for (var i = 0; i < layers.length; i += 1) if (layers[i].id === id) index = i;
    if (index <= 0) return null;
    var next = layers.slice();
    var removed = next.splice(index, 1)[0];
    return { layers: next, survivor: next[index - 1], removed: removed };
  }

  /* Symmetry: map one drawing point to every mirrored copy. */
  function symmetryPoints(x, y, width, height, mode) {
    var points = [{ x: x, y: y }];
    if (mode === "vertical" || mode === "quad") points.push({ x: width - x, y: y });
    if (mode === "horizontal" || mode === "quad") points.push({ x: x, y: height - y });
    if (mode === "quad") points.push({ x: width - x, y: height - y });
    if (mode === "radial") {
      var cx = width / 2, cy = height / 2;
      var dx = x - cx, dy = y - cy;
      for (var k = 1; k < 8; k += 1) {
        var angle = (Math.PI / 4) * k;
        var cos = Math.cos(angle), sin = Math.sin(angle);
        points.push({ x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos });
      }
    }
    return points;
  }
  function isValidSymmetry(mode, isPro) {
    if (SYMMETRY_MODES.indexOf(mode) < 0) return false;
    if (mode === "radial" && !isPro) return false;
    return true;
  }

  /* Shape geometry, normalized so drag direction never matters. */
  function normalizeRect(x1, y1, x2, y2) {
    return {
      x: Math.min(x1, x2), y: Math.min(y1, y2),
      width: Math.abs(x2 - x1), height: Math.abs(y2 - y1)
    };
  }
  function trianglePoints(x1, y1, x2, y2) {
    var r = normalizeRect(x1, y1, x2, y2);
    return [
      { x: r.x + r.width / 2, y: r.y },
      { x: r.x + r.width, y: r.y + r.height },
      { x: r.x, y: r.y + r.height }
    ];
  }
  function fitRect(srcW, srcH, dstW, dstH) {
    var dims = [srcW, srcH, dstW, dstH].map(Number);
    if (dims.some(function (n) { return !Number.isFinite(n) || n <= 0; })) return null;
    var scale = Math.min(dstW / srcW, dstH / srcH);
    var width = Math.round(srcW * scale), height = Math.round(srcH * scale);
    return {
      x: Math.round((dstW - width) / 2), y: Math.round((dstH - height) / 2),
      width: width, height: height, scale: scale
    };
  }

  /* Flood fill over an RGBA pixel buffer (Uint8ClampedArray). Iterative
     scanline fill: no recursion, bounded work, tolerance aware. Returns
     the number of pixels changed. */
  /* Optional Rust/WebAssembly accelerator (rust-core.js). Registered by
     the app shell after the module loads; null means JavaScript only.
     The Rust implementation matches this reference exactly and every
     failure falls back to floodFillJs, so results never depend on
     WebAssembly support. */
  var rustFloodFill = null;
  function setRustCore(impl) {
    rustFloodFill = impl && typeof impl.floodFill === "function" ? impl.floodFill : null;
    return !!rustFloodFill;
  }
  function rustCoreActive() { return !!rustFloodFill; }
  function floodFill(pixels, width, height, startX, startY, fill, tolerance) {
    if (rustFloodFill && pixels && width * height >= 262144 &&
        pixels.length >= width * height * 4 && fill) {
      try {
        var tol = clamp(tolerance === undefined ? 32 : tolerance, 0, 255);
        var changed = rustFloodFill(pixels, width, height, startX, startY, fill, tol);
        if (Number.isInteger(changed) && changed >= 0 && changed <= width * height) {
          return changed;
        }
      } catch (ignore) { /* fall through to the JavaScript reference */ }
    }
    return floodFillJs(pixels, width, height, startX, startY, fill, tolerance);
  }
  function floodFillJs(pixels, width, height, startX, startY, fill, tolerance) {
    var sx = Math.floor(startX), sy = Math.floor(startY);
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return 0;
    if (!pixels || pixels.length < width * height * 4) return 0;
    var tol = clamp(tolerance === undefined ? 32 : tolerance, 0, 255);
    var startIndex = (sy * width + sx) * 4;
    var target = [pixels[startIndex], pixels[startIndex + 1],
      pixels[startIndex + 2], pixels[startIndex + 3]];
    if (target[0] === fill.r && target[1] === fill.g &&
        target[2] === fill.b && target[3] === fill.a) return 0;
    function matches(index) {
      return Math.abs(pixels[index] - target[0]) <= tol &&
        Math.abs(pixels[index + 1] - target[1]) <= tol &&
        Math.abs(pixels[index + 2] - target[2]) <= tol &&
        Math.abs(pixels[index + 3] - target[3]) <= tol;
    }
    var visited = new Uint8Array(width * height);
    var stack = [[sx, sy]];
    var changed = 0;
    while (stack.length > 0) {
      var seed = stack.pop();
      var y = seed[1];
      var x = seed[0];
      while (x >= 0 && !visited[y * width + x] && matches((y * width + x) * 4)) x -= 1;
      x += 1;
      var spanUp = false, spanDown = false;
      while (x < width && !visited[y * width + x] && matches((y * width + x) * 4)) {
        var index = (y * width + x) * 4;
        pixels[index] = fill.r; pixels[index + 1] = fill.g;
        pixels[index + 2] = fill.b; pixels[index + 3] = fill.a;
        visited[y * width + x] = 1;
        changed += 1;
        if (y > 0) {
          var up = !visited[(y - 1) * width + x] && matches(((y - 1) * width + x) * 4);
          if (up && !spanUp) { stack.push([x, y - 1]); spanUp = true; }
          else if (!up) spanUp = false;
        }
        if (y < height - 1) {
          var down = !visited[(y + 1) * width + x] && matches(((y + 1) * width + x) * 4);
          if (down && !spanDown) { stack.push([x, y + 1]); spanDown = true; }
          else if (!down) spanDown = false;
        }
        x += 1;
      }
    }
    return changed;
  }

  /* Undo/redo history of serialized snapshots, capped and clone-safe. */
  function createHistory(limit, maxBytes) {
    var cap = Math.max(2, Math.min(100, limit || HISTORY_LIMIT));
    var byteCap = Math.max(1024, maxBytes || HISTORY_MAX_BYTES);
    var entries = [], cursor = -1;
    function totalBytes() {
      return entries.reduce(function (sum, entry) {
        return sum + (typeof entry === "string" ? entry.length : 0);
      }, 0);
    }
    return {
      push: function (snapshot) {
        entries = entries.slice(0, cursor + 1);
        entries.push(snapshot);
        if (entries.length > cap) entries.splice(0, entries.length - cap);
        /* Large canvases serialize to megabytes per step; drop the oldest
           steps rather than exhausting memory. Always keep two entries so
           the latest action stays undoable. */
        while (entries.length > 2 && totalBytes() > byteCap) entries.shift();
        cursor = entries.length - 1;
        return entries.length;
      },
      undo: function () {
        if (cursor <= 0) return null;
        cursor -= 1;
        return entries[cursor];
      },
      redo: function () {
        if (cursor >= entries.length - 1) return null;
        cursor += 1;
        return entries[cursor];
      },
      canUndo: function () { return cursor > 0; },
      canRedo: function () { return cursor < entries.length - 1; },
      size: function () { return entries.length; },
      clear: function () { entries = []; cursor = -1; }
    };
  }

  function exportSize(width, height, scale, isPro) {
    var allowed = isPro ? FREE_EXPORT_SCALES.concat(PRO_EXPORT_SCALES) : FREE_EXPORT_SCALES;
    var s = Number(scale);
    var sourceW = Number(width), sourceH = Number(height);
    if (allowed.indexOf(s) < 0) return null;
    if (!Number.isFinite(sourceW) || !Number.isFinite(sourceH) ||
        sourceW <= 0 || sourceH <= 0) return null;
    var w = Math.max(1, Math.round(sourceW * s));
    var h = Math.max(1, Math.round(sourceH * s));
    if (w > MAX_EXPORT_SIDE || h > MAX_EXPORT_SIDE || w * h > MAX_EXPORT_PIXELS) return null;
    return { width: w, height: h, scale: s };
  }
  function validateImportDimensions(width, height) {
    var w = Number(width), h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return { ok: false, reason: "That image has no readable dimensions." };
    }
    if (w > MAX_IMPORT_SIDE || h > MAX_IMPORT_SIDE || w * h > MAX_IMPORT_PIXELS) {
      return { ok: false,
        reason: "That image is too large in pixels for this device. " +
          "Resize it to at most 8192 px per side and import it again." };
    }
    return { ok: true, reason: "" };
  }
  function exportFileName(projectName, format, scale) {
    var base = sanitizeName(projectName, "arjo-canvas")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "arjo-canvas";
    var ext = format === "jpeg" ? "jpg" : "png";
    var suffix = scale && scale !== 1 ? "-" + String(scale).replace(".", "_") + "x" : "";
    return base + suffix + "." + ext;
  }
  function validateImportFile(file) {
    if (!isPlainObject(file)) return { ok: false, reason: "No file was selected." };
    var type = typeof file.type === "string" ? file.type : "";
    if (["image/png", "image/jpeg", "image/webp", "image/gif"].indexOf(type) < 0) {
      return { ok: false, reason: "Only PNG, JPG, WebP, or GIF images can be imported." };
    }
    var size = Number(file.size);
    if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: "The selected file is empty." };
    if (size > MAX_IMPORT_BYTES) return { ok: false, reason: "Images larger than 25 MB cannot be imported." };
    return { ok: true, reason: "" };
  }

  /* Brush dynamics: pointer pressure (when the device reports it) scales
     size and flow; mouse and touch fall back to steady values. */
  function brushDynamics(tool, baseSize, baseOpacity, pressure) {
    var size = clamp(baseSize, 1, 200);
    var opacity = clamp(baseOpacity, 0.02, 1);
    var p = Number(pressure);
    var hasPressure = Number.isFinite(p) && p > 0;
    if (hasPressure) p = Math.min(1, p);
    var pressureFactor = hasPressure ? 0.55 + 0.45 * p : 1;
    if (tool === "marker") {
      return { size: size * 1.6 * (hasPressure ? 0.7 + 0.3 * p : 1),
        opacity: Math.min(opacity, 0.55) * pressureFactor, flow: 0.5 };
    }
    if (tool === "airbrush") {
      return { size: size * 2.4, opacity: opacity * 0.5 * pressureFactor, flow: 0.35 };
    }
    if (hasPressure && (tool === "pen" || tool === "eraser")) {
      return {
        size: Math.max(1, size * (0.35 + 0.65 * p)),
        opacity: clamp(opacity * (0.55 + 0.45 * p), 0.02, 1),
        flow: 1
      };
    }
    return { size: size, opacity: opacity, flow: 1 };
  }
  function smoothPoint(previous, current, factor) {
    var f = clamp(factor === undefined ? 0.45 : factor, 0, 1);
    if (!previous) return { x: current.x, y: current.y };
    return {
      x: previous.x + (current.x - previous.x) * f,
      y: previous.y + (current.y - previous.y) * f
    };
  }

  /* Pro entitlement architecture. License keys are issued by A.R.J after
     purchase through the official channel; the app only verifies the key
     format and checksum locally and stores the entitlement on the device.
     No payment is processed inside the app and no wallet is embedded. */
  var LICENSE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function licenseChecksum(body) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < body.length; i += 1) {
      hash ^= body.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    var out = "";
    for (var j = 0; j < 4; j += 1) {
      out += LICENSE_ALPHABET[(hash >> (j * 5)) % LICENSE_ALPHABET.length];
    }
    return out;
  }
  function normalizeLicenseKey(value) {
    if (typeof value !== "string") return "";
    return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  }
  function validateLicenseKey(value) {
    var compact = normalizeLicenseKey(value);
    if (compact.length !== 20 || compact.indexOf("ARJO") !== 0) {
      return { ok: false, reason: "Enter the full 20-character license key issued by A.R.J." };
    }
    var body = compact.slice(0, 16);
    var check = compact.slice(16);
    for (var i = 4; i < body.length; i += 1) {
      if (LICENSE_ALPHABET.indexOf(body[i]) < 0) {
        return { ok: false, reason: "The license key contains characters that are not used in ARJO Canvas keys." };
      }
    }
    if (licenseChecksum(body) !== check) {
      return { ok: false, reason: "This license key could not be verified. Check it and try again." };
    }
    return { ok: true, reason: "", key: compact };
  }
  function formatLicenseKey(compact) {
    var clean = normalizeLicenseKey(compact);
    var groups = [];
    for (var i = 0; i < clean.length; i += 4) groups.push(clean.slice(i, i + 4));
    return groups.join("-");
  }
  function sanitizeEntitlement(raw) {
    if (!isPlainObject(raw)) return { pro: false, key: null, activatedAt: null };
    var check = validateLicenseKey(raw.key);
    if (!check.ok) return { pro: false, key: null, activatedAt: null };
    return {
      pro: true,
      key: check.key,
      activatedAt: typeof raw.activatedAt === "number" &&
        Number.isFinite(raw.activatedAt) && raw.activatedAt >= 0 &&
        raw.activatedAt <= MAX_TIMESTAMP ? Math.round(raw.activatedAt) : null
    };
  }
  function hasEntitlement(entitlement, feature) {
    if (PRO_FEATURES.indexOf(feature) < 0) return true;
    return Boolean(entitlement && entitlement.pro);
  }

  function sanitizeSettings(raw) {
    var source = isPlainObject(raw) ? raw : {};
    return {
      tool: TOOLS.indexOf(source.tool) >= 0 ? source.tool : "pen",
      color: normalizeHexColor(source.color, "#d90429"),
      brushSize: Math.round(clamp(source.brushSize === undefined ? 14 : source.brushSize, 1, 200)),
      brushOpacity: clamp(source.brushOpacity === undefined ? 1 : source.brushOpacity, 0.05, 1),
      symmetry: SYMMETRY_MODES.indexOf(source.symmetry) >= 0 ? source.symmetry : "none",
      shapeFill: source.shapeFill === true,
      recentColors: Array.isArray(source.recentColors)
        ? source.recentColors.filter(isValidHexColor).slice(0, 12).map(function (c) { return c.toLowerCase(); })
        : [],
      savedPalette: Array.isArray(source.savedPalette)
        ? source.savedPalette.filter(isValidHexColor)
            .map(function (c) { return c.toLowerCase(); })
            .filter(function (c, i, all) { return all.indexOf(c) === i; }).slice(0, 24)
        : [],
      reducedMotion: source.reducedMotion === true
    };
  }

  var api = {
    VERSION: VERSION,
    MAX_LAYERS: MAX_LAYERS,
    MAX_PROJECTS: MAX_PROJECTS,
    MAX_IMPORT_BYTES: MAX_IMPORT_BYTES,
    MAX_IMPORT_SIDE: MAX_IMPORT_SIDE,
    MAX_EXPORT_PIXELS: MAX_EXPORT_PIXELS,
    HISTORY_LIMIT: HISTORY_LIMIT,
    TOOLS: TOOLS,
    SYMMETRY_MODES: SYMMETRY_MODES,
    PAPER_COLORS: PAPER_COLORS,
    CANVAS_PRESETS: CANVAS_PRESETS,
    PALETTE: PALETTE,
    PRO_FEATURES: PRO_FEATURES,
    FREE_EXPORT_SCALES: FREE_EXPORT_SCALES,
    PRO_EXPORT_SCALES: PRO_EXPORT_SCALES,
    clamp: clamp,
    sanitizeText: sanitizeText,
    sanitizeName: sanitizeName,
    isValidHexColor: isValidHexColor,
    normalizeHexColor: normalizeHexColor,
    hexToRgb: hexToRgb,
    rgbToHex: rgbToHex,
    colorWithAlpha: colorWithAlpha,
    contrastRatio: contrastRatio,
    validateCanvasSize: validateCanvasSize,
    maxLayersForCanvas: maxLayersForCanvas,
    sanitizeTimestamp: sanitizeTimestamp,
    presetById: presetById,
    makeId: makeId,
    isValidId: isValidId,
    createLayer: createLayer,
    sanitizeLayer: sanitizeLayer,
    createProject: createProject,
    sanitizeProject: sanitizeProject,
    sanitizeProjectList: sanitizeProjectList,
    addLayer: addLayer,
    removeLayer: removeLayer,
    moveLayer: moveLayer,
    duplicateLayer: duplicateLayer,
    mergeLayerDown: mergeLayerDown,
    symmetryPoints: symmetryPoints,
    isValidSymmetry: isValidSymmetry,
    normalizeRect: normalizeRect,
    trianglePoints: trianglePoints,
    fitRect: fitRect,
    floodFill: floodFill,
    floodFillJs: floodFillJs,
    setRustCore: setRustCore,
    rustCoreActive: rustCoreActive,
    createHistory: createHistory,
    exportSize: exportSize,
    exportFileName: exportFileName,
    validateImportFile: validateImportFile,
    validateImportDimensions: validateImportDimensions,
    brushDynamics: brushDynamics,
    smoothPoint: smoothPoint,
    validateLicenseKey: validateLicenseKey,
    formatLicenseKey: formatLicenseKey,
    sanitizeEntitlement: sanitizeEntitlement,
    hasEntitlement: hasEntitlement,
    sanitizeSettings: sanitizeSettings
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ARJOCanvasCore = api;
})(typeof window !== "undefined" ? window : globalThis);
