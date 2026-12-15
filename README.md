# CV Scenario Studio · M1 Customer Demo

A Chinese-language demonstration of how a passenger request and the associated door affect a vehicle's dashboard. The application uses local illustrative data and never connects to a vehicle. It needs no account, storage, remote model, font download or server.

The owner approved the visual baseline at `dd33461`. [ADR-002](docs/decisions/002-m1-vehicle-views.md) records its adoption for M1. The [task tracker](docs/superpowers/tasks/m1-tasks.md) and [review record](docs/qa/m1-feature-reviews.md) distinguish implementation, verification and outstanding work.

## Download v0.1.0

[Offline ZIP](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip) · [SHA-256](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip.sha256) · [Release notes](CHANGELOG.md)

Use the named ZIP under Assets. The automatic source archives require a development build. The Windows target rehearsal and product owner decision remain pending. See the [verification record](docs/qa/m1-delivery-verification.md).

## Offline delivery

After `npm run package:offline`, use `deliverables/CV-Scenario-Studio-M1.zip` and its external `.zip.sha256` file. In PowerShell, compare `Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256` with the first field of the sidecar. Use **Extract All**, disconnect, and open the extracted `CV-Scenario-Studio.html` directly in Edge or Chrome. This step needs only the browser. The [bilingual guide](deliverables/m1/README.txt) and [blank Windows rehearsal form](deliverables/m1/REHEARSAL.md) are the other two entries. Save observations in a separate copy tied to the tested hash.

## Presenter walkthrough

1. Open the extracted HTML or the local `dist/index.html` after building. Start on **Order A**, **单节三门** in READY. Four presets cover two or three doors on a single section and three or four on articulated buses (2+1 and 2+2). A layout change restarts the current order. Selecting an order also resets the session, including reselection.
2. Try **Order C**, **轮椅 / Wheelchair**. SELECTED has no output. Press **上车** or **下车** to enter ACTIVE. Normal and Priority Area allow alighting only. Stroller also supports both directions.
3. Observe STOP, the 1.5 s logical buzzer, cluster indication and driver alert. Open **2 门** to stop the sound and clear the alert. Close it to start a fresh interval and restore the alert. Other installed doors affect only their own state, signal, image and event. A supplies STOP and buzzer, B adds the indication and C adds the alert.
4. Drag to orbit, scroll to zoom or use the camera buttons. Choose an installed door to see it up close. **全车** and **恢复镜头** restore the framing. The image cannot operate a door. **侧视 Side** and **俯视 Top** use registered raster layers from the same geometry. Top removes the roof and uses a slight tilt to expose the doors. WebGL failure leaves both alternatives usable without resetting the demonstration.
5. **功能复位** keeps the selection, doors and history. Choosing another type also clears the active function. **演示复位** starts fresh with the current order and layout. Reload resets to the default session.
6. **静音** controls playback independently of the logical buzzer. Unmuting can resume an active interval. **Blocked** means playback failed. **Available** reflects browser playback, without checking speaker volume. Expand **Signal / I/O** to read raw values and **Event Log** to see numbered, timestamped changes, newest first.

Stroller ON/OFF, passenger-operated opening and door release remain outside M1. See [ADR-001](docs/decisions/001-vehicle-layouts-and-market-controls.md).

## Run the project

Use Node **24.14+ within major 24** and npm **11**. Use `.nvmrc` with nvm if available. Run `npm ci` in this directory to install exactly the reviewed lockfile. The initial install generally needs network access. Use a temporary `npm_config_cache` if needed. Do not change ownership of an existing cache.

| Command | Result |
|---|---|
| `npm run dev` | Starts a development server on loopback. Stop it with Ctrl+C. |
| `npm run assets:vehicle` | Regenerates the eight registered sheets with a WebGL 2 capable Chrome. Ordinary builds use the committed [assets](src/assets/vehicle/README.md). |
| `npm run typecheck` | Checks application, tests and tools with TypeScript. |
| `npm test` | Runs M1 config, runtime, adapter and presentation tests including all 648 activations. |
| `npm run test:dev` | Runs Chrome against a temporary loopback Vite server for React Strict Mode, suspension, restore and unmount checks. |
| `npm run test:prototype` | Runs historical v3/v4 Node tests separately. |
| `npm run build` | Checks types, configuration and raster integrity, then embeds the application in `dist/index.html`. |
| `npm run package:offline` | Runs the build, checks embedded resources, writes the three-entry ZIP and its SHA-256 file. |
| `npm run verify:package` | Checks the existing archive against its hash, directory and local names, CRCs, a fresh extraction, current build, guide and form. |
| `npm run test:package` | After packaging, runs the separate Node archive and resource tests including damaged inputs. |
| `npm run test:browser` | After packaging, freshly extracts and verifies the archive and runs the offline Chrome suite. |
| `npm run verify` | Runs the M1 tests and historical tests separately, then package/build with typecheck, archive verification and negative tests, Strict Mode checks and the direct-file browser suite. Stops at the first failing command. |
| `npm run preview` | Serves that build locally for development. |

### Visual verification

After `npm ci`, run `npm run verify` with a locally installed Google Chrome supporting WebGL 2. The developer check starts a temporary loopback Vite service for React development lifecycle tests. The customer-file tests use no server. For a browser-only repeat after packaging use `npm run test:browser` or `npx playwright test --project=chromium`. Set `CV_BROWSER` to choose another installed Chromium channel supported by Playwright.

Each run replaces `test-results/m1-browser/`. Open `door-states.html` there to compare 3D, Side and Top for all 36 door combinations. Inspect `browser-evidence.json` for the ZIP and HTML digests, browser version, offline requests, warnings and errors. Two marked tests intentionally open invalid startup fixtures. All other cases use the extracted file directly. Results apply only to the tested archive. Keep its hash with any rehearsal notes.

The [historical verification](docs/qa/visual-3d.md) and `node e2e/visual-prototype.cjs` apply only to the approved prototype. To reproduce it, build `dd33461` separately with Chrome and Playwright 1.62.1 available to Node. Its output replaces `test-results/visual-3d/` in that checkout.

## Architecture and status

- `src/config` validates twelve explicit bindings, directions, output maps and layout registration at build and startup. `src/main.tsx` checks every embedded image before controls appear.
- `src/runtime` is the pure lifecycle, matrix, event and timer-identity implementation. `src/adapters` handles elapsed time, cancellable callbacks, playback attempts and immutable snapshots. The local half-second 16 kHz mono PCM loop in `src/assets/buzzer.wav` was synthesized for this project from 800 Hz and 1200 Hz tones.
- `src/presentation/project-runtime.ts` derives every display from the same session. `src/visual/App.tsx` subscribes to the controller. `VehicleStage.tsx` handles view selection, camera and fallback. `Scene.tsx` renders the geometry with React Three Fiber. `VehicleView.tsx` paints the registered sheets independently of WebGL.
- The local suite covers 880 M1 tests, 16 historical tests, typecheck, the single-file build, 38 packaging checks, React development lifecycle checks and [53 Chrome cases](docs/qa/m1-browser-qa.md). These include 51 cases on the verified archive and two intentionally damaged startup fixtures.
- See the [delivery report](docs/qa/m1-delivery-verification.md) for the exact ZIP and HTML digests, tested environment and outstanding Windows and product-owner decisions. The ZIP, external checksum and local extracted copy are generated files. After a rebuild, verify the new archive and extract it into a fresh directory before using it.

## Source of truth

- [Normative English specification](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md), revision 2026-12-15.
- [Implementation plan](docs/superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md), revision 2026-12-15.
- [Chinese specification translation](docs/superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design-zh-CN.md).

The English specification governs M1 behavior. Older DOCX exports (retained in Git history) and prototype behavior can differ from this revision. In particular, do not copy v4's reversed Order C Driver Alert rule or its Normal-specific output exception.

The implementation uses Node 24.14.0 and npm 11.21.1. The application and test dependencies are pinned in the lockfile.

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

This project is licensed under the [MIT License](LICENSE), copyright 2026 BenSun08. Third-party dependencies retain their own licenses. The HTML embeds notices in `template#license-notices`. Fiber's npm archive omits its license, so builds read the [local text](docs/licenses/react-three-fiber-9.8.2.txt) from the [upstream v9.8.2 tag](https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/LICENSE). JSZip 3.10.1 (MIT option), parse5 8.0.0 (MIT) and the already locked Lightning CSS 1.33.0 (MPL-2.0) are development tools used for packaging and verification. See [M1 geometry and assets](src/assets/vehicle/README.md) and [historical v4 artwork](prototype/assets/v4-art-provenance.md).
