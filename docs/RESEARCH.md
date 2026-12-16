# ARJO Canvas — Design Research

Research summary prepared by A.R.J before building ARJO Canvas. Findings are
stated generically: this document intentionally names no competing product,
company, or person. Sources consulted in December 2026 included current
drawing-software comparisons, user-review summaries of mobile drawing apps,
and accessibility standards guidance for pointer input.

## What users praise in drawing apps

- A fast, natural brush engine with stylus pressure and smooth strokes.
- Real layers with opacity, visibility, reordering, and merging.
- Symmetry and drawing assists that make patterns and faces easier.
- A generous brush set and precise zoom for detail work.
- One-time or clearly priced ownership instead of an ongoing subscription.
- Reliable export at print-ready resolutions.

## Recurring weaknesses and complaints

1. **Paywalled basics.** In several free drawing apps, most brushes, extra
   layers, or basic tools sit behind a subscription, and repeated purchase
   pop-ups interrupt drawing. Reviewers describe this as the single largest
   source of frustration.
2. **Advertising interruptions.** Ad-supported free tiers break creative
   flow and occasionally eject users from the app.
3. **Crash data loss.** Mobile drawing apps are repeatedly reported to crash
   mid-drawing and lose unsaved artwork.
4. **Platform lock-in.** Some of the most praised tools exist on only one
   platform family, so artwork and habits cannot move between phone and
   computer.
5. **Subscription cost and learning curve.** Professional suites are
   powerful but expensive on an ongoing basis and complex for casual
   drawing.
6. **Performance with many layers.** Large canvases with many layers lag or
   crash on modest hardware; layer and canvas limits are often unclear.
7. **Storage limits.** Free cloud allowances in some apps are small enough
   that ordinary project libraries overflow them.
8. **No free tier at all.** Some highly rated apps offer neither a free
   version nor a trial, so users cannot evaluate them.

## Features commonly charged for

- Larger brush libraries and custom brush editors.
- Symmetry, rulers, and other drawing assists.
- Higher export resolutions and layered file export.
- Extra cloud storage and ad removal.
- Animation, perspective guides, and advanced effects.

## Standards applied

- Pointer Events unify mouse, touch, and stylus input, including pressure,
  so one code path serves every device.
- Touch targets of at least 44 px follow the enhanced target-size guidance
  in current accessibility standards; every gesture (pinch zoom, pan) has a
  single-pointer button alternative.
- No feature depends on hover, pressure, tilt, or a specific pointer type.
- Reduced-motion preferences are respected; focus is always visible.
- A strict content security policy, validated stored data, and text-only
  rendering protect against hostile files and markup injection.
- Offline-first design: the app must be fully usable with no network.

## How ARJO Canvas responds

| Weakness | ARJO Canvas decision |
| --- | --- |
| Paywalled basics | Every brush, layers, four-way symmetry, shapes, fill, import, gallery, and 2x export are free. Pro adds only radial symmetry, 3x/4x export, saved palettes, and priority support. |
| Ads and pop-ups | No advertising, no account, no purchase pop-ups. The Pro page is opened only by the user. |
| Crash data loss | A recovery draft is written to the device while drawing and offered for restore in the gallery. |
| Platform lock-in | One product for Android and Windows with the same interface and data model. |
| Subscription pressure | Free version is complete; Pro is a one-time license key issued by A.R.J, with no payment taken inside the app. |
| Layer performance | Clear 24-layer limit, canvas presets with a safety ceiling, per-layer offscreen canvases, capped undo history. |
| Storage limits | Projects live on the device with no artificial quota beyond device storage; export is unrestricted at free scales. |
| No way to evaluate | The free version is the evaluation: it is genuinely useful without payment. |

## Deliberate scope limits

ARJO Canvas 1.0 is a raster drawing and design studio. It does not attempt
animation timelines, vector editing, photo retouching, or cloud
collaboration; those would compromise the simplicity, performance, and
offline reliability that the research shows users value most. Layered
interchange formats are also out of scope for 1.0; PNG and JPG export cover
sharing and print.
