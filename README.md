# CV Scenario Studio

An offline customer demo for explaining how passenger requests and door states affect vehicle outputs. The target is a guided demonstration on a Windows laptop using Edge or Chrome.

## Current progress

**Approved 3D baseline · 2026-12-15.** The owner accepted `dd33461` as the visual and interaction baseline for M1. See [ADR-002](docs/decisions/002-m1-vehicle-views.md) and the [task tracker](docs/superpowers/tasks/m1-tasks.md). Stage 1 now includes the fixed M1 configuration, four registered vehicle layouts and startup/build guards. The files under `deliverables/` remain historical.

Build with `npm run build` after installation, then open **`dist/index.html`** directly in Chrome. This single file includes the application, styling and procedural vehicle geometry. It needs no model downloads, server, account or storage. The UI is in Chinese.

### Presenter walkthrough

1. Start on **单节三门** with all doors closed. Use **车型选择** to compare single-section two- and three-door buses with articulated three- and four-door buses. The articulated split is 2+1 or 2+2. Vehicle dimensions and door positions are illustrative.
2. Toggle individual doors under **车门控制**. Amber marks open doorways. Drag to orbit, scroll to zoom, or use the arrow and zoom buttons. Choose a numbered camera for a close-up. **全车** and the framing icon restore the full view. Clicking the bus never operates a door.
3. Switch to **2D 状态图** and back. Both views use the same installed doors. When WebGL 2 is unavailable at startup or the running context is lost, the diagram remains operable. Reloading starts a fresh session and retries 3D.
4. Under **乘客请求 · 示例**, select **轮椅** and press **下车**. Only Wheelchair and Stroller also offer boarding. Selection alone does not activate a request. The sample dashboard shows a fixed zero speed, STOP and the active request. Opening Door 2 clears the sample driver reminder. Closing it restores the reminder while the request remains active. Other doors only affect their own state, image and operation record.
5. **清除请求** keeps the selected passenger and doors. Changing passenger clears the request. **重置演示** clears the doors, selection, request and recent operations on the same bus. Choosing a different bus also starts fresh. **技术详情** expands or collapses the door signals and last three operations.

The dashboard and requests illustrate presentation only. This screen still uses sample requests. The pure A/B/C reducer is tested separately. The controller, audio adapter and shared presentation model (including all 36 door combinations and 18 activations) are unit-tested. UI playback wiring remains pending. The emergency diagram does not meet M1 Side/Top raster requirements.

## M1 scope — 2026-12-15

M1 lets a presenter choose a vehicle separately from Order A/B/C. The four presets are single-section two-door, single-section three-door (default), articulated three-door and articulated four-door. Number doors from the front across both sections. Each preset exposes only its installed doors. The twelve shared sample bindings still react to Door 2. Changing the vehicle restarts the current order with all installed doors closed. Changing the view preserves the demonstration.

Side and Top must work offline for all four layouts. The approved 3D model supplies the geometry for both views. Eight registered two-frame sheets now exist. See [asset production](src/assets/vehicle/README.md). Integration into the running views is pending.

M1 includes Stroller boarding and alighting. Passenger door release, self-opening buttons and stroller ON/OFF are separate candidates for M2 discovery. Confirm each against a specific operator and order before assigning behavior. See [ADR-001 — 车型与市场控制取舍](docs/decisions/001-vehicle-layouts-and-market-controls.md).

Planned checks cover 36 layout/door combinations in each of 3D, Side and Top and 648 runtime activations. Offline rehearsal requires the same extracted package in both Windows Edge and Chrome. These M1 checks remain pending independently of the visual experiment.

## Run the project

Use Node.js **24.14 or newer within Node 24**, with npm 11. The `.nvmrc` file selects Node 24 for developers who use nvm; nvm is optional. Dependency installation requires internet access.

Open a terminal in this repository and run:

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. You should see **CV Scenario Studio** and the single-section three-door vehicle. Stop the development server with Ctrl+C.

`npm ci` installs the dependency versions recorded in `package-lock.json`. After the initial installation, you can normally start directly with `npm run dev`.

## Check and build

| Command | What it does |
| --- | --- |
| `npm run assets:vehicle` | Regenerates Side and Top sources using a WebGL 2 capable Chrome. Ordinary builds use the checked-in files. |
| `npm run typecheck` | Checks TypeScript without generating files. |
| `npm test` | Runs the scoped Vitest suites. The first presentation suite covers the visual vehicle state. |
| `npm run test:prototype` | Runs the existing historical prototype tests separately. |
| `npm run build` | Checks types, then bundles the prototype into `dist/index.html`. |
| `npm run preview` | Serves the production build locally after building. |

### Visual verification

The direct-file check runs separately from Vitest. It uses an installed Google Chrome and Playwright available to Node. For example, on macOS with Node 24 and npm 11, use an isolated test-tool directory if Playwright is missing. These optional tools are only used for verification.

```sh
npm run build
tools_dir=$(mktemp -d)
npm install --prefix "$tools_dir" --no-audit --no-fund playwright@1.62.1
NODE_PATH="$tools_dir/node_modules" node e2e/visual-prototype.cjs
```

The script copies the built HTML to `test-results/visual-3d/CV-Scenario-Studio-3D.html`, opens that file offline, checks interactions, captures PNGs and writes `verification.json` on success. Both output directories are Git-ignored. See the [visual verification record](docs/qa/visual-3d.md) for the tested build, actual checks, warnings and pending work.

### Step 1 verification — 2026-09-09

- `npm run build`: passed, including `tsc --noEmit`; generated one `dist/index.html` of approximately 192 KB with JavaScript and CSS embedded.
- `npm test`: runner started successfully and reported zero test files, as expected for this increment.
- `node --test tests/prototype-interactions.test.mjs tests/prototype-v4.test.mjs`: all 16 historical tests passed before implementation; those files were not changed.
- Local development page: title, startup content, and layout inspected in the Codex browser; no captured console errors or warnings.
- Direct `file://` browser verification: pending because the browser tool blocks local-file navigation. Static output inspection confirmed embedded scripts/styles and a module script that executes after document parsing. This does not replace a direct-file browser test.
- Dependency tree and lockfile versions matched; README links resolved; `git diff --check` passed.

The installation used a temporary npm cache. When registry connections reset, preferring IPv4 for the installation process allowed it to finish; no system network settings or user-cache ownership were changed.

## Understand the files, step by step

1. **`package.json`** names the tools and commands. **`package-lock.json`** records their exact resolved versions so another developer can reproduce the installation.
2. **`index.html`** provides the empty `root` element. The startup script appears after that element.
3. **`src/main.tsx`** mounts `src/visual/App.tsx`. The app owns the shared display state. `vehicle.ts` supplies geometry anchors and independent door updates. `VehicleStage.tsx` owns view selection and fallback. `Scene.tsx` renders the Three.js geometry from `bus.ts` and `geometry.ts` through React Three Fiber. `Diagram.tsx` draws the matching schematic.
4. **`src/styles/app.css`** defines the responsive three-, two- and one-column layouts, using local system fonts.
5. **`tsconfig.json`** catches type mistakes. **`vite.config.ts`** controls the development server and embeds the production JavaScript/CSS in one HTML file.
6. **`vitest.config.ts`** keeps the presentation tests and future M1 suites separate from historical prototype and build-dependent packaging tests.

Conceptually: `index.html` → `src/main.tsx` → visible page. During a build, Vite gathers the page, React, and styles into `dist/index.html`.

Create domain, configuration, runtime, adapter, and component folders only when their first real files are implemented. Avoid empty placeholder modules.

## Pending after prototype review

The fixed package validates all bindings, directions, vehicle registration and output maps. `npm run build` checks the package and PNG hashes. `npx playwright test --project=chromium e2e/startup.spec.ts` verifies that an invalid isolated bundle cannot enter the UI. The pure runtime now resolves all 648 activation cases and owns semantic events and timer identities. `npm test -- tests/runtime` exercises these transitions without a browser. Run `npm test -- tests/adapters` to verify monotonic event time, timer ownership, cancellation and playback generations. The local half-second 16 kHz mono PCM loop in `src/assets/buzzer.wav` was synthesized for this project from 800 Hz and 1200 Hz tones. These checks do not verify speakers.

After each feature, update this README with what works, how to run it, what checks were performed, and what is still pending. Update AGENTS.md only when implementation introduces a useful lasting instruction.

## Source of truth

- [Normative English specification](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md), revision 2026-12-15.
- [Implementation plan](docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md), revision 2026-12-15.
- [Chinese specification translation](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design-zh-CN.md).

The English specification governs M1 behavior. Older DOCX exports (retained in Git history) and prototype behavior can differ from this revision. In particular, do not copy v4's reversed Order C Driver Alert rule or its Normal-specific output exception.

Compatibility references: [Vite setup requirements](https://vite.dev/guide/), [Vitest requirements](https://vitest.dev/guide/), and official npm package metadata. The local toolchain was selected against Node 24.14.0 and npm 11.9.0; installed dependencies are pinned in the lockfile.

## Repository housekeeping

The user-authorized cleanup keeps the current English/Chinese Markdown specification, implementation plan, selected design/vehicle artwork, and historical QA records. Prototype v2/v3/v4 HTML and README files remain: the v3 build reads v2, the v4 build reads v3, and historical tests read v3/v4.

Removed from the current checkout:

- Five generated DOCX exports and two duplicate Markdown copies; authoritative documents remain under `docs/`.
- Three prototype ZIPs containing copies of the retained prototype folders. Open the retained HTML directly; the historical README extraction instructions apply when using an archived ZIP.
- Two rejected top-view images and the unused earlier design option. Selected artwork and provenance remain.
- Four tracked macOS `.DS_Store` files and one Python bytecode cache were removed from Git's index; local cache files may still exist.

This reduced tracked file content from about **23.91 MiB to 12.46 MiB (48%)**. Removed material is recoverable from commit `a7875d9`. Git history was not rewritten, so existing `.git` storage and full-history clone size do not shrink by that amount. `node_modules/` and `dist/` also remain local and are not part of these tracked-size totals.

`.gitignore` excludes dependencies, build/test output, macOS/Python caches, generated DOCX files under `docs/` and at the top of `deliverables/`, and ZIP archives at the top of `deliverables/`. Source files, selected assets, LICENSE, and the lockfile stay tracked. Git ignore rules do not automatically untrack previously committed files.

To check for that problem, run:

```sh
git ls-files -ci --exclude-standard
```

Expected: no output. To see the rule responsible for ignoring a particular path:

```sh
git check-ignore -v node_modules/react/package.json dist/index.html
```

## License

This project is licensed under the [MIT License](LICENSE), copyright 2026 BenSun08. Third-party dependencies retain their own licenses; generated vehicle artwork provenance is documented in [the asset notes](prototype/assets/v4-art-provenance.md).
