# ARJO Canvas — Lessons Learned

Engineering record by A.R.J. Decisions, bugs found during testing, and
reusable patterns for later applications.

## Decisions

- **One shared package, two native shells.** The drawing studio is written
  once and shipped inside an Android shell (Capacitor) and a Windows shell
  (Electron). The product is the installed app on each platform; the shared
  package is internal build input, not a website.
- **Pure core, thin renderer.** All validation, layer operations, symmetry
  math, flood fill, history, export sizing, and license verification live in
  `core.js` with no DOM access, so they are unit-tested directly in Node.
  The renderer owns canvases and pointer input only.
- **Per-layer offscreen canvases.** Each layer is its own canvas; the
  visible canvas is a composite. This keeps eraser, opacity, visibility,
  merge, and export semantics exact and simple.
- **Snapshot history.** Undo entries are serialized projects (capped at 30).
  Simpler and more reliable than inverse operations across strokes, fills,
  imports, and layer actions; blank layers compress to tiny data URLs.
- **Recovery draft.** Unsaved work is written to local storage on a short
  debounce and on page hide, then offered for restore. This directly
  addresses the most damaging complaint found in research: crash data loss.
- **Free means complete.** Pro gates only radial symmetry and 3x/4x export
  in 1.0. Everything needed for real drawing is free, with no ads and no
  purchase pop-ups.
- **License architecture without fake payment.** Keys are verified locally
  by format and checksum and stored as a device entitlement. No payment is
  processed in the app, no wallet or card details exist anywhere in the
  package, and the Pro page says so plainly.
- **Offline shell tolerates missing icons.** The service worker caches the
  core shell strictly and each binary icon optionally, so a partial package
  still installs and runs offline.

## Bugs found and fixed during development

- The first icon draft let the brush handle cross the frame edge, which
  launcher masks would crop. The brush was shortened, rotated, and moved
  fully inside the black interior, then verified under circle, squircle,
  and rounded-square masks at 96/64/48/32 px.
- A dotted gloss highlight on the icon stroke read as dirt at small sizes;
  it was removed in favour of a clean flat stroke.
- Pan dragging originally relied on pointer movement deltas, which are
  unreliable for touch. Delta tracking from the last client position is now
  the fallback, and pinch zoom cancels any in-progress stroke preview.
- Flood fill is an iterative scanline algorithm with a visited bitmap; a
  recursive fill would overflow the stack on large empty layers.

## Testing notes

- Automated tests cover the pure core (validation, hostile data, layers,
  symmetry, flood fill, history, export, licensing, settings) plus package
  checks (brand separation, language, license, manifest accuracy, CSP, no
  external resources, icon presence).
- Icon checks decode every PNG and verify dimensions, transparent corners,
  absence of white or off-white pixels, and red dominance.
- Browser checks drive the real app in headless Chromium at phone
  (390 x 844) and desktop (1440 x 1000) sizes: create, draw, shape, fill,
  layers, symmetry, undo/redo, save, gallery, export dialog, guide, Pro,
  Escape and back behavior, with screenshots inspected visually.
- The automated suite is run three consecutive times before release to
  catch flaky behavior.

## Limitations stated honestly

- Android release builds need the Android SDK and an A.R.J signing key;
  Windows installers need a code-signing certificate to avoid operating
  system warnings. Neither is embedded in the repository.
- Project storage uses device local storage, so very large libraries can
  reach the platform quota; the app reports this clearly and export remains
  available. A future version may move projects to a larger on-device
  database.
- Physical-device stylus pressure, palm rejection, and launcher icon
  rendering should be re-verified on real hardware before store release.

## Reusable patterns for later apps

- Validate every stored or imported structure through one sanitize boundary
  and render all text with textContent.
- Keep a recovery draft for any app where unsaved work can be lost.
- Ask for confirmation only when an action can actually lose data.
- Design the icon inside the maskable safe zone from the first sketch and
  generate the framing proof automatically.

## Motion and performance audit (1.0.0)

- Every click, menu, panel, modal, list, and view transition animates with
  transform and opacity only; gallery cards, tools, swatches, layers, and
  guide sections stagger in. Success toasts rise in gold, errors shake once.
- Canvas compositing is batched through requestAnimationFrame, so pointer
  events faster than the frame rate coalesce into one composite per frame.
  A 300-point stroke completes in well under half a second in headless
  Chromium at phone size.
- `prefers-reduced-motion` and the in-app Reduce motion switch both disable
  animation, including infinite pulses; this is verified in the browser
  check with emulated reduced motion.
- No interval timers exist in the app. The only timers are one-shot toast,
  hint, and draft debounce timers, each cleared before reuse; the airbrush
  animation frame loop is cancelled on pointer release or cancellation.

## Contributor credit policy

- Verified bug reporters may opt in to public credit by chosen display name and GitHub profile.
- Never publish contributor credit without both verification and explicit consent; anonymous and pseudonymous reporting must remain available.
- Keep private data, secrets, and sensitive security details out of public reports and contributor entries.
- Credit is recognition only and does not change A.R.J ownership, copyright, licensing, payment, or decision authority.

## Back law (2026-12-17)

- Root-exit prompt was missing: Android Back / desktop close exited silently. The shipped Android shell is the manual WebView shell in `native-build/build-android-shells.py`, not Capacitor, so Capacitor `backButton` listeners never fire in the APK; the shell now delegates Back to `window.__arjBack()` and the web layer asks Stay/Exit at root, with stronger wording for unsaved data or running operations. Desktop close asks through `window.__arjRequestExit()`.
- Lesson: verify which native shell actually ships before trusting framework back handlers; test root Back, dirty-form Back, and window close on a real device/desktop before release.

## Permanent-test audit group B (2026-12-17)

- DEFECT FIXED: CSP allowed `style-src 'unsafe-inline'` although no inline style attributes exist; tightened to `style-src 'self'` in index.html and mobile/www mirror, Chromium re-check clean (E2).
- DEFECT FIXED: launcher icons filled 90-100% of frame in staged APK and mobile/resources; inset to 75%, round icon added to staged APK manifest.
- Maskable icon is an intentional opaque full-bleed red background with the inner frame inside the safe circle; left unchanged.
- Maskable icon already opaque full-bleed; not regenerated (see above).
- Permanent regression tests: `tests/permanent-tests.test.mjs` (CSP/no inline styles, maskable opacity/safe circle, back-law presence, staged-APK dex completeness incl. inner classes + round icon + launcher inset, adversarial core inputs). E1 static/unit; Chromium CSP/overflow/back-dialog checks were E2 in the audit; real-phone install/launch/icon/back remains E4-pending and untested.
- Root Back verified in Chromium: single `__arjBack()` opens Stay/Exit, Back while dialog = Stay (single dialog, no stacking).
