/* ARJO Canvas application by A.R.J.
   Offline drawing and design for Android and Windows. All artwork and
   settings stay on the device. Untrusted text is rendered with textContent
   only; stored data is validated through ARJOCanvasCore before use. */
(function () {
  "use strict";
  var Core = window.ARJOCanvasCore;
  var $ = function (id) { return document.getElementById(id); };

  var KEYS = {
    projects: "arjo-canvas.projects.v1",
    draft: "arjo-canvas.draft.v1",
    draftBackup: "arjo-canvas.draft-backup.v1",
    settings: "arjo-canvas.settings.v1",
    entitlement: "arjo-canvas.entitlement.v1",
    projectsCorrupt: "arjo-canvas.projects-corrupt.v1",
    draftCorrupt: "arjo-canvas.draft-corrupt.v1"
  };
  var corruptNotice = null;
  var TOOLS = [
    { id: "pen", label: "Pen", glyph: "\u270E", key: "b" },
    { id: "marker", label: "Marker", glyph: "\u25AC", key: "m" },
    { id: "airbrush", label: "Airbrush", glyph: "\u2726", key: "a" },
    { id: "eraser", label: "Eraser", glyph: "\u232B", key: "e" },
    { id: "fill", label: "Fill", glyph: "\u25D1", key: "g" },
    { id: "line", label: "Line", glyph: "\u2571", key: "l" },
    { id: "rectangle", label: "Rectangle", glyph: "\u25AD", key: "r" },
    { id: "ellipse", label: "Ellipse", glyph: "\u25EF", key: "o" },
    { id: "triangle", label: "Triangle", glyph: "\u25B3", key: "t" },
    { id: "picker", label: "Picker", glyph: "\u25CE", key: "i" },
    { id: "pan", label: "Pan", glyph: "\u2725", key: "h" }
  ];
  var SHAPE_TOOLS = ["line", "rectangle", "ellipse", "triangle"];

  /* ---------- Safe storage ---------- */
  function preserveCorrupt(corruptKey, raw) {
    /* Never silently destroy unreadable saved data: keep the raw copy under
       a separate key so a later save cannot overwrite the only copy. */
    try {
      if (!window.localStorage.getItem(corruptKey)) {
        window.localStorage.setItem(corruptKey, raw);
      }
    } catch (error) { /* storage already failing */ }
    corruptNotice = "Some saved data could not be read. A backup copy was kept " +
      "on this device; nothing readable was changed.";
  }
  function readJSON(key, corruptKey) {
    var raw = null;
    try {
      raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      if (raw && corruptKey) preserveCorrupt(corruptKey, raw);
      return null;
    }
  }
  function writeJSON(key, value) {
    /* Success only after a read-back proves the exact bytes landed;
       a write that silently did not stick must surface as a failure,
       never as a saved artwork or a kept recovery draft. */
    try {
      var serialized = JSON.stringify(value);
      window.localStorage.setItem(key, serialized);
      return window.localStorage.getItem(key) === serialized;
    } catch (error) { return false; }
  }
  function removeKey(key) {
    try {
      window.localStorage.removeItem(key);
      return window.localStorage.getItem(key) === null;
    } catch (error) { return false; }
  }

  /* ---------- State ---------- */
  var settings = Core.sanitizeSettings(readJSON(KEYS.settings));
  var entitlement = Core.sanitizeEntitlement(readJSON(KEYS.entitlement));
  var rawProjects = readJSON(KEYS.projects, KEYS.projectsCorrupt);
  var projects = Core.sanitizeProjectList(rawProjects);
  if (rawProjects !== null &&
      (!Array.isArray(rawProjects) || projects.length !== rawProjects.length)) {
    try {
      var rawProjectsText = window.localStorage.getItem(KEYS.projects);
      if (rawProjectsText) preserveCorrupt(KEYS.projectsCorrupt, rawProjectsText);
    } catch (error) { /* ignore */ }
  }
  var drafts = [];
  [[KEYS.draft], [KEYS.draftBackup]].forEach(function (pair) {
    var raw = readJSON(pair[0], KEYS.draftCorrupt);
    var parsed = Core.sanitizeProject(raw);
    if (raw !== null && !parsed) {
      try {
        var rawText = window.localStorage.getItem(pair[0]);
        if (rawText) preserveCorrupt(KEYS.draftCorrupt, rawText);
      } catch (error) { /* ignore */ }
    }
    if (parsed && !drafts.some(function (d) { return d.id === parsed.id; })) drafts.push(parsed);
  });
  var draftWarned = false;
  var current = null;               /* open project metadata */
  var layerCanvases = new Map();    /* layer id -> offscreen canvas */
  var unreadableLayers = new Set(); /* layer ids whose stored pixels failed to decode */
  var loadingProject = false; /* adopt/restore in flight: edits must not race it */
  /* Encoded layer pixels, cached per canvas object. Serializing for
     history/drafts re-encodes only layers whose pixels changed, which
     keeps long sessions with many layers interactive. */
  var layerDataCache = new Map();
  function invalidateLayerData(id) { layerDataCache.delete(id); }
  var history = Core.createHistory(Core.HISTORY_LIMIT);
  var dirty = false;
  var view = "gallery";
  var sheetReturnView = "gallery";
  var transform = { scale: 1, x: 0, y: 0 };
  var fitMode = true;
  var toastTimer = null;
  var draftTimer = null;
  var hintTimer = null;
  var confirmResolver = null;
  var lastFocused = null;

  var stage = $("stage"), stageInner = $("stage-inner");
  var canvas = $("canvas"), preview = $("canvas-preview");
  var ctx = canvas.getContext("2d");
  var previewCtx = preview.getContext("2d");

  /* ---------- Small helpers ---------- */
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function toast(message, kind, actionLabel, actionFn) {
    var node = $("toast");
    node.textContent = "";
    node.appendChild(document.createTextNode(message));
    if (actionLabel && actionFn) {
      var action = el("button", "toast-action", actionLabel);
      action.type = "button";
      action.addEventListener("click", function () {
        node.hidden = true;
        if (toastTimer) { window.clearTimeout(toastTimer); toastTimer = null; }
        actionFn();
      });
      node.appendChild(action);
    }
    node.className = "toast" + (kind ? " toast-" + kind : "");
    node.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { node.hidden = true; toastTimer = null; },
      actionLabel ? 9000 : 3400);
  }
  function formatDate(stamp) {
    var date = new Date(Core.sanitizeTimestamp(stamp, 0));
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" })
        .format(date);
    } catch (error) { return ""; }
  }
  function activeLayer() {
    if (!current) return null;
    for (var i = 0; i < current.layers.length; i += 1) {
      if (current.layers[i].id === current.activeLayerId) return current.layers[i];
    }
    return current.layers[current.layers.length - 1];
  }
  function persistSettings() { return writeJSON(KEYS.settings, settings); }
  function persistProjects() { return writeJSON(KEYS.projects, projects); }
  /* Reflect settings adopted from another tab without writing them back
     (writing would bounce storage events between tabs). */
  function syncSettingsUI() {
    document.querySelectorAll(".tool-btn").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === settings.tool));
    });
    var meta = TOOLS.find(function (t) { return t.id === settings.tool; });
    $("active-tool-label").textContent = meta ? meta.label : settings.tool;
    stage.style.cursor = settings.tool === "pan" ? "grab" : "crosshair";
    $("brush-size").value = settings.brushSize;
    $("brush-size-value").textContent = settings.brushSize + " px";
    $("brush-opacity").value = Math.round(settings.brushOpacity * 100);
    $("brush-opacity-value").textContent = Math.round(settings.brushOpacity * 100) + "%";
    $("color-input").value = settings.color;
    $("color-hex").textContent = settings.color;
    document.querySelectorAll(".swatch").forEach(function (swatch) {
      swatch.setAttribute("aria-pressed", String(swatch.dataset.color === settings.color));
    });
    $("symmetry-select").value =
      Core.isValidSymmetry(settings.symmetry, entitlement.pro) ? settings.symmetry : "none";
    $("shape-fill").checked = settings.shapeFill;
    $("reduced-motion").checked = settings.reducedMotion;
    document.body.classList.toggle("reduced-motion", settings.reducedMotion);
    renderRecentColors();
    renderSavedPalette();
    updateBrushPreview();
  }
  /* Multi-tab safety: another tab may have saved while this tab was open.
     Re-read the gallery before every mutation so this tab's stale in-memory
     list can never silently overwrite artworks saved elsewhere. */
  function refreshProjectsFromStorage() {
    var raw = readJSON(KEYS.projects, KEYS.projectsCorrupt);
    /* Unreadable/absent storage must never wipe a gallery this tab can see. */
    if (!Array.isArray(raw)) return projects;
    projects = Core.sanitizeProjectList(raw);
    return projects;
  }
  window.addEventListener("storage", function (event) {
    if (event.key === KEYS.projects) {
      var rawFromTab = readJSON(KEYS.projects, KEYS.projectsCorrupt);
      /* Unreadable/absent storage must never wipe a gallery this tab can
         see (same guard as refreshProjectsFromStorage). */
      if (!Array.isArray(rawFromTab)) return;
      projects = Core.sanitizeProjectList(rawFromTab);
      if (view === "gallery") renderGallery();
      toast("Your gallery was updated in another tab. The latest version is shown here.");
    } else if (event.key === KEYS.draft || event.key === KEYS.draftBackup) {
      if (!dirty) {
        drafts = [];
        [KEYS.draft, KEYS.draftBackup].forEach(function (key) {
          var parsed = Core.sanitizeProject(readJSON(key, KEYS.draftCorrupt));
          if (parsed && !drafts.some(function (d) { return d.id === parsed.id; })) drafts.push(parsed);
        });
        if (view === "gallery") renderGallery();
      } else {
        toast("A recovery draft changed in another tab. Save this artwork to keep both versions safe.", "error");
      }
    } else if (event.key === KEYS.entitlement) {
      entitlement = Core.sanitizeEntitlement(readJSON(KEYS.entitlement));
      if (!entitlement.pro && settings.symmetry === "radial") {
        settings.symmetry = "none";
        $("symmetry-select").value = "none";
        persistSettings();
      }
      renderPro();
      renderSavedPalette();
    } else if (event.key === KEYS.settings) {
      /* Another tab changed settings (including the saved palette).
         Adopt them instead of letting this tab's next brush change
         write its stale copy back over them. */
      settings = Core.sanitizeSettings(readJSON(KEYS.settings));
      syncSettingsUI();
    }
  });

  /* ---------- Confirm dialog (promise based, focus managed) ---------- */
  function askConfirm(title, text, yesLabel) {
    if (confirmResolver) { var previous = confirmResolver; confirmResolver = null; previous(false); }
    return new Promise(function (resolve) {
      confirmResolver = resolve;
      $("confirm-title").textContent = title;
      $("confirm-text").textContent = text;
      $("btn-confirm-yes").textContent = yesLabel || "Yes, continue";
      lastFocused = document.activeElement;
      $("confirm-dialog").hidden = false;
      $("btn-confirm-no").focus();
    });
  }
  function settleConfirm(answer) {
    $("confirm-dialog").hidden = true;
    if (lastFocused && lastFocused.focus) lastFocused.focus();
    if (confirmResolver) { var resolve = confirmResolver; confirmResolver = null; resolve(answer); }
  }
  $("btn-confirm-yes").addEventListener("click", function () { settleConfirm(true); });
  $("btn-confirm-no").addEventListener("click", function () { settleConfirm(false); });

  /* ---------- View navigation with browser/Android back ---------- */
  function showView(name, push) {
    ["gallery", "editor", "guide", "pro"].forEach(function (id) {
      $("view-" + id).hidden = id !== name;
    });
    view = name;
    if (push !== false) {
      try { window.history.pushState({ arjoView: name }, "", "#" + name); } catch (error) { /* file protocol */ }
    }
    if (name === "editor") window.requestAnimationFrame(function () { fitCanvas(); });
    if (name === "gallery") renderGallery();
  }
  function openSheet(name) {
    sheetReturnView = view === "guide" || view === "pro" ? sheetReturnView : view;
    showView(name);
  }
  function closeSheet() { showView(sheetReturnView || "gallery"); }
  async function leaveEditor() {
    if (!dirty) { showView("gallery"); return true; }
    var protectedByDraft = flushDraft();
    var leave = await askConfirm(
      "Leave without saving?",
      protectedByDraft
        ? "This artwork has unsaved changes. A recovery draft is kept on this device, " +
          "but saving to your gallery is safer."
        : "This artwork has unsaved changes and no recovery draft could be stored, " +
          "so leaving now will lose them. Save or export it first to keep it safe.",
      "Leave anyway");
    if (leave) { showView("gallery"); return true; }
    return false;
  }
  async function handleBack() {
    if (!$("confirm-dialog").hidden) { settleConfirm(false); return; }
    if (!$("export-dialog").hidden) { closeExport(); return; }
    if ($("inspector").classList.contains("open")) { closeInspector(); return; }
    if (view === "guide" || view === "pro") { closeSheet(); return; }
    if (view === "editor") { await leaveEditor(); return; }
  }
  window.addEventListener("popstate", function (event) {
    var target = event.state && event.state.arjoView;
    if (!target || target === view) return;
    if (view === "editor" && target === "gallery" && dirty) {
      /* Re-assert the editor entry until the user decides. */
      try { window.history.pushState({ arjoView: "editor" }, "", "#editor"); } catch (error) { /* ignore */ }
      leaveEditor();
      return;
    }
    showView(target, false);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") { handleBack(); return; }
    var target = event.target;
    var typing = target && (target.tagName === "INPUT" || target.tagName === "SELECT" ||
      target.tagName === "TEXTAREA");
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (view === "editor") saveProject();
      return;
    }
    if (typing || view !== "editor") return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault(); redo(); return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "[") { setBrushSize(settings.brushSize - 2); return; }
    if (event.key === "]") { setBrushSize(settings.brushSize + 2); return; }
    var key = event.key.toLowerCase();
    for (var i = 0; i < TOOLS.length; i += 1) {
      if (TOOLS[i].key === key) { setTool(TOOLS[i].id); return; }
    }
  });

  /* ---------- Gallery ---------- */
  function renderGallery() {
    var grid = $("project-grid");
    grid.textContent = "";
    $("gallery-empty").hidden = projects.length > 0;
    $("gallery-count").textContent = projects.length === 0 ? "" :
      projects.length + (projects.length === 1 ? " artwork" : " artworks") + " on this device";
    var draft = drafts[0] || null;
    $("draft-banner").hidden = !draft;
    if (draft) {
      $("draft-details").textContent =
        "\u201C" + draft.name + "\u201D \u00B7 " + draft.width + " x " + draft.height +
        " \u00B7 " + draft.layers.length + (draft.layers.length === 1 ? " layer" : " layers") +
        " \u00B7 " + formatDate(draft.updatedAt) +
        (drafts.length > 1 ? " \u00B7 One more recovered draft is waiting behind this one." : "");
      var draftThumb = $("draft-thumb");
      if (draft.thumb) { draftThumb.src = draft.thumb; draftThumb.hidden = false; }
      else { draftThumb.removeAttribute("src"); draftThumb.hidden = true; }
    }
    projects.forEach(function (project) {
      var card = el("article", "project-card");
      var thumbButton = el("button", "project-thumb");
      thumbButton.type = "button";
      thumbButton.setAttribute("aria-label", "Open " + project.name);
      if (project.thumb) {
        var img = document.createElement("img");
        img.src = project.thumb;
        img.alt = "";
        thumbButton.appendChild(img);
      }
      thumbButton.addEventListener("click", function () { openProject(project.id); });
      card.appendChild(thumbButton);
      var meta = el("div", "project-meta");
      meta.appendChild(el("h3", "", project.name));
      meta.appendChild(el("p", "", project.width + " x " + project.height + " · " +
        project.layers.length + (project.layers.length === 1 ? " layer" : " layers") +
        " · " + formatDate(project.updatedAt)));
      var actions = el("div", "project-actions");
      var open = el("button", "btn btn-primary btn-small", "Open");
      open.type = "button";
      open.addEventListener("click", function () { openProject(project.id); });
      var duplicate = el("button", "btn btn-ghost btn-small", "Duplicate");
      duplicate.type = "button";
      duplicate.addEventListener("click", function () { duplicateProject(project.id); });
      var remove = el("button", "btn btn-ghost btn-small btn-danger", "Delete");
      remove.type = "button";
      remove.addEventListener("click", function () { deleteProject(project.id); });
      actions.appendChild(open); actions.appendChild(duplicate); actions.appendChild(remove);
      meta.appendChild(actions);
      card.appendChild(meta);
      grid.appendChild(card);
    });
  }
  function duplicateProject(id) {
    refreshProjectsFromStorage();
    var source = projects.find(function (p) { return p.id === id; });
    if (!source) return;
    if (projects.length >= Core.MAX_PROJECTS) { toast("Gallery is full. Delete a project first."); return; }
    var copy = Core.sanitizeProject(JSON.parse(JSON.stringify(source)));
    copy.id = Core.makeId("project");
    copy.name = Core.sanitizeName(source.name + " copy");
    copy.createdAt = Date.now(); copy.updatedAt = Date.now();
    projects.unshift(copy);
    if (!persistProjects()) { projects.shift(); toast("Not enough device storage to duplicate."); return; }
    renderGallery();
    toast("Duplicated \"" + source.name + "\".");
  }
  async function deleteProject(id) {
    var project = projects.find(function (p) { return p.id === id; });
    if (!project) return;
    var yes = await askConfirm("Delete this artwork?",
      "\"" + project.name + "\" will be permanently deleted from this device. " +
      "Exported image files are not affected.", "Delete");
    if (!yes) return;
    refreshProjectsFromStorage();
    var fresh = projects.find(function (p) { return p.id === id; });
    if (!fresh) {
      /* Another tab already deleted it; do not offer an undo that would
         resurrect a copy that tab deliberately removed. */
      renderGallery();
      toast("That artwork was already deleted in another tab.");
      return;
    }
    project = fresh; /* undo restores the latest version, not a stale copy */
    var index = projects.findIndex(function (p) { return p.id === id; });
    var previousProjects = projects.slice();
    projects = projects.filter(function (p) { return p.id !== id; });
    if (!persistProjects()) {
      projects = previousProjects;
      renderGallery();
      toast("Deleting failed: device storage could not be updated. Nothing was deleted.", "error");
      return;
    }
    renderGallery();
    toast("Deleted \"" + project.name + "\".", null, "Undo delete", function () {
      /* Another tab may have saved meanwhile; never overwrite it, and
         never restore past the gallery cap. */
      refreshProjectsFromStorage();
      if (projects.some(function (p) { return p.id === project.id; })) { renderGallery(); return; }
      if (projects.length >= Core.MAX_PROJECTS) {
        toast("Undo failed: your gallery is full. Delete a project first.", "error");
        renderGallery();
        return;
      }
      var before = projects.slice();
      projects.splice(Math.min(Math.max(index, 0), projects.length), 0, project);
      if (!persistProjects()) {
        projects = before;
        toast("Undo failed: device storage is full.", "error");
      } else {
        toast("Restored \"" + project.name + "\".", "success");
      }
      renderGallery();
    });
  }

  /* ---------- Project lifecycle ---------- */
  function blankLayerCanvas(width, height) {
    var c = document.createElement("canvas");
    c.width = width; c.height = height;
    return c;
  }
  function loadLayerCanvas(project, layer) {
    return new Promise(function (resolve) {
      var c = blankLayerCanvas(project.width, project.height);
      if (!layer.data) { resolve(c); return; }
      var img = new Image();
      img.onload = function () {
        if (img.naturalWidth !== project.width || img.naturalHeight !== project.height) {
          /* Stored pixels that do not match the canvas would be cropped
             or padded silently, then re-saved that way. Treat them as
             unreadable so save/draft protection below keeps the
             original copy intact. */
          unreadableLayers.add(layer.id);
          resolve(c);
          return;
        }
        c.getContext("2d").drawImage(img, 0, 0);
        resolve(c);
      };
      img.onerror = function () { unreadableLayers.add(layer.id); resolve(c); };
      img.src = layer.data;
    });
  }
  function hasUnreadableLayers() {
    return !!current && current.layers.some(function (l) { return unreadableLayers.has(l.id); });
  }
  async function adoptProject(project, isDirty) {
    unreadableLayers = new Set();
    layerDataCache.clear();
    loadingProject = true;
    var generation = ++restoreGeneration;
    current = project;
    if (!current.activeLayerId) current.activeLayerId = current.layers[current.layers.length - 1].id;
    layerCanvases = new Map();
    for (var i = 0; i < current.layers.length; i += 1) {
      layerCanvases.set(current.layers[i].id, await loadLayerCanvas(current, current.layers[i]));
      if (generation !== restoreGeneration) return; /* newer load owns the flag */
    }
    loadingProject = false;
    canvas.width = current.width; canvas.height = current.height;
    preview.width = current.width; preview.height = current.height;
    stageInner.style.width = current.width + "px";
    stageInner.style.height = current.height + "px";
    $("project-name").value = current.name;
    history.clear();
    history.push(serializeProject());
    setDirty(Boolean(isDirty));
    fitMode = true;
    renderLayers();
    updateUndoButtons();
    composite();
    showView("editor");
    showHint();
    if (unreadableLayers.size > 0) {
      toast("Warning: " + unreadableLayers.size + " layer(s) could not be read and appear blank. " +
        "Saving and recovery drafts are paused for this artwork so the original " +
        "copy is not overwritten; export it, or delete/clear the blank layer to continue.", "error");
    }
  }
  function openProject(id) {
    refreshProjectsFromStorage(); /* never open (then re-save) a stale copy */
    var project = projects.find(function (p) { return p.id === id; });
    if (!project) { toast("That artwork could not be found."); return; }
    adoptProject(Core.sanitizeProject(JSON.parse(JSON.stringify(project))), false);
  }
  function serializeProject() {
    if (!current) return null;
    current.layers.forEach(function (layer) {
      var c = layerCanvases.get(layer.id);
      if (!c) return;
      var cached = layerDataCache.get(layer.id);
      if (cached && cached.canvas === c) {
        layer.data = cached.data;
      } else {
        layer.data = c.toDataURL("image/png");
        layerDataCache.set(layer.id, { canvas: c, data: layer.data });
      }
    });
    current.name = Core.sanitizeName($("project-name").value, current.name);
    return JSON.stringify(current);
  }
  function makeThumbnail() {
    flushComposite();
    var scale = Math.min(1, 360 / Math.max(current.width, current.height));
    var c = blankLayerCanvas(Math.max(1, Math.round(current.width * scale)),
      Math.max(1, Math.round(current.height * scale)));
    var cctx = c.getContext("2d");
    cctx.fillStyle = Core.PAPER_COLORS[current.paper] === "transparent"
      ? "#17101a" : Core.PAPER_COLORS[current.paper];
    cctx.fillRect(0, 0, c.width, c.height);
    cctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  }
  function saveProject() {
    if (!current) return false;
    if (loadingProject) {
      toast("This artwork is still loading. Wait a moment, then save again.", "error");
      return false;
    }
    if (hasUnreadableLayers()) {
      toast("Saving is paused: a layer could not be read and appears blank, and " +
        "saving would overwrite the original copy. Export the artwork, or " +
        "delete/clear the blank layer first.", "error");
      return false;
    }
    refreshProjectsFromStorage();
    var isNew = !projects.some(function (p) { return p.id === current.id; });
    if (isNew && projects.length >= Core.MAX_PROJECTS) {
      toast("Your gallery is full (" + Core.MAX_PROJECTS + " artworks). " +
        "Export this artwork, delete one you no longer need, then save again.", "error");
      return false;
    }
    var snapshot;
    try {
      current.updatedAt = Date.now();
      current.thumb = makeThumbnail();
      var rawSnapshot = JSON.parse(serializeProject());
      snapshot = Core.sanitizeProject(rawSnapshot);
      if (!snapshot) throw new Error("unreadable snapshot");
      /* Sanitizing drops oversized layer pixels; storing that copy would
         silently blank those layers behind a success toast. Refuse and
         keep the artwork open and dirty instead. */
      if (Core.snapshotPixelLoss(rawSnapshot, snapshot) > 0) {
        toast("Saving stopped: this artwork is too large for device storage " +
          "and saving it would blank a layer. Export it as PNG or JPG to keep it safe.", "error");
        return false;
      }
    } catch (error) {
      toast("Saving failed on this device. Your artwork is still open; " +
        "export it as PNG or JPG to keep it safe.", "error");
      return false;
    }
    var index = projects.findIndex(function (p) { return p.id === snapshot.id; });
    var previousProjects = projects.slice();
    if (index >= 0) projects[index] = snapshot; else projects.unshift(snapshot);
    projects = Core.sanitizeProjectList(projects);
    if (!projects.some(function (p) { return p.id === snapshot.id; }) ||
        !persistProjects()) {
      projects = previousProjects;
      toast("Saving failed: device storage is full. Export this artwork, then free some space.", "error");
      return false;
    }
    current = Core.sanitizeProject(JSON.parse(JSON.stringify(snapshot)));
    /* Re-read the recovery slots before clearing this artwork's draft so
       a draft another tab stored meanwhile is not erased by this tab's
       stale slot list. */
    refreshDraftsFromStorage(current.id);
    drafts = drafts.filter(function (d) { return d.id !== current.id; });
    var draftCleared = persistDrafts();
    setDirty(false);
    if (!draftCleared) {
      /* The gallery save is real, but a stale recovery draft may still be
         on the device; say so instead of hiding it behind success. */
      toast("Saved \"" + current.name + "\" to your gallery, but its old " +
        "recovery draft could not be cleared. If it reappears, discard it.", "error");
      return true;
    }
    toast("Saved \"" + current.name + "\" to your gallery.", "success");
    return true;
  }
  function setDirty(value) {
    dirty = value;
    $("dirty-dot").hidden = !value;
    if (value) scheduleDraft();
  }
  function persistDrafts() {
    /* Backup slot first, main slot second. When a new draft shifts the
       previous one from the main slot into the backup slot, the previous
       draft is confirmed in its new home before its old home is
       overwritten; a storage-full failure partway through can therefore
       never destroy the only copy of a surviving draft. A duplicate
       across both slots after a partial failure is harmless: loading
       de-duplicates by artwork id. */
    var okBackup = drafts[1] ? writeJSON(KEYS.draftBackup, drafts[1]) : removeKey(KEYS.draftBackup);
    var ok = drafts[0] ? writeJSON(KEYS.draft, drafts[0]) : removeKey(KEYS.draft);
    return ok && okBackup;
  }
  /* Re-read the recovery slots before writing: another tab may have stored
     or discarded a draft while this tab was editing, and writing this
     tab's stale slot list would silently erase that draft. Stored drafts
     for other artworks win; this artwork's slot is replaced by the fresh
     snapshot below. Unreadable storage keeps the in-memory list. */
  function refreshDraftsFromStorage(currentId) {
    var stored = [];
    var readable = true;
    [KEYS.draft, KEYS.draftBackup].forEach(function (key) {
      var rawText = null;
      try { rawText = window.localStorage.getItem(key); } catch (error) { readable = false; }
      if (!rawText) return;
      var parsed = Core.sanitizeProject(readJSON(key, KEYS.draftCorrupt));
      if (!parsed) { readable = false; return; }
      if (parsed.id !== currentId &&
          !stored.some(function (d) { return d.id === parsed.id; })) stored.push(parsed);
    });
    if (readable) drafts = stored;
    return readable;
  }
  function warnDraftOnce(message) {
    if (!draftWarned) { draftWarned = true; toast(message, "error"); }
  }
  /* Returns true only when a recovery draft for the open artwork is
     confirmed stored, so leave/exit warnings never claim protection
     that does not exist. */
  function writeDraft() {
    if (!current || !dirty) return false;
    if (loadingProject) return false; /* a settled edit will schedule a fresh draft */
    if (hasUnreadableLayers()) {
      warnDraftOnce("A layer could not be read, so no recovery draft was written: " +
        "it would replace the original copy with a blank layer. Export the " +
        "artwork, or delete/clear the blank layer.");
      return false;
    }
    var parsed;
    try {
      var snapshot = serializeProject();
      if (!snapshot) throw new Error("no snapshot");
      /* Cap before touching either slot: an over-quota draft attempt
         must never destroy the previous good draft, and the user must
         hear that this artwork is not auto-protected. */
      var draftSize = Core.validateDraftSize(snapshot.length);
      if (!draftSize.ok) { warnDraftOnce(draftSize.reason); return false; }
      var rawSnapshot = JSON.parse(snapshot);
      parsed = Core.sanitizeProject(rawSnapshot);
      if (!parsed) throw new Error("unreadable snapshot");
      if (Core.snapshotPixelLoss(rawSnapshot, parsed) > 0) {
        /* Never overwrite a good recovery draft with a blanked copy. */
        warnDraftOnce("This artwork is too large for a recovery draft, so it " +
          "cannot be auto-protected. Save or export it to keep it safe.");
        return false;
      }
    } catch (error) {
      warnDraftOnce("A recovery draft could not be prepared on this device. " +
        "Save or export this artwork now to keep it safe.");
      return false;
    }
    parsed.updatedAt = Date.now();
    /* The gallery thumbnail is stale for a draft and only eats quota. */
    parsed.thumb = null;
    refreshDraftsFromStorage(parsed.id);
    if (drafts.length >= 2) {
      /* Both recovery slots hold other artworks. Never silently overwrite
         one of them; tell the user this artwork needs a manual save. */
      warnDraftOnce("Two recovered drafts are already waiting, so this artwork cannot be " +
        "auto-protected. Save it to your gallery to keep it safe.");
      return false;
    }
    /* persistDrafts writes the backup slot first, so shifting the other
       artwork's draft there is confirmed before this draft takes the
       main slot; a storage failure cannot erase either copy. */
    drafts.unshift(parsed);
    if (!persistDrafts()) {
      drafts = drafts.filter(function (d) { return d.id !== parsed.id; });
      warnDraftOnce("Recovery draft could not be stored: device storage is full. " +
        "Save or export this artwork now, then free some space.");
      return false;
    }
    draftWarned = false; /* a later failure is a new episode: warn again */
    return true;
  }
  function scheduleDraft() {
    if (draftTimer) window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(function () {
      draftTimer = null;
      writeDraft();
    }, 700);
  }
  function flushDraft() {
    if (draftTimer) { window.clearTimeout(draftTimer); draftTimer = null; }
    return writeDraft();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flushDraft();
  });
  window.addEventListener("pagehide", flushDraft);

  /* ---------- History ---------- */
  function pushHistory() {
    var snapshot = serializeProject();
    if (snapshot) history.push(snapshot);
    updateUndoButtons();
  }
  var restoreGeneration = 0;
  async function restoreSnapshot(snapshot) {
    var project = Core.sanitizeProject(JSON.parse(snapshot));
    if (!project) return;
    /* Rapid undo/redo: only the latest restore may land, otherwise an
       older snapshot finishing last would silently win. */
    var generation = ++restoreGeneration;
    var keepDirty = dirty;
    /* unreadableLayers is deliberately not reset here: undoing back to a
       snapshot whose blank layer re-encodes cleanly must not re-enable
       saving over the original unreadable copy. hasUnreadableLayers
       only counts ids still present in the layer list. */
    loadingProject = true;
    current = project;
    layerCanvases = new Map();
    for (var i = 0; i < current.layers.length; i += 1) {
      layerCanvases.set(current.layers[i].id, await loadLayerCanvas(current, current.layers[i]));
      if (generation !== restoreGeneration) return; /* newer restore owns the flag */
    }
    loadingProject = false;
    $("project-name").value = current.name;
    renderLayers();
    composite();
    updateUndoButtons();
    setDirty(true);
    if (!keepDirty) setDirty(true);
  }
  function undo() {
    var snapshot = history.undo();
    if (snapshot) restoreSnapshot(snapshot);
    updateUndoButtons();
  }
  function redo() {
    var snapshot = history.redo();
    if (snapshot) restoreSnapshot(snapshot);
    updateUndoButtons();
  }
  function updateUndoButtons() {
    $("btn-undo").disabled = !history.canUndo();
    $("btn-redo").disabled = !history.canRedo();
  }

  /* ---------- Compositing and transform ---------- */
  var compositeFrame = null;
  function composite() {
    if (!current || compositeFrame !== null) return;
    compositeFrame = window.requestAnimationFrame(function () {
      compositeFrame = null;
      compositeNow();
    });
  }
  function flushComposite() {
    if (compositeFrame !== null) {
      window.cancelAnimationFrame(compositeFrame);
      compositeFrame = null;
    }
    compositeNow();
  }
  function compositeNow() {
    if (!current) return;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, current.width, current.height);
    var paper = Core.PAPER_COLORS[current.paper];
    if (paper !== "transparent") {
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, current.width, current.height);
    }
    current.layers.forEach(function (layer) {
      if (!layer.visible) return;
      var c = layerCanvases.get(layer.id);
      if (!c) return;
      ctx.globalAlpha = layer.opacity;
      ctx.drawImage(c, 0, 0);
    });
    ctx.restore();
  }
  function applyTransform() {
    stageInner.style.transform =
      "translate(" + transform.x + "px," + transform.y + "px) scale(" + transform.scale + ")";
    $("btn-zoom-fit").textContent = Math.round(transform.scale * 100) + "%";
  }
  function fitCanvas() {
    if (!current) return;
    var rect = stage.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    var scale = Math.min(rect.width / current.width, rect.height / current.height) * 0.94;
    transform.scale = Core.clamp(scale, 0.02, 8);
    transform.x = (rect.width - current.width * transform.scale) / 2;
    transform.y = (rect.height - current.height * transform.scale) / 2;
    fitMode = true;
    applyTransform();
  }
  function zoomBy(factor, centerX, centerY) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    var rect = stage.getBoundingClientRect();
    var cx = centerX === undefined ? rect.width / 2 : centerX;
    var cy = centerY === undefined ? rect.height / 2 : centerY;
    var next = Core.clamp(transform.scale * factor, 0.02, 12);
    var ratio = next / transform.scale;
    transform.x = cx - (cx - transform.x) * ratio;
    transform.y = cy - (cy - transform.y) * ratio;
    transform.scale = next;
    fitMode = false;
    applyTransform();
  }
  if (window.ResizeObserver) {
    new ResizeObserver(function () { if (view === "editor" && fitMode) fitCanvas(); }).observe(stage);
  }
  function showHint() {
    var hint = $("stage-hint");
    hint.classList.remove("faded");
    if (hintTimer) window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(function () { hint.classList.add("faded"); hintTimer = null; }, 4200);
  }

  /* ---------- Tools and brush settings ---------- */
  function setTool(tool) {
    if (Core.TOOLS.indexOf(tool) < 0) return;
    settings.tool = tool;
    persistSettings();
    document.querySelectorAll(".tool-btn").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
    });
    var meta = TOOLS.find(function (t) { return t.id === tool; });
    $("active-tool-label").textContent = meta ? meta.label : tool;
    stage.style.cursor = tool === "pan" ? "grab" : "crosshair";
    updateBrushPreview();
  }
  function setBrushSize(size) {
    settings.brushSize = Math.round(Core.clamp(size, 1, 200));
    $("brush-size").value = settings.brushSize;
    $("brush-size-value").textContent = settings.brushSize + " px";
    persistSettings();
    updateBrushPreview();
  }
  function setBrushOpacity(percent) {
    settings.brushOpacity = Core.clamp(percent / 100, 0.05, 1);
    $("brush-opacity").value = Math.round(settings.brushOpacity * 100);
    $("brush-opacity-value").textContent = Math.round(settings.brushOpacity * 100) + "%";
    persistSettings();
    updateBrushPreview();
  }
  function updateBrushPreview() {
    var dynamics = Core.brushDynamics(settings.tool, settings.brushSize, settings.brushOpacity, 0);
    var size = Math.max(4, Math.min(44, dynamics.size));
    var node = $("brush-preview");
    node.style.width = size + "px";
    node.style.height = size + "px";
    node.style.background = settings.tool === "eraser"
      ? "repeating-conic-gradient(#4a2432 0% 25%, #201422 0% 50%) 0 0 / 10px 10px"
      : Core.colorWithAlpha(settings.color, dynamics.opacity);
  }
  function setColor(color, remember) {
    settings.color = Core.normalizeHexColor(color, settings.color);
    $("color-input").value = settings.color;
    $("color-hex").textContent = settings.color;
    document.querySelectorAll(".swatch").forEach(function (swatch) {
      swatch.setAttribute("aria-pressed", String(swatch.dataset.color === settings.color));
    });
    if (remember) {
      settings.recentColors = [settings.color].concat(
        settings.recentColors.filter(function (c) { return c !== settings.color; })).slice(0, 12);
      renderRecentColors();
    }
    persistSettings();
    updateBrushPreview();
  }
  function renderPalette() {
    var palette = $("palette");
    palette.textContent = "";
    Core.PALETTE.forEach(function (color) {
      var swatch = el("button", "swatch");
      swatch.type = "button";
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.setAttribute("aria-label", "Use color " + color);
      swatch.setAttribute("aria-pressed", String(color === settings.color));
      swatch.addEventListener("click", function () { setColor(color, true); });
      palette.appendChild(swatch);
    });
  }
  function renderRecentColors() {
    var holder = $("recent-colors");
    holder.textContent = "";
    if (settings.recentColors.length === 0) {
      holder.appendChild(el("span", "muted small", "Colors you use will appear here."));
      return;
    }
    settings.recentColors.forEach(function (color) {
      var swatch = el("button", "swatch");
      swatch.type = "button";
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.setAttribute("aria-label", "Use recent color " + color);
      swatch.setAttribute("aria-pressed", String(color === settings.color));
      swatch.addEventListener("click", function () { setColor(color, false); });
      holder.appendChild(swatch);
    });
  }
  function renderSavedPalette() {
    var holder = $("saved-palette");
    holder.textContent = "";
    if (!settings.savedPalette.length) {
      holder.appendChild(el("span", "muted small",
        entitlement.pro ? "No saved colors yet. Add the current color below."
          : "Saved palettes are part of Pro. Recent colors above stay free."));
      return;
    }
    settings.savedPalette.forEach(function (color) {
      var item = el("span", "saved-item");
      var swatch = el("button", "swatch");
      swatch.type = "button";
      swatch.dataset.color = color;
      swatch.style.background = color;
      swatch.setAttribute("aria-label", "Use saved color " + color);
      swatch.setAttribute("aria-pressed", String(color === settings.color));
      swatch.addEventListener("click", function () { setColor(color, false); renderSavedPalette(); });
      var remove = el("button", "saved-remove", "\u00D7");
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove saved color " + color);
      remove.addEventListener("click", function () {
        settings.savedPalette = settings.savedPalette.filter(function (c) { return c !== color; });
        var removedStored = persistSettings(); renderSavedPalette();
        toast(removedStored ? "Removed " + color + " from your saved palette."
          : "That color could not be removed from storage; it may reappear next time.",
          removedStored ? null : "error");
      });
      item.appendChild(swatch); item.appendChild(remove);
      holder.appendChild(item);
    });
  }
  function renderTools() {
    var list = $("tool-list");
    list.textContent = "";
    TOOLS.forEach(function (tool) {
      var button = el("button", "tool-btn");
      button.type = "button";
      button.dataset.tool = tool.id;
      button.setAttribute("aria-pressed", String(settings.tool === tool.id));
      button.setAttribute("aria-label", tool.label + " tool");
      button.title = tool.label + " (" + tool.key.toUpperCase() + ")";
      button.appendChild(el("span", "tool-glyph", tool.glyph));
      button.appendChild(el("span", "", tool.label));
      button.addEventListener("click", function () { setTool(tool.id); });
      list.appendChild(button);
    });
  }

  /* ---------- Layers UI ---------- */
  function renderLayers() {
    var list = $("layer-list");
    list.textContent = "";
    if (!current) return;
    /* Display top layer first. */
    current.layers.slice().reverse().forEach(function (layer) {
      var row = el("div", "layer-row" + (layer.id === current.activeLayerId ? " active" : ""));
      var top = el("div", "layer-top");
      var select = el("button", "layer-select", layer.name);
      select.type = "button";
      select.setAttribute("aria-label", "Select layer " + layer.name);
      select.setAttribute("aria-pressed", String(layer.id === current.activeLayerId));
      select.addEventListener("click", function () {
        if (loadingProject) return;
        current.activeLayerId = layer.id;
        renderLayers();
      });
      var visibility = el("button", "btn btn-ghost btn-icon", layer.visible ? "\u25C9" : "\u25CB");
      visibility.type = "button";
      visibility.setAttribute("aria-label", (layer.visible ? "Hide" : "Show") + " layer " + layer.name);
      visibility.addEventListener("click", function () {
        if (loadingProject) return;
        layer.visible = !layer.visible;
        /* A history step like every other layer action: without one,
           undoing the previous stroke would silently revert the
           visibility change too, and redo would not bring it back. */
        composite(); renderLayers(); markChanged(true);
      });
      top.appendChild(select); top.appendChild(visibility);
      row.appendChild(top);

      var opacityRow = el("label", "layer-opacity", "Opacity");
      var opacity = document.createElement("input");
      opacity.type = "range"; opacity.min = "5"; opacity.max = "100";
      opacity.value = Math.round(layer.opacity * 100);
      opacity.setAttribute("aria-label", "Opacity of layer " + layer.name);
      opacity.addEventListener("input", function () {
        if (loadingProject) return;
        layer.opacity = Core.clamp(Number(opacity.value) / 100, 0.05, 1);
        composite();
      });
      opacity.addEventListener("change", function () {
        if (!loadingProject) markChanged(true);
      });
      opacityRow.appendChild(opacity);
      row.appendChild(opacityRow);

      var actions = el("div", "layer-actions");
      function actionButton(label, aria, handler) {
        var button = el("button", "btn btn-ghost", label);
        button.type = "button";
        button.setAttribute("aria-label", aria + " " + layer.name);
        button.addEventListener("click", handler);
        return button;
      }
      actions.appendChild(actionButton("\u2191 Up", "Move layer up", function () { moveLayerUI(layer.id, 1); }));
      actions.appendChild(actionButton("\u2193 Down", "Move layer down", function () { moveLayerUI(layer.id, -1); }));
      actions.appendChild(actionButton("Copy", "Duplicate layer", function () { duplicateLayerUI(layer.id); }));
      actions.appendChild(actionButton("Merge", "Merge layer down", function () { mergeLayerUI(layer.id); }));
      actions.appendChild(actionButton("Delete", "Delete layer", function () { deleteLayerUI(layer.id); }));
      row.appendChild(actions);
      list.appendChild(row);
    });
    $("btn-add-layer").disabled =
      current.layers.length >= Core.maxLayersForCanvas(current.width, current.height);
  }
  function markChanged(withHistory) {
    setDirty(true);
    if (withHistory) pushHistory();
  }
  function layerLimit() {
    return current ? Core.maxLayersForCanvas(current.width, current.height) : Core.MAX_LAYERS;
  }
  function layerLimitMessage() {
    return "Layer limit reached (" + layerLimit() + " for a " + current.width + " x " +
      current.height + " canvas) so drawing stays smooth and memory stays safe.";
  }
  function addLayerUI() {
    if (loadingProject) return;
    if (current.layers.length >= layerLimit()) { toast(layerLimitMessage()); return; }
    var result = Core.addLayer(current.layers);
    if (!result) { toast(layerLimitMessage()); return; }
    current.layers = result.layers;
    layerCanvases.set(result.layer.id, blankLayerCanvas(current.width, current.height));
    current.activeLayerId = result.layer.id;
    renderLayers(); composite(); markChanged(true);
  }
  function moveLayerUI(id, direction) {
    if (loadingProject) return;
    var next = Core.moveLayer(current.layers, id, direction);
    if (!next) { toast(direction > 0 ? "That layer is already on top." : "That layer is already at the bottom."); return; }
    current.layers = next;
    renderLayers(); composite(); markChanged(true);
  }
  function duplicateLayerUI(id) {
    if (loadingProject) return;
    if (current.layers.length >= layerLimit()) { toast(layerLimitMessage()); return; }
    var result = Core.duplicateLayer(current.layers, id);
    if (!result) { toast(layerLimitMessage()); return; }
    current.layers = result.layers;
    var copy = blankLayerCanvas(current.width, current.height);
    var source = layerCanvases.get(id);
    if (source) copy.getContext("2d").drawImage(source, 0, 0);
    layerCanvases.set(result.layer.id, copy);
    current.activeLayerId = result.layer.id;
    renderLayers(); composite(); markChanged(true);
  }
  async function mergeLayerUI(id) {
    if (loadingProject) return;
    var removed = current.layers.find(function (l) { return l.id === id; });
    var result = Core.mergeLayerDown(current.layers, id);
    if (!result) { toast("The bottom layer cannot be merged down. Add a layer below it first."); return; }
    if (removed && !removed.visible) {
      /* Merging a hidden layer discards its pixels to keep the picture
         unchanged; never do that silently. */
      var discardHidden = await askConfirm("Merge a hidden layer?",
        "\"" + removed.name + "\" is hidden. Merging it down will discard its " +
        "artwork so the picture stays as it looks now. You can undo this.",
        "Merge and discard");
      if (!discardHidden) return;
      if (loadingProject || !current.layers.some(function (l) { return l.id === id; })) return;
      result = Core.mergeLayerDown(current.layers, id);
      if (!result) return;
      removed = current.layers.find(function (l) { return l.id === id; });
    }
    var survivorCanvas = layerCanvases.get(result.survivor.id);
    var removedCanvas = layerCanvases.get(id);
    if (survivorCanvas && removedCanvas && removed && removed.visible) {
      var sctx = survivorCanvas.getContext("2d");
      if (result.survivor.opacity < 1) {
        /* Bake the survivor's opacity into its pixels first. Otherwise
           the merged layer would dim the upper artwork by the survivor's
           opacity as well, changing the picture. Source-over alpha
           compositing is associative, so this preserves the result. */
        sctx.save();
        sctx.globalCompositeOperation = "destination-in";
        sctx.fillStyle = "rgba(0,0,0," + result.survivor.opacity + ")";
        sctx.fillRect(0, 0, current.width, current.height);
        sctx.restore();
        result.survivor.opacity = 1;
      }
      sctx.save();
      sctx.globalAlpha = removed.opacity;
      sctx.drawImage(removedCanvas, 0, 0);
      sctx.restore();
      invalidateLayerData(result.survivor.id);
    }
    /* A visible layer merged into a hidden one must not vanish. */
    result.survivor.visible = result.survivor.visible || Boolean(removed && removed.visible);
    if (removed && !removed.visible) unreadableLayers.delete(id);
    current.layers = result.layers;
    layerCanvases.delete(id);
    current.activeLayerId = result.survivor.id;
    renderLayers(); composite(); markChanged(true);
    toast("Merged into \"" + result.survivor.name + "\".");
  }
  async function deleteLayerUI(id) {
    if (loadingProject) return;
    if (current.layers.length <= 1) { toast("An artwork needs at least one layer."); return; }
    var layer = current.layers.find(function (l) { return l.id === id; });
    var yes = await askConfirm("Delete this layer?",
      "\"" + (layer ? layer.name : "Layer") + "\" and its artwork will be removed. " +
      "You can undo this.", "Delete layer");
    if (!yes) return;
    var next = Core.removeLayer(current.layers, id);
    if (!next) return;
    current.layers = next;
    layerCanvases.delete(id);
    invalidateLayerData(id);
    unreadableLayers.delete(id);
    if (current.activeLayerId === id) current.activeLayerId = next[next.length - 1].id;
    renderLayers(); composite(); markChanged(true);
  }

  /* ---------- Drawing ---------- */
  var pointers = new Map();
  var stroke = null;      /* {tool, last:{x,y}, smoothed, start} */
  var pinch = null;       /* {distance, centerX, centerY} */
  var airbrushFrame = null;

  function canvasPoint(event) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: (event.clientX - rect.left) / rect.width * current.width,
      y: (event.clientY - rect.top) / rect.height * current.height
    };
  }
  function symmetryMode() {
    return Core.isValidSymmetry(settings.symmetry, entitlement.pro) ? settings.symmetry : "none";
  }
  function strokeSegment(from, to, pressure) {
    var layer = activeLayer();
    var target = layerCanvases.get(layer.id);
    if (!target) return;
    var tctx = target.getContext("2d");
    var dynamics = Core.brushDynamics(settings.tool, settings.brushSize, settings.brushOpacity, pressure);
    var mode = symmetryMode();
    var fromPoints = Core.symmetryPoints(from.x, from.y, current.width, current.height, mode);
    var toPoints = Core.symmetryPoints(to.x, to.y, current.width, current.height, mode);
    tctx.save();
    tctx.lineCap = settings.tool === "marker" ? "square" : "round";
    tctx.lineJoin = "round";
    tctx.lineWidth = dynamics.size;
    if (settings.tool === "eraser") {
      tctx.globalCompositeOperation = "destination-out";
      tctx.strokeStyle = "rgba(0,0,0,1)";
      tctx.globalAlpha = dynamics.opacity;
    } else {
      tctx.globalCompositeOperation = "source-over";
      tctx.strokeStyle = settings.color;
      tctx.globalAlpha = dynamics.opacity;
    }
    for (var i = 0; i < fromPoints.length; i += 1) {
      tctx.beginPath();
      tctx.moveTo(fromPoints[i].x, fromPoints[i].y);
      tctx.lineTo(toPoints[i].x, toPoints[i].y);
      tctx.stroke();
    }
    tctx.restore();
    invalidateLayerData(layer.id);
    composite();
  }
  function spray(point) {
    var layer = activeLayer();
    var target = layerCanvases.get(layer.id);
    if (!target) return;
    var tctx = target.getContext("2d");
    var dynamics = Core.brushDynamics("airbrush", settings.brushSize, settings.brushOpacity, 0);
    var radius = dynamics.size / 2;
    var mode = symmetryMode();
    var centers = Core.symmetryPoints(point.x, point.y, current.width, current.height, mode);
    tctx.save();
    tctx.fillStyle = settings.color;
    centers.forEach(function (center) {
      for (var i = 0; i < 42; i += 1) {
        var angle = Math.random() * Math.PI * 2;
        var distance = radius * Math.sqrt(Math.random());
        var dot = 1 + Math.random() * 2.2;
        tctx.globalAlpha = dynamics.opacity * (1 - distance / (radius + 1)) * 0.8;
        tctx.beginPath();
        tctx.arc(center.x + Math.cos(angle) * distance,
          center.y + Math.sin(angle) * distance, dot, 0, Math.PI * 2);
        tctx.fill();
      }
    });
    tctx.restore();
    invalidateLayerData(layer.id);
    composite();
  }
  function stopAirbrushLoop() {
    if (airbrushFrame !== null) { window.cancelAnimationFrame(airbrushFrame); airbrushFrame = null; }
  }
  function airbrushLoop() {
    if (!stroke || stroke.tool !== "airbrush") { airbrushFrame = null; return; }
    spray(stroke.last);
    airbrushFrame = window.requestAnimationFrame(airbrushLoop);
  }
  function drawShape(targetCtx, tool, from, to, commit) {
    var dynamics = Core.brushDynamics("pen", settings.brushSize, settings.brushOpacity, 0);
    var mode = symmetryMode();
    var fromPoints = Core.symmetryPoints(from.x, from.y, current.width, current.height, mode);
    var toPoints = Core.symmetryPoints(to.x, to.y, current.width, current.height, mode);
    targetCtx.save();
    targetCtx.lineWidth = Math.max(1, dynamics.size);
    targetCtx.lineCap = "round";
    targetCtx.lineJoin = "round";
    targetCtx.strokeStyle = settings.color;
    targetCtx.fillStyle = settings.color;
    targetCtx.globalAlpha = dynamics.opacity;
    for (var i = 0; i < fromPoints.length; i += 1) {
      var a = fromPoints[i], b = toPoints[i];
      var rect = Core.normalizeRect(a.x, a.y, b.x, b.y);
      targetCtx.beginPath();
      if (tool === "line") {
        targetCtx.moveTo(a.x, a.y); targetCtx.lineTo(b.x, b.y); targetCtx.stroke();
      } else if (tool === "rectangle") {
        if (settings.shapeFill) targetCtx.fillRect(rect.x, rect.y, rect.width, rect.height);
        else targetCtx.strokeRect(rect.x, rect.y, rect.width, rect.height);
      } else if (tool === "ellipse") {
        targetCtx.ellipse(rect.x + rect.width / 2, rect.y + rect.height / 2,
          Math.max(0.5, rect.width / 2), Math.max(0.5, rect.height / 2), 0, 0, Math.PI * 2);
        if (settings.shapeFill) targetCtx.fill(); else targetCtx.stroke();
      } else if (tool === "triangle") {
        var points = Core.trianglePoints(a.x, a.y, b.x, b.y);
        targetCtx.moveTo(points[0].x, points[0].y);
        targetCtx.lineTo(points[1].x, points[1].y);
        targetCtx.lineTo(points[2].x, points[2].y);
        targetCtx.closePath();
        if (settings.shapeFill) targetCtx.fill(); else targetCtx.stroke();
      }
    }
    targetCtx.restore();
    if (commit) composite();
  }
  function floodFillAt(point) {
    var layer = activeLayer();
    var target = layerCanvases.get(layer.id);
    if (!target) return;
    var tctx = target.getContext("2d");
    var image = tctx.getImageData(0, 0, current.width, current.height);
    var rgb = Core.hexToRgb(settings.color);
    var changed = Core.floodFill(image.data, current.width, current.height,
      point.x, point.y,
      { r: rgb.r, g: rgb.g, b: rgb.b, a: Math.round(settings.brushOpacity * 255) }, 40);
    if (changed > 0) {
      tctx.putImageData(image, 0, 0);
      invalidateLayerData(layer.id);
      composite();
      markChanged(true);
    } else {
      toast("That area already has this color.");
    }
  }
  function pickColor(point) {
    var x = Math.floor(Core.clamp(point.x, 0, current.width - 1));
    var y = Math.floor(Core.clamp(point.y, 0, current.height - 1));
    flushComposite();
    var pixel = ctx.getImageData(x, y, 1, 1).data;
    if (pixel[3] === 0) { toast("That point is transparent; there is no color to pick."); return; }
    setColor(Core.rgbToHex(pixel[0], pixel[1], pixel[2]), true);
    toast("Picked color " + settings.color + ".");
  }
  function beginStroke(event) {
    var point = canvasPoint(event);
    var tool = settings.tool;
    if (tool === "picker") { pickColor(point); return; }
    if (tool === "fill") { floodFillAt(point); return; }
    stroke = { tool: tool, start: point, last: point, smoothed: point, moved: false };
    if (tool === "pen" || tool === "marker" || tool === "eraser") {
      strokeSegment(point, point, event.pressure);
    } else if (tool === "airbrush") {
      spray(point);
      stopAirbrushLoop();
      airbrushFrame = window.requestAnimationFrame(airbrushLoop);
    }
  }
  function moveStroke(event) {
    if (!stroke) return;
    var point = canvasPoint(event);
    stroke.moved = true;
    if (stroke.tool === "pan") {
      /* Client-coordinate deltas only: movementX/Y is missing on touch
         and mixing the two double-counted vertical pans. */
      if (stroke.clientLast) {
        transform.x += event.clientX - stroke.clientLast.x;
        transform.y += event.clientY - stroke.clientLast.y;
      }
      stroke.clientLast = { x: event.clientX, y: event.clientY };
      fitMode = false;
      applyTransform();
      return;
    }
    if (SHAPE_TOOLS.indexOf(stroke.tool) >= 0) {
      previewCtx.clearRect(0, 0, current.width, current.height);
      drawShape(previewCtx, stroke.tool, stroke.start, point, false);
      stroke.last = point;
      return;
    }
    if (stroke.tool === "airbrush") { stroke.last = point; return; }
    var smoothed = Core.smoothPoint(stroke.smoothed, point, 0.55);
    strokeSegment(stroke.smoothed, smoothed, event.pressure);
    stroke.smoothed = smoothed;
    stroke.last = point;
  }
  function endStroke(commit) {
    stopAirbrushLoop();
    if (!stroke) return;
    var finished = stroke;
    stroke = null;
    previewCtx.clearRect(0, 0, current.width, current.height);
    if (!commit) {
      /* Interrupted by a pinch or pointer cancel. Brush pixels are already
         on the layer, so record them: undoable, dirty, and draft-protected
         instead of silently present but unrecorded. Shape previews are
         simply discarded. */
      if (["pen", "marker", "eraser", "airbrush"].indexOf(finished.tool) >= 0) {
        composite();
        markChanged(true);
      } else {
        composite();
      }
      return;
    }
    if (SHAPE_TOOLS.indexOf(finished.tool) >= 0) {
      var layer = activeLayer();
      var target = layerCanvases.get(layer.id);
      if (target) {
        drawShape(target.getContext("2d"), finished.tool, finished.start, finished.last, true);
        invalidateLayerData(layer.id);
      }
      markChanged(true);
    } else if (finished.tool !== "pan") {
      markChanged(true);
    }
  }
  stage.addEventListener("pointerdown", function (event) {
    if (!current || view !== "editor" || loadingProject) return;
    try { stage.setPointerCapture(event.pointerId); } catch (error) { /* synthetic or released pointer */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) {
      /* Second finger: switch to pinch zoom, abandon the stroke preview. */
      endStroke(false);
      var pts = Array.from(pointers.values());
      pinch = {
        distance: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        centerX: (pts[0].x + pts[1].x) / 2,
        centerY: (pts[0].y + pts[1].y) / 2
      };
      return;
    }
    if (pointers.size > 2) return;
    event.preventDefault();
    beginStroke(event);
    if (stroke && stroke.tool === "pan") stroke.clientLast = { x: event.clientX, y: event.clientY };
  });
  stage.addEventListener("pointermove", function (event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && pointers.size >= 2) {
      var pts = Array.from(pointers.values()).slice(0, 2);
      var distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      var centerX = (pts[0].x + pts[1].x) / 2;
      var centerY = (pts[0].y + pts[1].y) / 2;
      var rect = stage.getBoundingClientRect();
      if (pinch.distance > 0) {
        zoomBy(distance / pinch.distance, centerX - rect.left, centerY - rect.top);
      }
      transform.x += centerX - pinch.centerX;
      transform.y += centerY - pinch.centerY;
      applyTransform();
      pinch = { distance: distance, centerX: centerX, centerY: centerY };
      return;
    }
    moveStroke(event);
  });
  function releasePointer(event) {
    var wasPinching = Boolean(pinch);
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!wasPinching && pointers.size === 0) endStroke(true);
    else if (wasPinching && pointers.size === 0) endStroke(false);
  }
  stage.addEventListener("pointerup", releasePointer);
  stage.addEventListener("pointercancel", function (event) {
    pointers.delete(event.pointerId);
    pinch = null;
    endStroke(false);
  });
  stage.addEventListener("wheel", function (event) {
    if (!current) return;
    event.preventDefault();
    var rect = stage.getBoundingClientRect();
    zoomBy(event.deltaY < 0 ? 1.12 : 0.89, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });

  /* ---------- Import and export ---------- */
  function importImage(file) {
    var check = Core.validateImportFile(file);
    if (!check.ok) { toast(check.reason, "error"); return; }
    if (loadingProject) { toast("This artwork is still loading. Wait a moment, then import again.", "error"); return; }
    if (current.layers.length >= layerLimit()) { toast(layerLimitMessage()); return; }
    /* The image loads asynchronously: remember exactly which artwork
       (and which load generation) asked for it, so it can never land
       on a different artwork opened meanwhile, or be overwritten by a
       restore that started after the import. */
    var targetProject = current;
    var targetGeneration = restoreGeneration;
    function stale() {
      return current !== targetProject || restoreGeneration !== targetGeneration || loadingProject;
    }
    function finishImport(source, sourceWidth, sourceHeight) {
      if (stale()) {
        toast("Import canceled because the artwork changed while the image was loading. Nothing was added.", "error");
        return;
      }
      if (current.layers.length >= layerLimit()) { toast(layerLimitMessage()); return; }
      var dimensions = Core.validateImportDimensions(sourceWidth, sourceHeight);
      if (!dimensions.ok) { toast(dimensions.reason, "error"); return; }
      var fit = Core.fitRect(sourceWidth, sourceHeight, current.width, current.height);
      if (!fit) { toast("That image could not be placed on this canvas.", "error"); return; }
      var result = Core.addLayer(current.layers, "Imported image");
      if (!result) { toast(layerLimitMessage()); return; }
      current.layers = result.layers;
      var layerCanvas = blankLayerCanvas(current.width, current.height);
      layerCanvas.getContext("2d").drawImage(source, fit.x, fit.y, fit.width, fit.height);
      layerCanvases.set(result.layer.id, layerCanvas);
      current.activeLayerId = result.layer.id;
      renderLayers(); composite(); markChanged(true);
      toast("Image imported on its own layer.", "success");
    }
    function decodeWithImage() {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        finishImport(img, img.naturalWidth, img.naturalHeight);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        toast("That image could not be read. Try a different file.");
      };
      img.src = url;
    }
    /* Guard on the header BEFORE any decode: a small compressed file
       can declare enormous dimensions, and decoding first would
       allocate the full bitmap before a size check could reject it.
       The file itself is already capped at 25 MB, so reading its
       bytes to parse the header is bounded. */
    file.arrayBuffer().then(function (buffer) {
      if (stale()) {
        toast("Import canceled because the artwork changed while the image was loading. Nothing was added.", "error");
        return;
      }
      var header = Core.imageHeaderDimensions(new Uint8Array(buffer));
      if (!header) {
        toast("That image could not be read. Try a different file.", "error");
        return;
      }
      var dimensions = Core.validateImportDimensions(header.width, header.height);
      if (!dimensions.ok) { toast(dimensions.reason, "error"); return; }
      var fit = Core.fitRect(header.width, header.height,
        targetProject.width, targetProject.height);
      if (!fit) { toast("That image could not be placed on this canvas.", "error"); return; }
      /* Decode downscaled to the placed size where supported, so a
         large-but-allowed photo never materializes at full size.
         Any failure falls back to a plain Image decode, which the
         header guard above has already bounded. */
      if (typeof createImageBitmap === "function") {
        createImageBitmap(file, {
          resizeWidth: Math.max(1, fit.width),
          resizeHeight: Math.max(1, fit.height),
          resizeQuality: "high",
          imageOrientation: "from-image"
        }).then(function (bitmap) {
          /* A shell that ignored the resize/orientation options would
             hand back a differently shaped bitmap; drawing it into
             the fit rect would distort the photo, so fall back. */
          if (Math.abs(bitmap.width - fit.width) > 1 ||
              Math.abs(bitmap.height - fit.height) > 1) {
            if (bitmap.close) bitmap.close();
            decodeWithImage();
            return;
          }
          finishImport(bitmap, header.width, header.height);
          if (bitmap.close) bitmap.close();
        }).catch(decodeWithImage);
      } else {
        decodeWithImage();
      }
    }).catch(function () {
      toast("That image could not be read. Try a different file.", "error");
    });
  }
  function buildExportCanvas(format, scale) {
    var size = Core.exportSize(current.width, current.height, scale, entitlement.pro);
    if (!size) return null;
    var out = blankLayerCanvas(size.width, size.height);
    if (out.width !== size.width || out.height !== size.height) return null;
    var octx = out.getContext("2d");
    if (!octx) return null;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    var paper = Core.PAPER_COLORS[current.paper];
    if (format === "jpeg" || paper !== "transparent") {
      octx.fillStyle = paper === "transparent" ? "#101016" : paper;
      octx.fillRect(0, 0, size.width, size.height);
    }
    for (var i = 0; i < current.layers.length; i += 1) {
      var layer = current.layers[i];
      if (!layer.visible) continue;
      var c = layerCanvases.get(layer.id);
      /* A visible layer with no pixels ready (still loading, or a size
         mismatch) must fail the export, never produce an incomplete
         image behind a success message. */
      if (!c || c.width !== current.width || c.height !== current.height) return null;
      octx.globalAlpha = layer.opacity;
      octx.drawImage(c, 0, 0, size.width, size.height);
    }
    octx.globalAlpha = 1;
    return { canvas: out, size: size };
  }
  function updateExportSummary() {
    var format = $("export-format").value;
    var scale = Number($("export-scale").value);
    var size = Core.exportSize(current.width, current.height, scale, entitlement.pro);
    $("export-size").textContent = size
      ? "Output: " + size.width + " x " + size.height + " px, " +
        Core.exportFileName(current.name, format, scale)
      : "That scale is part of Pro, or the result would be too large for this device.";
    $("export-message").textContent = "";
    $("btn-export").disabled = !size;
  }
  function openExport() {
    if (loadingProject) {
      toast("This artwork is still loading. Wait a moment, then export again.", "error");
      return;
    }
    lastFocused = document.activeElement;
    $("export-dialog").hidden = false;
    updateExportSummary();
    $("export-format").focus();
  }
  function closeExport() {
    $("export-dialog").hidden = true;
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }
  var exportBusy = false;
  function runExport() {
    if (exportBusy || loadingProject) return;
    var format = $("export-format").value;
    var scale = Number($("export-scale").value);
    var built = buildExportCanvas(format, scale);
    if (!built) {
      $("export-message").textContent =
        "That export could not be prepared: the scale may be part of Pro, or the " +
        "result is too large for this device. Try a smaller scale.";
      return;
    }
    var mime = format === "jpeg" ? "image/jpeg" : "image/png";
    var name = Core.exportFileName(current.name, format, scale);
    exportBusy = true;
    $("btn-export").disabled = true;
    built.canvas.toBlob(function (blob) {
      if (!blob) {
        exportBusy = false;
        $("btn-export").disabled = false;
        $("export-message").textContent = "Export failed on this device. Try a smaller scale.";
        return;
      }
      /* Android WebView cannot download blob: URLs; Core.saveExportBlob
         uses the native save/share path there and only reports success
         after a real completion. Cancel and failure stay honest and the
         dialog stays open so the user can retry. */
      Core.saveExportBlob(blob, name, mime, window).then(function (result) {
        exportBusy = false;
        if (result.status === "saved") {
          closeExport();
          toast("Saved " + name + ".", "success");
        } else if (result.status === "shared") {
          closeExport();
          toast("Sent " + name + " to the app you chose.", "success");
        } else if (result.status === "downloaded") {
          closeExport();
          toast("Download started for " + name + ". Check your downloads to confirm it saved.");
        } else if (result.status === "unconfirmed") {
          $("btn-export").disabled = false;
          $("export-message").textContent =
            "The share sheet closed without confirming a save. Nothing was confirmed saved.";
          toast("Share closed without confirming a save. Nothing was confirmed saved.");
        } else if (result.status === "saving") {
          closeExport();
          toast("Choose where to save " + name + ".");
        } else if (result.status === "canceled") {
          $("btn-export").disabled = false;
          $("export-message").textContent = "Export canceled. Nothing was saved.";
          toast("Export canceled. Nothing was saved.");
        } else if (result.status === "unavailable") {
          $("btn-export").disabled = false;
          $("export-message").textContent =
            "Export saving is not available in this build. Your artwork is unchanged.";
          toast("Export saving is not available in this build.", "error");
        } else {
          $("btn-export").disabled = false;
          $("export-message").textContent = result.reason === "too-large"
            ? "That export is too large to save on Android. Try a smaller scale."
            : "Export failed on this device. Try a smaller scale.";
          toast("Export failed. Nothing was saved.", "error");
        }
      });
    }, mime, 0.92);
  }

  /* ---------- Inspector (mobile sheet) ---------- */
  function openInspector() { $("inspector").classList.add("open"); }
  function closeInspector() { $("inspector").classList.remove("open"); }

  /* ---------- Guide rendering (textContent only) ---------- */
  function renderGuide() {
    var holder = $("guide-content");
    holder.textContent = "";
    (window.ARJOCanvasGuide || []).forEach(function (section) {
      holder.appendChild(el("h3", "", section.heading));
      (section.paragraphs || []).forEach(function (text) {
        holder.appendChild(el("p", "", text));
      });
      if (section.table) {
        var table = el("table");
        var thead = el("thead");
        var headRow = el("tr");
        section.table.head.forEach(function (cell) { headRow.appendChild(el("th", "", cell)); });
        thead.appendChild(headRow);
        table.appendChild(thead);
        var tbody = el("tbody");
        section.table.rows.forEach(function (row) {
          var tr = el("tr");
          row.forEach(function (cell) { tr.appendChild(el("td", "", cell)); });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        holder.appendChild(table);
      }
    });
  }

  /* ---------- Pro ---------- */
  function renderPro() {
    var badge = $("pro-status");
    badge.textContent = entitlement.pro ? "Pro active on this device" : "Free version";
    badge.classList.toggle("is-pro", entitlement.pro);
    $("btn-deactivate").hidden = !entitlement.pro;
    $("license-message").textContent = "";
    $("license-message").classList.remove("ok");
  }

  /* ---------- Wiring ---------- */
  function init() {
    var sizeSelect = $("new-size");
    Core.CANVAS_PRESETS.forEach(function (preset) {
      var option = el("option", "", preset.label);
      option.value = preset.id;
      sizeSelect.appendChild(option);
    });
    renderTools();
    renderPalette();
    renderRecentColors();
    renderSavedPalette();
    renderGuide();
    renderPro();
    setTool(settings.tool);
    setBrushSize(settings.brushSize);
    setBrushOpacity(Math.round(settings.brushOpacity * 100));
    setColor(settings.color, false);
    $("symmetry-select").value = Core.isValidSymmetry(settings.symmetry, entitlement.pro)
      ? settings.symmetry : "none";
    $("shape-fill").checked = settings.shapeFill;
    $("reduced-motion").checked = settings.reducedMotion;
    document.body.classList.toggle("reduced-motion", settings.reducedMotion);
    renderGallery();
    if (corruptNotice) toast(corruptNotice, "error");

    $("btn-new-artwork").addEventListener("click", function () {
      $("new-project-form").hidden = false;
      $("new-name").focus();
    });
    $("btn-cancel-new").addEventListener("click", function () {
      $("new-project-form").hidden = true;
    });
    $("new-project-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var preset = Core.presetById(sizeSelect.value);
      var project = Core.createProject({
        name: $("new-name").value,
        width: preset.width,
        height: preset.height,
        paper: $("new-paper").value
      });
      project.activeLayerId = project.layers[0].id;
      $("new-project-form").hidden = true;
      $("new-name").value = "";
      adoptProject(project, true);
    });
    $("btn-restore-draft").addEventListener("click", async function () {
      var shown = drafts[0];
      if (!shown) return;
      /* Re-read the slots: another tab may have updated or discarded
         this draft since the banner was rendered. Restoring the stale
         copy and saving it would overwrite the newer draft. */
      refreshDraftsFromStorage(null);
      var restored = drafts.find(function (d) { return d.id === shown.id; });
      if (!restored || restored.updatedAt !== shown.updatedAt) {
        renderGallery();
        toast("That recovery draft changed in another tab. The latest version is shown here.", "error");
        return;
      }
      /* Re-read the gallery first: backing up this tab's stale copy would
         not protect a newer version saved in another tab. */
      refreshProjectsFromStorage();
      var galleryVersion = projects.find(function (p) { return p.id === restored.id; });
      if (galleryVersion) {
        var proceed = await askConfirm("Restore over the gallery version?",
          "\"" + restored.name + "\" also exists in your gallery. Restoring opens the " +
          "recovered draft; saving it will replace the gallery version. A backup copy " +
          "of the gallery version will be kept first when space allows.",
          "Restore draft");
        if (!proceed) return;
        refreshProjectsFromStorage();
        galleryVersion = projects.find(function (p) { return p.id === restored.id; });
        if (galleryVersion && projects.length >= Core.MAX_PROJECTS) {
          var withoutRoom = await askConfirm("No room for a backup copy",
            "Your gallery is full, so no backup copy of the gallery version can " +
            "be kept. Restore the draft anyway? Saving it will replace the " +
            "gallery version. Export the gallery version first if you need it.",
            "Restore without backup");
          if (!withoutRoom) return;
        }
        if (galleryVersion && projects.length < Core.MAX_PROJECTS) {
          var backup = Core.sanitizeProject(JSON.parse(JSON.stringify(galleryVersion)));
          backup.id = Core.makeId("project");
          backup.name = Core.sanitizeName(galleryVersion.name + " (backup before restore)");
          backup.createdAt = Date.now(); backup.updatedAt = Date.now();
          var beforeBackup = projects.slice();
          projects.unshift(backup);
          if (!persistProjects()) {
            projects = beforeBackup;
            var withoutBackup = await askConfirm("Backup could not be stored",
              "Device storage is full, so no backup copy could be kept. Restore the " +
              "draft anyway? Saving it will replace the gallery version.",
              "Restore without backup");
            if (!withoutBackup) return;
          } else {
            toast("Kept a backup copy of the gallery version.", "success");
          }
        }
      }
      /* The draft stays in its recovery slot until it is saved or
         discarded, so a crash during restore loses nothing. */
      adoptProject(Core.sanitizeProject(JSON.parse(JSON.stringify(restored))), true);
      toast("Draft restored. Save it to keep it in your gallery.");
    });
    $("btn-discard-draft").addEventListener("click", async function () {
      var target = drafts[0];
      if (!target) return;
      var yes = await askConfirm("Discard the recovered draft?",
        "\"" + target.name + "\" (" + target.width + " x " + target.height + ") will be " +
        "permanently removed from this device.", "Discard draft");
      if (!yes) return;
      /* Re-read the slots before writing, so discarding cannot erase a
         draft another tab stored while the confirm was open, and a
         draft already discarded there is not resurrected. */
      refreshDraftsFromStorage(null);
      if (!drafts.some(function (d) { return d.id === target.id; })) {
        renderGallery();
        toast("That draft was already discarded in another tab.");
        return;
      }
      var beforeDiscard = drafts.slice();
      drafts = drafts.filter(function (d) { return d.id !== target.id; });
      if (!persistDrafts()) {
        drafts = beforeDiscard;
        toast("Discarding failed: device storage could not be updated. The draft was kept.", "error");
      }
      renderGallery();
    });
    document.querySelectorAll("[data-open-guide]").forEach(function (button) {
      button.addEventListener("click", function () { openSheet("guide"); });
    });
    document.querySelectorAll("[data-open-pro]").forEach(function (button) {
      button.addEventListener("click", function () { renderPro(); openSheet("pro"); });
    });
    document.querySelectorAll("[data-close-sheet]").forEach(function (button) {
      button.addEventListener("click", closeSheet);
    });
    document.querySelectorAll("[data-close-modal]").forEach(function (button) {
      button.addEventListener("click", closeExport);
    });

    $("btn-editor-back").addEventListener("click", leaveEditor);
    $("btn-save").addEventListener("click", saveProject);
    $("btn-undo").addEventListener("click", undo);
    $("btn-redo").addEventListener("click", redo);
    $("project-name").addEventListener("input", function () { setDirty(true); });
    $("btn-export-open").addEventListener("click", openExport);
    $("btn-export").addEventListener("click", runExport);
    $("export-format").addEventListener("change", updateExportSummary);
    $("export-scale").addEventListener("change", updateExportSummary);
    $("btn-zoom-in").addEventListener("click", function () { zoomBy(1.25); });
    $("btn-zoom-out").addEventListener("click", function () { zoomBy(0.8); });
    $("btn-zoom-fit").addEventListener("click", fitCanvas);
    $("brush-size").addEventListener("input", function (event) { setBrushSize(Number(event.target.value)); });
    $("brush-opacity").addEventListener("input", function (event) { setBrushOpacity(Number(event.target.value)); });
    $("color-input").addEventListener("input", function (event) { setColor(event.target.value, false); });
    $("color-input").addEventListener("change", function (event) { setColor(event.target.value, true); });
    $("btn-save-color").addEventListener("click", function () {
      if (!Core.hasEntitlement(entitlement, "saved-palettes")) {
        toast("Saved palettes are part of Pro. Recent colors stay free.");
        renderPro(); openSheet("pro"); return;
      }
      if (settings.savedPalette.indexOf(settings.color) >= 0) {
        toast(settings.color + " is already in your saved palette."); return;
      }
      if (settings.savedPalette.length >= 24) {
        toast("Your saved palette holds 24 colors. Remove one before adding another."); return;
      }
      settings.savedPalette = settings.savedPalette.concat([settings.color]);
      var paletteStored = persistSettings(); renderSavedPalette();
      toast(paletteStored ? "Saved " + settings.color + " to your palette."
        : "That color could not be stored on this device; storage may be full.",
        paletteStored ? null : "error");
    });
    $("symmetry-select").addEventListener("change", function (event) {
      var mode = event.target.value;
      if (!Core.isValidSymmetry(mode, entitlement.pro)) {
        event.target.value = settings.symmetry;
        toast("Radial symmetry is part of Pro. The free mirrors remain available.");
        return;
      }
      settings.symmetry = mode;
      persistSettings();
    });
    $("shape-fill").addEventListener("change", function (event) {
      settings.shapeFill = event.target.checked;
      persistSettings();
    });
    $("reduced-motion").addEventListener("change", function (event) {
      settings.reducedMotion = event.target.checked;
      document.body.classList.toggle("reduced-motion", settings.reducedMotion);
      persistSettings();
    });
    $("btn-add-layer").addEventListener("click", addLayerUI);
    $("btn-clear-layer").addEventListener("click", async function () {
      if (loadingProject) return;
      var layer = activeLayer();
      var yes = await askConfirm("Clear this layer?",
        "All artwork on \"" + layer.name + "\" will be removed. You can undo this.", "Clear layer");
      if (!yes) return;
      var target = layerCanvases.get(layer.id);
      if (target) {
        target.getContext("2d").clearRect(0, 0, current.width, current.height);
        invalidateLayerData(layer.id);
        /* Clearing is the explicit way to retire an unreadable layer. */
        unreadableLayers.delete(layer.id);
      }
      composite();
      markChanged(true);
    });
    $("btn-import").addEventListener("click", function () { $("import-input").click(); });
    $("import-input").addEventListener("change", function (event) {
      if (event.target.files && event.target.files[0]) importImage(event.target.files[0]);
      event.target.value = "";
    });
    $("btn-open-inspector").addEventListener("click", openInspector);
    $("btn-inspector-close").addEventListener("click", closeInspector);

    $("license-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var message = $("license-message");
      var check = Core.validateLicenseKey($("license-input").value);
      if (!check.ok) {
        message.textContent = check.reason;
        message.classList.remove("ok");
        return;
      }
      var nextEntitlement = { pro: true, key: check.key, activatedAt: Date.now() };
      if (!writeJSON(KEYS.entitlement, nextEntitlement)) {
        message.textContent = "Pro could not be stored on this device because storage " +
          "is full. Free some space and enter the key again; it remains valid.";
        message.classList.remove("ok");
        return;
      }
      entitlement = nextEntitlement;
      $("license-input").value = "";
      renderPro(); renderSavedPalette();
      message.textContent = "Pro is active on this device. Thank you for supporting A.R.J.";
      message.classList.add("ok");
    });
    $("btn-deactivate").addEventListener("click", async function () {
      var yes = await askConfirm("Deactivate Pro on this device?",
        "Pro features will lock again here. Your license key remains valid and can be re-entered.",
        "Deactivate");
      if (!yes) return;
      var previousEntitlement = entitlement;
      entitlement = { pro: false, key: null, activatedAt: null };
      if (!removeKey(KEYS.entitlement)) {
        entitlement = previousEntitlement;
        $("license-message").textContent =
          "Deactivating failed: device storage could not be updated. Pro is still active.";
        return;
      }
      if (settings.symmetry === "radial") {
        settings.symmetry = "none";
        $("symmetry-select").value = "none";
        persistSettings();
      }
      renderPro(); renderSavedPalette();
    });

    /* Android hardware back through the native shell, when present. */
    try {
      var capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (capApp && capApp.addListener) {
        capApp.addListener("backButton", function () {
          if (view === "gallery" && $("confirm-dialog").hidden) {
            if (window.__arjRequestExit) window.__arjRequestExit(); else if (capApp.exitApp) capApp.exitApp();
          } else {
            handleBack();
          }
        });
      }
    } catch (error) { /* native bridge unavailable; browser back still works */ }

    /* Rust/WebAssembly flood-fill accelerator for large canvases.
       Optional: without it, core.js uses its JavaScript implementation. */
    if (window.ARJOCanvasRustCore) {
      window.ARJOCanvasRustCore.ready().then(function (impl) {
        if (impl) Core.setRustCore(impl);
      }).catch(function () { /* JavaScript fallback stays active */ });
    }

    /* Offline shell. Registration failures never block the app, and the
       worker tolerates missing binary icons. */
    if ("serviceWorker" in navigator && /^https?:$/.test(window.location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(function () { /* offline cache unavailable */ });
    }
    try { window.history.replaceState({ arjoView: "gallery" }, "", "#gallery"); }
    catch (error) { /* file protocol */ }
  }

  /* Small read-only surface for automated browser tests and support. */
  window.ARJOCanvasApp = Object.freeze({
    version: Core.VERSION,
    getState: function () {
      return {
        view: view,
        dirty: dirty,
        pro: entitlement.pro,
        projectCount: projects.length,
        draftCount: drafts.length,
        current: current ? {
          name: current.name, width: current.width, height: current.height,
          layers: current.layers.length, activeLayerId: current.activeLayerId
        } : null,
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
        tool: settings.tool,
        color: settings.color
      };
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

/* ---- Back law (2026-12-17) by A.R.J ----
   Internal Back is immediate unless unsaved data or a running operation
   would be lost. Back on the root screen (Android) and closing the desktop
   window ask Stay/Exit first. The Android shell calls __arjBack(); the
   desktop shell calls __arjRequestExit() and closes only if it resolves
   true. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var NAME = "ARJO Canvas", RED_DOMINANT = true;
  var open = false, settle = null, backdropEl = null, lastFocus = null;

  function warning() { try { if (!dirty) return null; return flushDraft() ? "This artwork has unsaved changes. A recovery draft is kept on this device, but saving to your gallery is safer." : "This artwork has unsaved changes and no recovery draft could be stored, so exiting now will lose them. Save or export it first to keep it safe."; } catch (e) { return "This artwork has unsaved changes that could not be protected. Save or export it first to keep it safe."; } }
  function flush() { try { flushDraft(); } catch (e) { /* best effort before exit */ } }
  function closeDialog(result) {
    if (!open) return;
    open = false;
    if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    var s = settle; settle = null;
    if (s) s(result);
  }
  function exitNow() {
    flush();
    closeDialog(true);
    try {
      if (window.ArjNative && window.ArjNative.exitApp) { window.ArjNative.exitApp(); return; }
      var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (cap && cap.exitApp) { cap.exitApp(); return; }
    } catch (e) { /* desktop shell closes via the resolved promise */ }
  }
  function showDialog(title, body, stayLabel, exitLabel, onExit) {
    if (open) return Promise.resolve(false);
    open = true;
    lastFocus = document.activeElement;
    return new Promise(function (resolve) {
      settle = resolve;
      var gold = "#f5c542", red = "#e8102e";
      backdropEl = document.createElement("div");
      backdropEl.setAttribute("role", "alertdialog");
      backdropEl.setAttribute("aria-modal", "true");
      backdropEl.setAttribute("aria-label", title);
      backdropEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;" +
        "align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "background:rgba(0,0,0,.66);backdrop-filter:blur(3px)";
      var panel = document.createElement("div");
      panel.style.cssText = "max-width:420px;width:100%;box-sizing:border-box;border-radius:18px;" +
        "padding:24px;color:#fff;font:inherit;border:1px solid " + gold + ";" +
        "box-shadow:0 24px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.25);" +
        "background:" + (RED_DOMINANT
          ? "linear-gradient(150deg,#5c0a12 0%,#a30d20 34%,#160507 72%,#0b0b0f 100%)"
          : "linear-gradient(150deg,#26262e 0%,#0b0b0f 55%,#1a0508 100%)");
      var h = document.createElement("h2");
      h.textContent = title;
      h.style.cssText = "margin:0 0 10px;font-size:1.35rem;line-height:1.25;color:" + gold;
      var p = document.createElement("p");
      p.textContent = body;
      p.style.cssText = "margin:0 0 20px;line-height:1.55;font-size:1rem";
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end";
      function button(label, primary) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.style.cssText = "min-height:48px;padding:12px 26px;border-radius:999px;cursor:pointer;" +
          "font:inherit;font-weight:700;font-size:1rem;" +
          (primary
            ? "border:1px solid " + gold + ";color:#fff;background:linear-gradient(180deg,#ff3350," + red + " 55%,#8f0a1d);box-shadow:0 8px 22px rgba(232,16,46,.45),inset 0 1px 0 rgba(255,255,255,.5)"
            : "border:1px solid " + gold + ";color:" + gold + ";background:linear-gradient(180deg,#2c2c34,#0b0b0f);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)");
        return b;
      }
      var stay = button(stayLabel, false), exit = button(exitLabel, true);
      stay.addEventListener("click", function () { closeDialog(false); });
      exit.addEventListener("click", function () { onExit(); });
      backdropEl.addEventListener("mousedown", function (e) { if (e.target === backdropEl) closeDialog(false); });
      backdropEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(false); }
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === stay ? exit : stay).focus();
        }
      });
      row.appendChild(stay); row.appendChild(exit);
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(row);
      backdropEl.appendChild(panel);
      document.body.appendChild(backdropEl);
      stay.focus();
    });
  }
  function showExit() {
    var w = warning();
    return showDialog("Exit " + NAME + "?",
      w ? w + " Exit anyway, or stay?" : "You are on the main screen. Exit " + NAME + ", or stay?",
      "Stay", "Exit", exitNow);
  }
  function showDiscard(onDiscard) {
    return showDialog("Discard unsaved changes?",
      "These settings have not been saved. Discard them, or keep editing?",
      "Keep editing", "Discard changes", function () { closeDialog(true); onDiscard(); });
  }
  window.__arjRequestExit = function () { return showExit(); };
  window.__arjBack = function () {
    if (open) { closeDialog(false); return true; }
    if (document.querySelector(".arj-guide-backdrop")) { try { history.back(); } catch (e) {} return true; }
    if (view !== "gallery" || !$("confirm-dialog").hidden || !$("export-dialog").hidden ||
        $("inspector").classList.contains("open")) { handleBack(); return true; }
    showExit();
    return true;
  };
})();

})();
