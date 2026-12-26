# ARJO Canvas

Offline digital drawing and design for **Android** and **Windows**, by **A.R.J**.

ARJO Canvas is a complete drawing studio that works fully offline, with no
account and no advertising. Every core tool is free: layers, pressure-aware
brushes, symmetry, shapes, flood fill, image import, a project gallery, and
high-resolution export. A recovery draft protects unsaved work if the app or
device closes unexpectedly.

Official channel: https://github.com/ARJ-CODEX

<!-- download-status:start -->
## Download

**Current version:** 1.0.4 (2026-12-26)

**Official downloads:** [GitHub Releases](https://github.com/ARJ-CODEX/arjo-canvas/releases) (tag `v1.0.4`)

Version 1.0.4 is a native Android release by A.R.J. Download `ARJO-Canvas-1.0.4-android.apk` from the official GitHub Releases page above; it is signed with the A.R.J Android release key. There is no Web/PWA release.

### Verify before installing

- Download only from the official GitHub Releases page above.
- Verify the SHA-256 checksum of every downloaded asset against `SHA256SUMS` published with this release before installing or running it; checksum verification does not replace code signing.
- No Pro checkout is configured in this release, and no payment is taken in the app. To support A.R.J, use the coffee (donate) icon in the app or the official donate page: https://arj-donate.pages.dev. The free version is complete.
- See [CHANGELOG.md](CHANGELOG.md) for version history and update notes. Back up or export your data before updating when the app provides an export option.
<!-- download-status:end -->

## Back button and exiting

Back inside ARJO Canvas works immediately: it closes the open panel, sheet, or view and returns to the previous screen. Back on the main (root) screen does not exit silently; it asks **Stay** or **Exit** first. If unsaved changes or a running operation would be lost, the prompt says so clearly, and unsaved edits ask **Discard** or **Keep editing** instead of being lost silently.

## Features

- **Layers** — add, delete, reorder, duplicate, merge down, per-layer
  opacity and visibility, up to 24 layers.
- **Brushes** — pen, marker, airbrush, and eraser with size, opacity, and
  stylus pressure support. Touch and mouse work equally well; no feature
  requires pressure.
- **Shapes and fill** — line, rectangle, ellipse, and triangle, outlined or
  filled, plus tolerance-aware flood fill (Rust/WebAssembly-accelerated
  on large canvases, JavaScript fallback) and a color picker.
- **Symmetry** — vertical, horizontal, and four-way mirror drawing with every
  tool. Radial 8-way symmetry is part of Pro.
- **Canvas** — zoom and pan by pinch, wheel, buttons, or the pan tool;
  one-tap fit; canvas presets from 512 x 512 to poster size; glossy black,
  deep crimson, dark gold, warm parchment, or transparent paper.
- **Gallery** — projects are stored only on the device, with thumbnails,
  duplicate, and delete with undo. Up to two crash-safe recovery drafts are
  kept while you draw, shown with a preview before restore, and a backup
  copy is kept when a restored draft would replace a gallery version.
  Storage-full failures are always reported, never silent.
- **Import** — place a PNG, JPG, WebP, or GIF image (up to 25 MB, at most
  8192 px per side) on its own
  layer and draw over or under it.
- **Export** — PNG with transparency or JPG, at 0.5x, 1x, and 2x free;
  3x and 4x with Pro.
- **Undo and redo** — 30 steps covering strokes, shapes, fills, imports,
  and every layer action.
- **Accessibility** — labeled controls, 44 px minimum touch targets,
  keyboard shortcuts on Windows, reduced-motion support, and clear
  Back/Close/Escape navigation. Unsaved-work confirmation appears only when
  leaving could actually lose work.

## Free and Pro

The free version is genuinely complete for everyday drawing. **Pro** adds
radial 8-way symmetry, 3x and 4x export, and a saved custom palette of up
to 24 colors. No Pro checkout is configured: payment is never taken inside
the app, and the app never asks for card or wallet details. If you received
a license key from A.R.J through official channels, enter it on the Pro page
to activate it on a device. To support A.R.J, use the coffee (donate) icon
in the app or the official donate page: https://arj-donate.pages.dev.

## Privacy and data safety

Artwork, drafts, settings, and the license entitlement are stored locally on
the device. Nothing is uploaded, tracked, or shared. Stored and imported data
is validated before use, and text is always rendered as plain text, so
malformed or hostile data cannot inject markup. Export important artwork as
PNG or JPG files, because removing the app or clearing its storage deletes
local projects.

## Building

The shared app package lives at the repository root. The Android app is built
with Capacitor from `mobile/`; the Windows app is built with Electron from
`desktop/`. See [GUIDE.md](GUIDE.md) for the full user guide,
[docs/RESEARCH.md](docs/RESEARCH.md) for the design research, and
[docs/LESSONS_LEARNED.md](docs/LESSONS_LEARNED.md) for engineering notes.

```text
npm test              # automated logic and package tests
npm run test:icons    # icon framing and color checks
npm run test:browser  # real Chromium workflows and screenshots
npm run stage:android # stage the app package into the Android shell
```

Android release builds require the Android SDK and a signing key owned by
A.R.J. Windows installers are produced with `npm run dist:win` inside
`desktop/`; unsigned builds may show an operating-system warning until a
code-signing certificate is applied. Neither limitation affects the app
itself.

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## License

Proprietary. Copyright A.R.J. All rights reserved. See [LICENSE](LICENSE).
