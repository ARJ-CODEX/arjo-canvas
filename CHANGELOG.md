# Changelog

Official downloads: https://github.com/ARJ-CODEX/arjo-canvas/releases

All notable changes to ARJO Canvas are recorded here. The format follows
Keep a Changelog, and versions follow Semantic Versioning.

## [1.0.2] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

## [Unreleased]

- Added a Rust/WebAssembly flood-fill core (`rust/`, `rust-core.wasm`) that accelerates fills on large canvases, with the JavaScript implementation retained as an identical fallback.

## [1.0.1] - 2026-12-16

- Completeness audit: the Pro saved custom palette is now a real in-app feature (add the current color, reuse or remove saved swatches, up to 24 colors stored on-device); removed unsupported priority-support and unlimited-layers claims; added Android APK and Windows installer/portable build workflows.

- Added a prominent Download section near the top of the README and guide with the current release version, honest platform availability, official GitHub Releases link, install steps, checksum guidance, signing status, and changelog link.

- Added an opt-in contributor-credit policy for verified bug reporters, with consent, privacy, and anti-spam safeguards.

### Fixed

- Multi-tab safety: gallery changes from another tab are picked up live and
  re-read before saving, duplicating, deleting, or restoring, so a stale tab
  cannot overwrite newer artworks. Unreadable saved data is preserved under
  a backup key instead of being silently overwritten. Restoring a draft into
  a full gallery now asks before proceeding without a backup copy, and a
  failed draft discard keeps the draft. Tool and layer labels are larger.

- Recovery drafts: preview before restore, two protected draft slots so a
  second artwork never silently overwrites a recovered draft, backup copy
  when a restored draft would replace a gallery version, and an immediate
  warning when storage is full instead of a silent failure.
- Saving into a full gallery no longer risks dropping the oldest artwork;
  failed saves and deletes roll back cleanly, and project delete can be
  undone. License activation no longer reports success when the
  entitlement cannot be stored.
- Poster preset now exports at Pro 4x; invalid export sizes, timestamps,
  import dimensions, and brush pressure values are handled safely.
- Pan no longer double-counts vertical movement; a stroke interrupted by
  pinch zoom or pointer cancel is recorded for undo and draft recovery.
- Layer and history memory caps scale with canvas size; the offline shell
  updates in the background instead of serving the first cached version
  forever; tool labels are larger and easier to read.

## [1.0.0] - 2026-12-16

### Added

- Complete offline drawing studio for Android and Windows by A.R.J.
- Project gallery with thumbnails, duplicate, delete, and a crash-safe
  recovery draft for unsaved work.
- Layers: add, delete, reorder, duplicate, merge down, opacity, visibility.
- Brushes: pressure-aware pen, marker, airbrush, eraser, with size and
  opacity controls and a 24-color palette plus recent colors.
- Shapes (line, rectangle, ellipse, triangle), flood fill, and color picker.
- Vertical, horizontal, and four-way symmetry free; radial 8-way symmetry
  as a Pro feature.
- Zoom and pan by pinch, wheel, buttons, and pan tool, with one-tap fit.
- Image import (PNG, JPG, WebP, GIF up to 25 MB) onto its own layer.
- PNG and JPG export at 0.5x, 1x, and 2x free; 3x and 4x with Pro.
- 30-step undo and redo across strokes, shapes, fills, imports, and layers.
- Pro page with local license-key activation architecture. No payment is
  processed inside the app and no wallet details are embedded.
- Complete in-app user guide and GUIDE.md.
- Distinct flat 2D icon set: glossy red frame, glossy black interior, gold
  brush and stroke, transparent outside the frame, framing-tested under
  circle, squircle, and rounded-square launcher masks.
- Accessibility: 44 px targets, labels, keyboard shortcuts, reduced motion,
  Back/Close/Escape navigation, unsaved confirmation only on real data loss.
- Security: strict content security policy, hostile-data validation,
  text-only rendering, offline shell cache tolerant of missing binary icons.
