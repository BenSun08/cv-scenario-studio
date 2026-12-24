# Prototype v4 — three-door imagery and passenger-direction correction

final result: blocked

## Evidence and scope

- Approved change: front/middle/rear doors (1/2/3) independently open in Side and Top views; only Wheelchair/Stroller support boarding.
- Source visual target: `.design-references/selected-revised-option-1.png` (1487 × 1058), inspected. Existing v3 layout remains the baseline. Its previous report is retained in `docs/archive/prototypes/v3-design-qa.md`.
- Raster assets and measured registration: `prototype/assets/v4-vehicle-art.json`; main agent opened and inspected generated source sheets.
- Implementation: `deliverables/CV-Scenario-Studio-Offline-Prototype-v4/CV-Scenario-Studio.html`.
- Implementation screenshot, viewport, CSS dimensions and density: unavailable. Earlier local-HTML navigation was blocked by browser security policy. No alternate server/browser/CDP workaround was attempted.
- Full-view and focused-region combined comparisons: not performed. Source-raster inspection is not browser QA.
- Required states: initial Wheelchair ACTIVE/D2 OPEN; all eight door combinations; Normal/Priority SELECTED (one centered button); Wheelchair/Stroller SELECTED (two buttons).

## Findings and iteration history

- v3 showed only D2 image changes and fixed Top View. v4 replaces both with real closed/open raster layers independently masked at each door; shared booleans drive both views and the rail. Clicking the whole image no longer toggles D2.
- v3 offered boarding for all kinds. v4 uses the same allowed-direction function for visible controls and input validation. Normal/Priority reject boarding even when the handler is invoked without a visible button.
- Top-image generations required iteration for perspective, blocked vestibules and longitudinal door positions. Selected source is `v4-bus-top-sheet-final.png`; remaining approximate cross-view geometry and generation prompts are documented in `prototype/assets/v4-art-provenance.md`. The selected view retains slight side-wall perspective, so exact CAD-equivalent geometry is not claimed.
- Blocking evidence gap: no browser screenshots, real click/keyboard/console checks or Windows offline rehearsal. Do not claim customer-demo readiness.
- Raster registration risk: separately generated rows can differ at door frames by small amounts. Per-door clipping and measured row offsets keep unrelated body regions fixed; visible seams still require inspection.

## Required fidelity surfaces

- Typography: original stack retained; door labels use Chinese door numbers plus OPEN/CLOSED. Browser font fallback, legibility and wrapping unverified.
- Spacing/layout: original stage and rails retained; labels positioned near each aperture, top labels bottom-anchored; single alighting button centered. Actual fit and responsive clipping unverified.
- Color/tokens: original dark navy/cyan foundation and passenger-kind colors retained; amber denotes open doors.
- Image quality: built-in ImageGen supplies actual silver/blue three-door bus imagery, not CSS/SVG vehicle imitations. Main agent inspected source sheets. Actual composites and cross-view geometry still need browser review.
- Copy/content: 上车/下车, front=1/middle=2/rear=3; only two supported kinds have boarding. Original Door 2-reactive output rules remain unchanged and disclosed.

## Verification

- Build: `node scripts/build_prototype_v4.mjs`.
- v4 checks: `node --test tests/prototype-v4.test.mjs`. These run the actual shipped component handlers using a hook/JSX harness, not a real DOM. Coverage includes eight raster-layer combinations, 48 legal type/direction/door combinations, direct switching, direction rejection, audio cancellation, image non-interactivity and self-contained script syntax.
- v3 regression suite remains `tests/prototype-interactions.test.mjs`; it is not silently rewritten for v4 requirements.
- Console, audible playback and keyboard checks: not performed in a browser.
- Final code/package evidence: v4 tests 7/7 and preserved v3 regression tests 9/9 passed (16 total). ZIP integrity passed; its two files match the generated HTML and README; repeat build is byte-identical. v3 files still match their original ZIP.
- v4 ZIP SHA-256: `3659d0be1bb519f1a1cb9c7febacc9400452e010e11d952170f617145b982722` (3,272,361 bytes).

## Acceptance checklist

1. Capture v4 in the user's normal browser; compare source and implementation together at matched viewport/density, full screen plus focused door/button regions.
2. Check all eight door combinations in both views, correct numbering and locations, open leaf visibility and frame seams.
3. Check one/two-button variants, explicit activation, ACTIVE switching, resets, mute and Tab/Enter/Space.
4. Rehearse the extracted package in Windows Edge offline; fix and recapture any issues before setting final result to passed.
