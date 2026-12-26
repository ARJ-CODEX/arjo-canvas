# ARJO Canvas User Guide

ARJO Canvas is an offline drawing and design app for Android and Windows by
A.R.J. There is no account, no advertising, and no network requirement: your
artwork is stored only on your device. The same guide is available inside the
app from the Guide button.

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

## Getting started

From the gallery, choose **New artwork**, give it a name, pick a canvas size
and paper, then choose **Create and draw**. The editor opens immediately with
the pen ready. Canvas presets range from a small 512 x 512 square to a
1240 x 1754 poster. Paper choices are glossy black, deep crimson, dark gold,
warm parchment, and transparent.

## Tools

| Tool | What it does |
| --- | --- |
| Pen | Smooth pressure-aware line. With a stylus, pressure changes size and opacity. |
| Marker | Wide, translucent stroke for shading and highlighting. |
| Airbrush | Soft spray that builds up gradually. Hold still to deepen the color. |
| Eraser | Removes paint from the active layer only. |
| Fill | Flood-fills the tapped area of the active layer with the current color. Large-canvas fills use a Rust/WebAssembly core when available, otherwise JavaScript, with identical results. |
| Line, Rectangle, Ellipse, Triangle | Drag to place a shape. Turn on **Fill shapes** in the Studio panel to fill it. |
| Picker | Tap any point on the canvas to adopt its color. |
| Pan | Drag to move the canvas. Pinch with two fingers, use the mouse wheel, or use the + and minus buttons to zoom. |

Brush size and opacity are in the Studio panel, together with the color
palette, a custom color picker, recent colors, and the Pro saved palette
(add the current color, tap a saved swatch to reuse it, or remove it with
the small cross). On a phone, open the
Studio panel with the gold button below the canvas.

## Layers

Layers stack from bottom to top; the top layer is drawn last. Use **Add
layer** to create one (up to 24 on every built-in canvas size; fewer on
oversized canvases so memory stays safe), the arrows to reorder, the eye to show or
hide, and the slider to set layer opacity. **Copy** duplicates a layer with
its artwork. **Merge** combines a layer into the one below it without
changing how the picture looks; merging a hidden layer asks first, because
its artwork would be discarded to keep the picture unchanged. **Delete**
removes a layer; the last remaining layer cannot be deleted. Every layer
action can be undone, including showing and hiding a layer.

## Symmetry and assists

Vertical, horizontal, and four-way mirror symmetry are free and work with
every brush and shape. Radial 8-way symmetry is part of Pro. Undo and redo
hold up to 30 steps. **Fit** returns the whole canvas to the screen.

## Saving, drafts, and your gallery

Choose **Save** to store the artwork in your gallery on this device. A gold
dot beside the name means there are unsaved changes. While you draw, ARJO
Canvas quietly keeps a recovery draft on the device. If the app is closed or
the device restarts before you save, the gallery shows the draft's name,
size, layer count, and time, and offers to restore or discard it. Up to two
recovered drafts are kept, so starting another artwork never silently
overwrites a recovered one. If a restored draft also exists in your
gallery, restoring keeps a backup copy of the gallery version first when
space allows. If device storage is full and a draft cannot be stored, the
app warns you immediately so you can save or export. Drafts never leave the
device. In the gallery you can open, duplicate, or delete projects; deleting
always asks first and can be undone from the message that follows. If a
stored layer cannot be read and appears blank, saving and recovery drafts
pause for that artwork so the original copy is not overwritten; export it,
or delete or clear the blank layer to continue.

## Importing an image

In the Studio panel, choose **Import image** and pick a PNG, JPG, WebP, or
GIF up to 25 MB, at most 8192 pixels per side and 33 megapixels in total. The image is placed,
fitted to the canvas, on its own new layer so you can draw over or under
it. Importing can be undone like any other action.

## Exporting

Choose **Export**, then a format and scale. PNG keeps transparency; JPG
produces a smaller file and fills transparent areas with the paper color.
Scales of 0.5x, 1x, and 2x are free; 3x and 4x are part of Pro, including
4x for every built-in canvas preset. Extremely large custom canvases may
have a scale refused when the result would exceed what the device can hold
in memory; the export dialog explains this and a smaller scale still works.
On Windows you choose where the exported file is saved. On Android the
system save/share sheet opens so you can save the image or send it to
another app; canceling it saves nothing, and the app says so. If the sheet closes without confirming a save, the app says that too, and canceling the Windows Save dialog also saves nothing.

## Keyboard shortcuts (Windows)

| Shortcut | Action |
| --- | --- |
| B / M / A / E | Pen, marker, airbrush, eraser |
| G / I / H | Fill, picker, pan |
| L / R / O / T | Line, rectangle, ellipse, triangle |
| [ and ] | Smaller and larger brush |
| Control Z / Control Shift Z | Undo and redo |
| Control S | Save |
| Escape | Close the open panel or dialog, or go back |

## Pro

The free version is complete for everyday drawing: every brush, layers,
four-way symmetry, shapes, fill, import, gallery, and export up to 2x. Pro
adds radial symmetry, 3x and 4x export, a saved custom palette of up to 24 colors.
No Pro checkout is configured: payment is never taken inside the app, and
the app never asks for card or wallet details. If you received a license
key from A.R.J through official channels, enter it on the Pro page to
activate it on this device. To support A.R.J, use the coffee (donate) icon
in the menu or at the bottom of the app, which opens the official donate
page: https://arj-donate.pages.dev. Only trust donation details on that
official page. Deactivating removes the entitlement from
that device only; the key remains valid.

## Data safety and privacy

Artwork, drafts, settings, and your license entitlement are stored locally on
your device. Nothing is uploaded, tracked, or shared. Removing the app or
clearing its storage deletes this local data, so export important artwork as
PNG or JPG files. Imported and stored data is validated before use, and text
is always rendered as plain text, which protects the app from malformed or
hostile files.

## Platform notes

- **Android:** the hardware Back button closes panels and dialogs first, then
  returns to the gallery, asking only when unsaved work could be lost. The
  app requests no device permissions.
- **Windows:** the app runs in a single window; launching it again focuses
  the existing window. Exported files are saved where you choose. Unsigned
  builds may show an operating-system warning until a code-signing
  certificate is applied.

## Troubleshooting

- **Drawing feels slow:** reduce the canvas size or merge layers you no
  longer need separately; very large canvases with many layers use more
  memory.
- **Saving fails:** device storage may be full. Export your artwork, then
  delete projects you no longer need from the gallery. The same warning
  appears if a recovery draft cannot be stored, and a full gallery (60
  artworks) never deletes an older artwork to make room.
- **An imported image is rejected:** check that it is a PNG, JPG, WebP, or
  GIF under 25 MB.
- **A license key is rejected:** re-enter it exactly as issued, including
  every group of characters. Keys are not case-sensitive.
- **A fill covers the whole layer:** fill works on the active layer. Draw
  the outline and fill on the same layer, or fill first and draw above it.

## Accessibility

Every control has a label and a touch target of at least 44 pixels. The app
follows your reduced-motion setting and also offers a **Reduce motion**
switch in the Studio panel. All tools work with touch, mouse, and stylus; no
feature requires pressure or a specific pointer type. Pinch zoom always has
button alternatives.

## About

ARJO Canvas 1.0.4. Copyright A.R.J. All rights reserved. Official channel:
https://github.com/ARJ-CODEX

## Bug reports and contributor credit

A person who submits a valid bug report that A.R.J verifies may opt in to public credit as a development contributor. With explicit consent, the contributor's chosen display name and GitHub profile may be listed in `CONTRIBUTORS.md` and linked from the README or guide.

Credit is never added without both verification and consent. Reporters may remain anonymous or use a pseudonym. Do not include passwords, API keys, private files, personal data, or unredacted security details in a public report. Duplicate, spam, self-promotional, abusive, or unverifiable reports are not eligible for credit.

Contributor credit is recognition only. It does not transfer ownership, copyright, licensing rights, payment rights, or project decision authority. A.R.J remains the owner of this app. A credited contributor may request correction or removal of their public credit. See `CONTRIBUTING.md` for the reporting and opt-in process.

## Back button and exiting

Back inside the app returns to the previous screen or closes the open dialog immediately. If a form has unsaved changes, or an operation is running, Back first asks whether to discard or keep editing. On the main (root) screen, the Android Back button and closing the desktop window ask Stay or Exit before the app closes, with a clear warning when unsaved work or a running operation would be lost.
