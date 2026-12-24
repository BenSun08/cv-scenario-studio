# 3D visual feasibility check · 2026-12-15

This record covers the separately authorized prototype. The English M1 contract and ADR-001 dated 2026-12-14 continue to govern future work.

## Tested artifact and environment

- Single HTML, 1,171,405 bytes. SHA-256 `74bca93d277db9067a2256fa963b5e965b98dca0e1bb5317550ce99026729378`.
- Node 24.14.0, npm 11.21.1, React 19.2.8, Three.js 0.187.0, React Three Fiber 9.8.2 and Vite 8.2.2. Installation used the reviewed lockfile and a task-owned temporary cache.
- macOS 26.7.3, Google Chrome 158.0.8127.108 headless through Playwright 1.62.1, device scale factor 1. WebGL 2 reported ANGLE Metal on Intel Iris Plus Graphics.
- [Browser script](../../../e2e/visual-prototype.cjs) and [reproduction steps](../../../README.md#visual-verification). Local evidence under `test-results/visual-3d/` includes the byte-identical HTML copy, `verification.json`, the four layout PNGs, initial view, rotation, close-up, fallback and viewport captures. A new run replaces these generated files.

## Checks

| Check | Observed result |
| --- | --- |
| Type checking and production build | Passed. One inline HTML with the root before the entry script. |
| Presentation suite | 38 passed. Independent expectations for layouts, sections, installed doors, state changes, missing doors and reset on layout change. |
| Historical suites | 16 passed separately. These exercise the retained prototypes. |
| Direct opening | Both Chrome launches used the copied file via `file://` with the browser context offline and HTTP requests intercepted. Two document loads, zero external requests observed, zero console errors or uncaught page exceptions. |
| Door combinations | Passed the matrix below in both views using real button clicks, projected status, signal values and screenshot samples. |
| Camera and controls | Drag rotation, wheel zoom, rotation and zoom buttons, all four close-ups on the articulated four-door bus, full view, restore, inert vehicle click, unchanged camera on a door toggle and technical disclosure passed. |
| Sample requests | All six direction choices and clearing passed. Checked selection before activation, keyboard Tab / Enter / Space, Door 4 noninterference and Door 2 clearing and restoring the driver reminder. |
| Failure recovery | One Chrome launch disabled WebGL before startup. A second test used `WEBGL_lose_context` on the actual running canvas with a Wheelchair alighting sample active. Doors 1, 3 and 4 stayed open on the same articulated layout. The request and recent operations survived. Door 2 remained operable in the diagram. Changing to the two-door vehicle cleared the sample and left two closed doors. |
| Responsive layout | 320 and 767 CSS px used one column, 768 and 1024 used two, 1200, 1366 and 1920 used three. No horizontal page overflow. The four-door example fit 1200×800, 1366×768 and 1920×1080 without page scrolling. |

| Screenshot at 1366×768 | Door allocation | Open in capture | 3D combinations | 2D diagram combinations |
| --- | --- | --- | ---: | ---: |
| `solo-2.png` | 1, 2 | 1 | 4 | 4 |
| `solo-3.png` | 1, 2, 3 | 2 | 8 | 8 |
| `artic-3.png` | 1, 2 / 3 | 3 | 8 | 8 |
| `artic-4.png` | 1, 2 / 3, 4 | 2, 4 | 16 | 16 |
| Total | | | 36 | 36 |

The browser check traverses each layout in Gray code order, changing one door at a time. It compares a 20×53 pixel crop per doorway within the same browser run. Each door must show different open and closed crops, and its crop must remain stable when other doors change. The samples complement visual inspection of representative screenshots. They do not certify every pixel, camera angle or customer dimension.

## Findings and limits

- **Vehicle recognition.** The two three-door bodies differ in length, axle count, articulation and the position of Door 3. The corrugated joint is visible in the whole-vehicle view and beside the rear-section entrance in close-up. The joint is static. Positions and dimensions are illustrative.
- **Presentation value.** Rotation shows depth and the relationship of doorways to axles and the joint. The diagram offers a more direct comparison of simultaneous open doors. The prototype uses discrete door leaves. It has no mechanical movement or motion simulation.
- **Corrections during verification.** The initial render briefly showed unpositioned labels. The scene now waits for the first frame before showing them, and layout switches reuse the canvas. Whole-vehicle framing adjusts for rotation after an oblique view put the nose behind the toolbar. Where perspective crowds labels, they shorten or hide. The door controls and signals remain visible.
- **Extension point.** Keep the ordered door positions separate from functional state. A future M1 projection can supply installed door IDs and states to both renderers. The sample React request and dashboard logic should stay isolated from the future order runtime.
- **Warnings.** React Three Fiber constructs the deprecated `THREE.Clock`. During the forced context-loss run, Three.js also warned that the lost-context extension was unavailable during cleanup. The actual loss had already been triggered and fallback was verified. No warning was suppressed.
- **Not verified.** Windows Edge/Chrome on target hardware, physical network disconnection, low-end GPU performance, sustained frame rates, presenter acceptance, customer vehicle accuracy, the official Side/Top raster views, M1 runtime/audio behavior, 648 activation cases and extracted ZIP rehearsal remain outside this evidence.
