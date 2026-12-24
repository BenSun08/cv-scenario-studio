# Prototype v3 — scoped controls update

final result: blocked

## Evidence and scope

- Source visual truth: `.design-references/selected-revised-option-1.png`, opened and inspected; 1487 × 1058 px. Source code/package: `deliverables/CV-Scenario-Studio-Offline-Prototype-v2/`.
- Implementation: `deliverables/CV-Scenario-Studio-Offline-Prototype-v3/CV-Scenario-Studio.html`.
- Implementation screenshot: unavailable. The in-app browser refused the original local HTML URL under its security policy. No alternate browser, local server, CDP or rendering workaround was attempted.
- Viewport / implementation pixels / CSS dimensions / device density: unavailable; no browser viewport was established.
- Intended comparison state: Wheelchair ACTIVE, Door 2 OPEN, Door 1/3 CLOSED, technical drawer open; additional SELECTED states for all four passenger types.
- Full-view and focused-region comparisons: not performed. Separate source inspection and code checks do not establish a visual match.

## Findings

- Blocking evidence gap: the implementation cannot be visually accepted until a rendered screenshot and browser interaction checks are available. No claim of visual fidelity or browser-complete operation is made.
- Intentional scope change: scenario switching now clears old outputs/sound and enters SELECTED, preserving environment state; no Functional Reset prerequisite. Same-scenario clicks do not clear an active request.
- Intentional UI change: three independent door controls and scenario-specific boarding/alighting controls replace the single-door/generic-trigger controls.
- Explicit prototype limitation: original raster assets animate Door 2 only. Door 1/3 state is represented with synchronized badges and signals, not new animations. Order C continues to evaluate Door 2 only. Boarding/alighting are distinct directions using the existing output rules, not newly authored production scenarios.
- Existing header, central stage, vehicle imagery, technical drawer and unrelated controls remain in scope-preserving form. Existing responsive behavior is not certified.

## Required fidelity surfaces

- Fonts / typography: source inspected; original font stack retained, compact labels added. CJK fallback, wrapping, weights and real rendered sizes remain unverified.
- Spacing / layout: original stage and rail widths retained. Door controls are a 3-column group and passenger buttons a 2-column group; reset/output row density adjusted to accommodate them. Fit, clipping and focus rings still require browser verification.
- Colors / tokens: dark navy/cyan foundation retained. Passenger buttons use distinct red/cyan/amber/lime hues, explicit icons/text, different corner treatments; boarding uses dashed outline and alighting filled solid outline. Contrast/rendering remains unverified.
- Image quality / assets: original embedded raster assets and bundled icon library retained. No replacement art generated. Actual rendering/crop verification pending.
- Copy / content: new controls include Chinese labels and English technical names. New event logs retain passenger type, direction and independent door identity. The output-rule limitation is visibly explained under the doors.

## Verification performed

- `node scripts/build_prototype_v3.mjs`: asserted source transformations build a standalone HTML from the untouched v2 baseline.
- `node --test tests/prototype-interactions.test.mjs`: shipped component handlers tested in a minimal hook/JSX harness, not a real DOM/browser. Covers direct switching, independent doors, four styles and both directions, audio cancellation, resets, all 64 type/direction/door combinations, and static offline/script checks.
- These checks do not replace React/browser integration, keyboard operation, audible playback or visual inspection.
- Console errors: not checked in a browser.
- Final checks: 9/9 handler/static tests passed (including 64 combinations); `unzip -t` passed; both archive entries match the verified files; all four embedded image payloads are byte-identical to v2; a repeat build is byte-identical.
- ZIP SHA-256: `c83b41893c7368aeaff044f60681a9cee49ef74a7c2e9a99ab8056f2126a3785`.
- Comparison history: no visual comparison iteration possible; no visual pass claimed.

## Acceptance checklist

1. Open the extracted v3 HTML in the user's normal browser and capture the initial state and four SELECTED control variants.
2. Compare source and implementation together at equal viewport/density; inspect full layout and focused right-rail/left-palette regions.
3. Check direct ACTIVE switching, all door toggles, boarding/alighting direction labels, Functional Reset, Demo Reset and sound cancellation.
4. Check Tab/Enter/Space, focus visibility and common laptop resolution; verify in Windows Edge offline before customer use.
5. Resolve any visual issues, recapture and compare before changing `final result` to `passed`.
