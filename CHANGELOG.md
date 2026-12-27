# Changelog

Official downloads: https://github.com/ARJ-CODEX/arjo-canvas/releases

All notable changes to ARJO Canvas are recorded here. The format follows
Keep a Changelog, and versions follow Semantic Versioning.

## [Unreleased]

## [1.0.5] - 2026-12-27

- Removed the "By A.R.J" text from the app interface; the A.R.J link icons and © A.R.J remain. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.0.4] - 2026-12-26

- Added the A.R.J link icons (GitHub, apps home, and coffee donate) in the app. No Pro checkout is configured in this release, and no payment is taken in the app; to support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.

## [1.0.3] - 2026-12-22

- Windows packaging fix: the desktop build now copies the shared app files from the repository root into the root of the packaged archive (an electron-builder FileSet) instead of listing them as `../` glob patterns, which matched nothing inside the desktop folder and could ship a packaged app without its interface. The package also now includes every icon the web manifest references.
- Import memory guard: image dimensions are read from the file header and checked before any decoding, so a small compressed file declaring enormous dimensions is rejected honestly instead of exhausting memory during decode; allowed images are decoded downscaled to their placed size where the platform supports it.
- Recovery-draft cap: drafts larger than 4 MB are refused before either draft slot is touched, preserving any previous draft, and the app warns that the artwork cannot be auto-protected instead of failing silently against the storage quota.

- Added a Rust/WebAssembly flood-fill core (`rust/`, `rust-core.wasm`) that accelerates fills on large canvases, with the JavaScript implementation retained as an identical fallback.
- Android image export now uses a real native save/share path (Capacitor Filesystem + Share, or a native save bridge when present) instead of a browser-style download that Android WebView silently dropped while the app reported success. Success is reported only after the save/share completes; cancel and failure are reported honestly and save nothing. Windows and browser download behaviour is unchanged, and double-tapping Export can no longer start two exports.
- Multi-tab safety: an unreadable gallery update from another tab can no longer wipe the gallery shown in this tab, and undoing a delete re-reads storage first and respects the gallery cap. Rapid undo/redo can no longer let an older snapshot land last.
- Reproducible installs: committed `package-lock.json` for the root, `mobile/`, and `desktop/` packages, and CI installs with `npm ci`.
- Draft and multi-tab hardening: recovery-draft slots are written so a storage-full failure partway through can never destroy the only copy of a surviving draft; saving, discarding, and restoring re-read the slots first, so another tab's draft is never erased or resurrected from a stale list. Deleting an artwork another tab already deleted no longer offers an undo that would bring it back, and settings (including the saved palette) now sync between tabs instead of being overwritten by a stale tab.
- Load-race protection: drawing, layer actions, saving, exporting, and importing wait while an artwork or undo snapshot is still loading, and an imported image can never land on a different artwork opened while it was loading. Export fails rather than omitting a visible layer whose pixels are not ready.
- Unreadable-layer protection: a stored layer that cannot be decoded (or whose size does not match the canvas) now pauses saving and recovery drafts for that artwork instead of being overwritten with a blank layer; deleting or clearing the blank layer resumes normal saving.
- Merge and visibility: merging preserves the picture exactly when the layer below is partly transparent, a visible layer merged into a hidden one stays visible, merging a hidden layer asks before discarding its artwork, and showing/hiding a layer is now undoable like every other layer action.
- Import, gallery, and fill edge cases: extreme-aspect imports always place at least one pixel instead of a blank layer; an over-limit stored gallery keeps the newest artworks; stored layers respect the canvas memory budget; flood fill rejects invalid arguments without touching pixels, and a rejected Rust-core result leaves the JavaScript fallback a clean buffer.
- Packaging completeness: the English locale script is now included in the Android package, the Windows package, and the offline shell cache; the Android workflow applies the prepared per-density launcher icons, syncs the Android version name/code with the app version, and no longer masks a failed release build.

## [1.0.2] - 2026-12-17

- Back law: Back on the main screen and closing the desktop window now ask Stay or Exit first, with a clear warning when unsaved work or a running operation would be lost. Internal Back stays immediate unless a form has unsaved changes.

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
