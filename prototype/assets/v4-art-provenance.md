# v4 bus imagery

Built-in ImageGen was used (not the API/CLI fallback). All selected PNGs are copied unchanged into this workspace; the build embeds them into the offline HTML.

## Selected side view

- File: `v4-bus-side-sheet.png` (1536 × 1024).
- Original: `/Users/ben/.codex/generated_images/01a0703f-2c01-7133-b0d3-b550103db0d6/exec-fa2d5c73-a917-408d-bdb3-00dc98f90191.png`.
- Prompt: Production sprite sheet for an offline vehicle simulator, not UI. Two horizontal copies of the same true side-view silver city bus, blue lower stripe, black windows, blue seats, front right, solid dark navy background. Exactly three doors, rear/middle/front separated from two wheels. Upper all closed; lower all open with visible apertures, steps and inward-folding leaves. Invariant camera/geometry/lighting outside doors. No labels, logos, people, ramps or exterior swing leaves. Existing selected-revised-option-1.png was supplied as the industrial-material reference.
- Main agent inspected the sheet. Registration: 437 px vertical offset (image-pixel comparison on unchanged rear body supported 437; initial visual estimate 438). Per-door clips recorded in the JSON manifest.

## Selected top view

- File: `v4-bus-top-sheet-final.png` (1536 × 1024).
- Original: `/Users/ben/.codex/generated_images/01a057ca-3f7e-7591-a5c7-7678f513672c/exec-573950b5-4439-4ff4-b01b-eac3e07b0420.png`.
- Prompt: Matching overhead roofless sprite sheet of the three-door side-reference bus. Two identical buses stacked, front right/driver at right upper corner. Top all doors closed; bottom all open. Front entrance near windshield, middle entrance midbody, rear entrance behind rear axle. Requested centers x1337/779/310, narrow vestibules on lower side; small rear engine only, blue seats between clear vestibules, continuous gray aisle, no people. Silver-blue exterior, navy background. Closed leaves bridge the sill; open leaves expose thresholds. No UI, words, numbers or arrows; maintain closed/open body geometry.
- Input reference: selected side-view sheet only, avoiding the earlier incorrect top layout.
- Main agent inspected the sheet. Actual approximate door centers are x1248/791/374; clip boxes follow actual pixels, not requested coordinates. Registration is 400 px vertically, also supported by image-pixel comparison on unchanged bodywork. Top logical crop height536 leaves room for labels while excluding the next bus.
- Visual limitations: the generated overhead view has some side-wall perspective and approximate rather than CAD-identical longitudinal proportions relative to the side view. Both clearly have front/middle/rear entrances with clear doorways, but exact engineering-layout equivalence is not claimed. Browser inspection of mask edges and perceived door positions is still required.

## Rejected iterations archived in Git history

The following unused PNGs were removed from the current checkout during repository cleanup. Their original files remain recoverable from commit `a7875d9`; neither is referenced by the manifest or embedded by the build.

- `v4-bus-top-sheet.png`: open doorways clear but locations too centralized compared with side view.
- `v4-bus-top-sheet-aligned.png`: targeted edit did not sufficiently correct those positions; not embedded.
- Other rejected generations remain in the default generated-images location and are not workspace dependencies.

The manifest describes source-pixel registration and rectangular clipping of real raster door content. No CSS/SVG vehicle art is substituted. This is discrete state visualization, not continuous mechanics or a specific production vehicle.
