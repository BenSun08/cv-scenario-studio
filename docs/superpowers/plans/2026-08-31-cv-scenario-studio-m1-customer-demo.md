# CV Scenario Studio M1 Customer Demo Implementation Plan

> The [task tracker](../tasks/m1-tasks.md) records feature dependencies, branches, commits, checks and outstanding review work. Use the current user instruction for scope and permissions.

**Revision:** 2026-12-15. Adopt the approved 3D view alongside four pairs of registered Side/Top rasters. Existing document paths stay stable.

**Goal:** Deliver an offline Customer Demo with four selectable layouts, twelve order/request bindings, direction-aware activation, independent door controls, synchronized views and verifiable acceptance.

**Architecture:** Explicit typed configuration feeds one pure reducer. A thin controller injects time and runs cancellable timer/audio effects. Pure projections supply React views; one embedded HTML is packaged and tested after extraction.

**Tech Stack:** TypeScript, React, Three.js, React Three Fiber, Vite, Vitest, Playwright, `vite-plugin-singlefile`, JSZip, parse5, Lightning CSS and embedded raster/audio assets. Prefer Node 24.14+ (24.x) with npm 11. For existing Node 20 environments, use 20.19+ (20.x) with npm 10 and the reviewed lockfile.

**Spec:** [Normative English specification](../specs/2026-08-31-cv-scenario-studio-product-architecture-design.md), revision 2026-12-15. [Chinese translation](../specs/2026-08-31-cv-scenario-studio-product-architecture-design-zh-CN.md). All `REQ-01`–`REQ-24` definitions belong to the spec; this plan maps them to work and evidence.

## Global constraints

- M1 contains the Customer Demo only; no authoring, persistence, backend, vehicle integration or general rule engine.
- Offer `solo-2`, `solo-3` (default), `artic-3` and `artic-4` on every order. Keep twelve explicit bindings, eighteen legal activations and one active request. Derive the installed doors from the layout ID.
- Keep Stroller boarding/alighting in M1. Defer self-service door release, passenger opening and stroller ON/OFF to separate M2 discovery per [ADR-001](../../decisions/001-vehicle-layouts-and-market-controls.md). No country-specific defaults or placeholder inputs.
- Selection never activates outputs. Different-type switching clears the old function; same-type selection is a no-op. Activation takes direction and is accepted only in SELECTED.
- Use the normative A/B/C matrix, including Order C Driver Alert clearing on Door 2 OPEN. Do not copy v4's reversed alert rule or its Normal-specific output exception.
- Keep pure state transitions, shared projections, narrow timer/audio effects and extracted-file offline verification.
- For this M1 delivery, keep main at the approved prototype. Use local feature branches, test-first checkpoints, independent reviews of fixed ranges, fixes and rechecks before integration into `codex/m1-integration`. Preserve review history and separate remote actions from local work.
- Preserve retained v2/v3/v4 prototype HTML/README files, scripts, tests and QA records. Duplicate ZIP/DOCX exports and rejected artwork were removed in the user-authorized cleanup. Use retained prototypes as references, not as revised M1 acceptance evidence.

## Repository baseline and responsibility map

The `dd33461` starting point includes tooling, an approved 3D visual prototype and historical prototypes. Reinspect each path before creating or modifying it. Preserve user work.

All paths below are repository-relative. Inspect applicable `AGENTS.md` instructions before changing files. Do not overwrite unrelated untracked work.

| Area | Planned files | Responsibility |
|---|---|---|
| Tooling | `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html` | Compatible pinned toolchain, typecheck, focused tests, single-file build |
| Contracts/config | `src/domain/types.ts`, `src/domain/commands.ts` (including effects), `src/config/m1-package.ts`, `src/config/validate-package.ts` | Spec model, commands, effects, explicit bindings, validation |
| Runtime | `src/runtime/reducer.ts` (including initialization), `src/runtime/events.ts` | Pure initialization, transitions, semantic events and timer ownership |
| Controller/effects | `src/adapters/runtime-controller.ts`, `src/adapters/timer-adapter.ts`, `src/adapters/audio-adapter.ts`, `src/assets/buzzer.wav` | Clock injection, stable snapshots, cancellation, optional playback |
| Presentation/assets | `src/presentation/project-runtime.ts` (including projection types), `src/assets/vehicle-layout.ts`, `src/assets/raster-images.ts`, `src/assets/vehicle/**` | Derived view data, fixed registered raster layers |
| UI | `src/main.tsx`, `src/visual/App.tsx`, `src/visual/{Scene,VehicleStage,VehicleView,Profile,Icon}.tsx`, presenter components in `src/visual/`, `src/styles/app.css` | Accessible controls and synchronized display |
| Automated evidence | `tests/config/**`, `tests/runtime/**`, `tests/adapters/**`, `tests/presentation/**`, `tests/fixtures/m1-expectations.ts`, `tests/packaging/**`, `e2e/**` | Layer-specific assertions and offline browser flows |
| Packaging/records | `scripts/package-offline.mjs`, `scripts/verify-package.mjs`, `scripts/verify-resources.mjs`, `scripts/license-notices.ts`, `deliverables/m1/{README.txt,REHEARSAL.md}`, `docs/qa/m1-browser-qa.md`, `README.md` | Archive, verification, pending/completed evidence and instructions |

Use one `VehicleView` parameterized by `side`/`top` when their rendering logic is shared. Keep small projections together; split modules only when responsibilities require it. No general component catalog or layout framework is needed.

**3D and registered views.** Retain `src/visual/VehicleStage.tsx` and the React Three Fiber scene using local primitives for all four presets. See [ADR-002](../../decisions/002-m1-vehicle-views.md). Match section and door IDs to the shared projection. Test camera changes, 36 door combinations, unavailable WebGL and context loss during ACTIVE. Fall back to the matching Side/Top without dispatch, lost history or timer restart. Verify the extracted file without model downloads. Require rendered pixel evidence in all three views.

## Stage 1 — Application skeleton and configuration contract

The startup skeleton and original sample interactions supply the visual baseline. Prepare the geometry and registration before validating the complete package.

**Depends on:** implementation authorization and a fresh repository inspection.

**Covers:** REQ-01/02/03/04/14/16/22/23/24; establishes the build boundary for REQ-19.

**Create or update as needed:** Tooling and Contracts/config files in the map, `src/main.tsx` for validation, `src/assets/vehicle-layout.ts`, required `src/assets/vehicle/` files, `tests/config/{validate-package,m1-package,vehicle-layout}.test.ts` and `tests/fixtures/m1-expectations.ts`.

**Interfaces:**

| Export | Contract |
|---|---|
| Domain types | `LayoutId`, `VehicleLayout`, `OrderId`, `BindingId`, `DoorId`, `DoorState`, `RequestKind`, `Direction`, `Lifecycle`, `OutputState`, `Order`, `OrderScenarioBinding`, `M1Package`, `RuntimeState`, `SemanticEvent`, `TimerToken`; fields/enums follow spec Sections 1.3, 2, 3 and 5 |
| `m1Package` | `M1Package` containing four layouts, exactly twelve explicit bindings and the shared direction/label definitions |
| `allowedPassengerDirections(pkg, kind)` | `(M1Package, RequestKind) => readonly Direction[]`; UI and reducer call the same function |
| `validatePackage(pkg)` | `(M1Package) => readonly ValidationIssue[]`; issue contains `code`, `path`, `message` |
| `assertValidPackage(pkg)` | `(M1Package) => M1Package`; throws a readable aggregated startup error on issues |
| `validateVehicleLayout(layout)` | Check section allocation, exact door set and all-closed defaults against REQ-23, source sizes, positive crops, normalized masks and unique matching anchors in both views. Package validation checks all four IDs exactly once and every binding's related door on every layout |

Define commands once in `src/domain/commands.ts`. `RuntimeCommandInput` is the seven public UI commands in REQ-06; `RuntimeCommand` adds `elapsedMs` to each union member and includes the internal timeout command. `PRESS_TRIGGER` requires `direction`; never leave a directionless overload. Use a discriminated `RuntimeState` union to enforce READY/SELECTED/ACTIVE selection/direction invariants where practical.

- [x] Inspect current files and official dependency compatibility; create tooling with a lockfile. Do not change the user's npm cache; a temporary cache may be used if permissions prevent installation.
- [x] Configure `npm test` as `vitest run` for M1 config/runtime/adapters/presentation suites only. Exclude legacy prototype `node:test` suites and build-dependent packaging suites from this default pass.
- [x] Write independent fixture expectations from spec REQ-03/04/23: twelve explicit binding rows, six allowed direction cases per order, exact enum outputs, four layouts with all installed doors CLOSED and 1500 ms duration. Do not import production output maps into expected values.
- [x] Add invalid cases for each REQ-16 validation rule. Assert diagnostic code and owning path; avoid freezing entire prose messages. Confirm these tests fail because the required validator/config behavior is missing before implementing it.
- [x] Implement the minimal types, explicit package, shared direction function and validators. Keep `initialDoorStates` on the layout. Test missing, duplicate, extra and misassigned sections or doors, including confusing the two three-door bodies.
- [x] Produce orthographic Side and cutaway Top images from the same geometry for all four layouts. Commit the rasters, masks, anchors, provenance and a reproducible production command. Validate them against the installed doors. Keep the v4 reference artwork intact.
- [x] Implement a startup error boundary that disables interaction on validation failure. Make the production build run config validation before bundling; a test/build error must propagate a nonzero exit status.
- [x] Run focused checks and a skeleton single-file build. Verify all actual assets are embedded and script execution occurs after `#root` exists.

Stage checks:

```bash
npm run typecheck
npx vitest run tests/config
npm run build
```

Expected: checks pass; missing/invalid fixture data fails validation; the skeleton builds without external assets. This is not yet a functional demo.

## Stage 2 — Runtime, transitions and owned effects

**Depends on:** Stage 1 contracts/configuration.

**Covers:** REQ-05/06/07/08/09/10/15/17/18 and runtime/controller portions of REQ-20.

**Create:** Runtime and Controller/effects files in the map; `tests/runtime/{lifecycle,activation-matrix,door-reactivity,timer-ownership}.test.ts`; `tests/adapters/{runtime-controller,audio-adapter}.test.ts`.

**Interfaces:**

```ts
createInitialState(pkg: M1Package, orderId: OrderId, layoutId: LayoutId,
  elapsedMs: number, nextTimerSequence: number): RuntimeState
reduceRuntime(pkg: M1Package, state: RuntimeState,
  command: RuntimeCommand): ReducerResult
```

`ReducerResult` contains `state`, `effects: readonly RuntimeEffect[]`, and optional `feedback`. Define `RuntimeEffect` as `SCHEDULE_BUZZER_TIMEOUT` with binding/token/delay, `CANCEL_BUZZER_TIMEOUT` with token, `START_AUDIO`, or `STOP_AUDIO`. First initialization uses timer sequence 1; resets and order changes preserve the current next sequence. The reducer never resets timer identity while the controller remains alive.

`TimerAdapter` exposes `schedule(token, delayMs, callback)`, `cancel(token)` and `cancelAll()`. `AudioAdapter` exposes `play(): Promise<'Available' | 'Blocked'>` and `stop(): void`; app mute is owned by the controller. Adapters must tolerate repeated cancel/stop and invalidate pending playback attempts on stop.

`createRuntimeController(pkg, { now, timer, audio })` is the injected constructor; `createBrowserRuntimeController(pkg)` supplies browser adapters. Both return `RuntimeController` with `dispatch(input)`, `setMuted(boolean)`, `getSnapshot()`, `subscribe(listener)` and `dispose()`. Public dispatch cannot send `BUZZER_TIMEOUT`; the timer callback enters a private internal dispatch path.

`RuntimeControllerSnapshot` contains `state`, optional `feedback`, `muted`, `audioAvailability: 'NotAttempted' | 'Available' | 'Muted' | 'Blocked'`, and `revision`. Cache it between changes for `useSyncExternalStore`; unrelated reads must return the same object. Audio feedback updates must not mutate `RuntimeState`.

- [x] Write lifecycle tests directly from the REQ-06 table, including invalid IDs, cross-order binding selection, same-type no-op, ACTIVE direction rejection and preservation of doors/events on different-type selection. Confirm meaningful failures before implementing transitions.
- [x] Implement initialization, event append and exhaustive command branches. Resolve complete desired outputs before emitting ordered changes. Derive signals later in projections instead of maintaining a second mutable map.
- [x] Cover 18 × (4 + 8 + 8 + 16) = 648 activations from independent expectations. Assert exact outputs, layout, installed doors and active direction.
- [x] On each layout activate with Door 2 CLOSED. Change each other installed door without affecting the timer, open Door 2, close it, then expire the new 1500 ms interval. Assert outputs, ownership and event order.
- [x] From READY, SELECTED and ACTIVE test layout change, reselection and invalid IDs. Switch `artic-4` with Door 4 open to `solo-2`. Assert current order, READY, exactly two closed doors, no outputs or timer, stopped sound and `DEMO_INITIALIZED` then `LAYOUT_SELECTED`. Reject Door 3/4 commands without side effects. Switch back and check no stale data. Verify reset/order retention, reload defaults and stale timeout rejection after reactivation.
- [x] Test stale callbacks after switch, both resets, order change and same-binding reactivation. Deliberately deliver a cancelled callback to prove correctness does not depend on successful `clearTimeout` alone.
- [x] Implement cancellation and effect execution after state commit, with injected nonnegative monotonic elapsed time. Stop old playback before a later start. Invalidate asynchronous play results on stop/dispose; a late result cannot resume an old request or overwrite new feedback.
- [x] Test mute during logical ON, unmute before/after timeout, rejected playback and late playback completion after reset. Assert logical buzzer and timer remain correct even when playback is Blocked.
- [x] Verify dispose is idempotent, prevents later notifications/effects, cancels timers and stops audio. Verify controller snapshots change for feedback/audio updates without introducing domain events.

A required regression assertion is:

```text
Activate order-c-wheelchair/alighting -> capture token A
Demo Reset -> select same binding -> activate -> capture token B
Deliver BUZZER_TIMEOUT for token A
Expect B != A, buzzer remains ON, current pending timer remains B
```

Stage checks:

```bash
npx vitest run tests/runtime tests/adapters
npm run typecheck
```

Expected: all matrix and sequential cases pass using fake clocks/adapters. No real network, wall-clock sleeps or audio hardware is needed for these tests.

## Stage 3 — Direction controls and synchronized views

**Depends on:** Stage 2 runtime/controller; Stage 1 raster configuration.

**Covers:** REQ-11/12/13/14/15/18 and projection portions of REQ-20.

**Create:** Presentation and UI files in the map, except files already created; `tests/presentation/{project-runtime,vehicle}.test.ts`. **Modify:** `src/main.tsx` to mount the complete application and validate package/layout before interaction.

**Interfaces:** `projectRuntime(pkg: M1Package, state: RuntimeState): PresentationModel` is pure. `PresentationModel` contains order/lifecycle/type/direction labels, palette items, allowed action buttons and their enabled state, layout ID, section information and installed door rows, driver outputs, signal rows and event rows. It derives trigger signals from ACTIVE selection and uses the same door/output values across surfaces. Audio feedback comes separately from `RuntimeControllerSnapshot`.

`VehicleView` takes `view`, the selected layout and its ordered door rows. A door row includes ID, section, label and state. Avoid a total record requiring all four doors on every vehicle. Controls receive projections and callbacks. Vehicle clicks cannot change a door.

- [x] Write projection tests with frozen state/config: no mutation, SELECTED has no active output, direction matches activation, and all relevant views/signals agree. Cover all 36 layout/door combinations and one/two-button variants.
- [x] Render the matching registered raster layers for each layout. Preserve aspect ratios, section boundaries, articulation and door numbering. Verify that only the operated aperture changes. Wire the same projected doors to the 3D scene and keep camera state local. Test context failure without disrupting ACTIVE. Ensure layout selection changes both three-door bodies visibly.
- [x] Implement palette selection and direction actions. Use the shared allowed-direction function; set disabled activation in READY/ACTIVE, including the same-type ACTIVE case. Show active direction explicitly.
- [x] Put the layout selector beside the order selector, disclose restart behavior and dispatch `SELECT_LAYOUT`. Preserve the approved layout with selectors and doors on the left, vehicle and dashboard centrally, passenger controls and collapsible signals/events on the right. Add resets, mute and `aria-live="polite"` feedback. Ensure no absent-door or market-only control or signal appears.
- [x] Create/dispose the controller with lifecycle-safe React integration. Verify development Strict Mode remounting does not leave a reused disposed controller or duplicate listeners/timers. Subscribe with `useSyncExternalStore` to cached snapshots.
- [x] Apply the approved navy/cyan visual direction, distinct passenger styles, outlined boarding/filled alighting, centered single button and the spec breakpoints. Use native accessible controls, focus indicators, table/list semantics and non-color labels.
- [x] Run projection checks and build. Inspect boundary imports: runtime/projections may not import React or browser adapters; views do not write functional state. Do not use a shell pattern that masks a failed boundary check with `|| true`.

Stage checks:

```bash
npx vitest run tests/presentation
npm run typecheck
npm run build
```

Expected: pure projection assertions pass and the complete UI builds. Rendered browser acceptance remains pending until Stage 4; hook/JSX harness checks cannot replace it.

## Stage 4 — Offline archive and browser evidence

**Depends on:** Stage 3 complete application.

**Covers:** REQ-16 startup failure presentation; REQ-19; browser/package portions of REQ-20; browser/visual portion of REQ-21.

**Create:** `scripts/package-offline.mjs`, `scripts/verify-package.mjs`, `scripts/verify-resources.mjs`, `scripts/license-notices.ts`, `deliverables/m1/README.txt`, `deliverables/m1/REHEARSAL.md`, `tests/packaging/{package-offline,resources}.test.mjs`, `e2e/{customer-demo-ui,offline-demo}.spec.ts`, `e2e/{setup,door-gallery}.mjs`, `e2e/demo.ts`, `docs/qa/m1-browser-qa.md`. **Modify:** `package.json`, `package-lock.json`, `vite.config.ts`, `playwright.config.ts` for delivery scripts and a separately invoked Node test suite. Keep the Vitest boundary unchanged.

**Interfaces:** `npm run package:offline` builds and creates the exact archive/hash in REQ-19. `npm run verify:package` inspects its entries, integrity/hash/resource references and extracts it into a temporary directory. Browser tests use a fresh extraction of that archive, not the source HTML or merely `dist/index.html`. Clean up only task-owned temporary files.

`npm run test:package` runs the build-dependent package tests after packaging. Playwright's test setup performs fresh extraction and passes a `pathToFileURL` URL to tests. No web server is required for these acceptance flows. Browser automation installation is a developer prerequisite; the customer package itself needs no installation.

- [x] Write archive tests for exact entries, missing input failure, checksum mismatch, corrupted content and equality of extracted/built HTML. Implement packaging with Node built-ins and JSZip; do not recursively delete the deliverables directory.
- [x] Implement resource validation against actual HTML/CSS asset references, covering relative external files, protocol-relative URLs, CSS imports/fonts and remote URLs. Allow embedded data and harmless namespace/documentation strings. Runtime request monitoring remains necessary for dynamically constructed requests.
- [x] Write bilingual README and a rehearsal form with explicitly pending environment/browser/checksum, logic/browser/target acceptance states, twelve binding rows with applicable directions, four layout checks, the six spec validation questions, blocking feedback and product-owner decision. Do not prefill pass results.
- [x] Add direct-file Playwright cases for eighteen legal activations on `solo-3`, READY/SELECTED/ACTIVE distinction, different-type switching, same-type no-op, forbidden direction/button absence, both resets and mute feedback. Keep exact 648-case output coverage in runtime tests.
- [x] Add the Order C Wheelchair flow on each layout. Select Order C, then run Demo Reset → select Wheelchair → alighting while Door 2 CLOSED → alert ON → Door 2 OPEN → alert NONE and buzzer OFF → Door 2 CLOSED → alert ON and fresh buzzer → Functional Reset → Demo Reset. Match the revised spec, not v4 test expectations.
- [x] Check the painted dimensions, pixels and label spacing of Side and Top for each layout in single and two columns with WebGL disabled, and at both two-column edges after switching from 3D. Check that market-only controls and signals are absent. Verify all 36 combinations in each rendered view, full-bus and door cameras, WebGL failure before startup and during ACTIVE, correct door membership after switching layouts, vehicle click non-interactivity, centered single alighting buttons and keyboard Tab/Enter/Space. Monitor errors and requests before navigation. Fail on any external attempt, even if blocked.
- [x] Verify startup validation errors with a deliberately invalid test fixture through the app's normal validation entry point. Keep the invalid fixture isolated.
- [x] Verify the final package contains only the approved data.
- [x] Capture initial and ACTIVE screenshots, all 36 layout/door combinations and both button layouts. Review full-screen and door/button crops at 1366×768 and 1920×1080 CSS px. Inspect column counts, readability, primary controls and overflow at those sizes and widths of 320, 767, 768, 1199 and 1200 CSS px. Record actual device scale, browser/version and findings in `docs/qa/m1-browser-qa.md`. Inspect seams, geometry, focus and text fit rather than only asserting DOM layer visibility.
Browser evidence is valid only after direct-file checks and visual inspection. If blocked, record the missing evidence and keep browser acceptance pending. See [the local QA record](../../qa/m1-browser-qa.md).

Stage checks:

```bash
npm run package:offline
npm run verify:package
npm run test:package
npm run test:browser
```

Expected: package checks and actual browser flows pass. A Chromium automation run is browser evidence but does not substitute for target Windows Edge/Chrome rehearsal.

## Stage 5 — Target rehearsal and delivery decision

**Depends on:** Stage 4 archive and browser evidence for local verification and candidate delivery. Only target rehearsal and the owner decision require the actual Windows machine and the respective people.

**Covers:** REQ-01/21/22 and final REQ-19 evidence attribution.

**Modify:** `README.md` for verified behavior and commands. Record observations in a copy of the extracted rehearsal form and the QA reports. Keep the bundled form blank. Preserve historical prototype reports.

**Interface:** A delivery report links the exact tested archive/hash and three separate acceptance states. Human-dependent entries remain pending if a person or target environment is unavailable; do not invent an M1 exit decision.

- [x] Define `npm run verify` to run typecheck, M1 unit suites, package/build, package verification/tests and Playwright once in dependency order. Document toolchain prerequisites, commands and extraction instructions in the repository README.
- [x] Run the full automated sequence below. Resolve failures in the owning module and rerun affected checks; after any artifact change, rebuild and verify the final archive used for delivery.
- [ ] Transfer the ZIP and checksum to the target Windows computer. Verify the hash, extract to an ordinary user directory, disconnect and open the HTML directly in both Edge and Chrome. Record OS, both exact browser versions, date, presenter, archive checksum, sound availability, applicable directions for all twelve bindings and one Order C Wheelchair flow on each layout in each browser.
- [ ] Complete actual visual/keyboard/audio/reset checks and the six validation questions. Record blocking behavior, actionable feedback and whether the presenter can explain why installed doors other than Door 2 do not change the Door 2-related output rules.
- [ ] Record the product owner's actual one-of-three decision from REQ-21. Requests for deferred capabilities become separately approved work; do not hide them in M1 corrections.
- [x] Preserve checksum attribution: keep observations from an extracted form or the QA report tied to the tested archive. If the repository rehearsal form is updated and included in a newly generated archive, record the new checksum and repeat archive verification/direct-file smoke; do not label the new archive as the human-tested one without that evidence.
- [x] Inspect the complete diff and report files, checks and pending human evidence to the user. Record an independent integration review and local integration commit. Keep main, publication and owner acceptance separate.

Final automated sequence:

```bash
npm ci
npm run verify
git diff --check
```

Expected: every command exits 0. `npm run verify` includes typecheck, M1 unit suites, build/package, archive tests and direct-file Playwright. Human rehearsal and product-owner decision are reported separately, never inferred from the command exit status.

## Requirement-to-stage coverage

| Spec requirement | Owning stage and evidence |
|---|---|
| REQ-01 | Stage 1 scope; Stage 5 presenter validation |
| REQ-02/03/04 | Stage 1 config and independent fixtures; Stage 2 activation matrix |
| REQ-05/06/07/08 | Stage 2 lifecycle/sequential tests; Stage 4 real UI flows |
| REQ-09/10 | Stage 2 door/timer traces; Stage 4 reactive flow |
| REQ-11 | Stage 3 frozen projections; Stage 4 rendered consistency |
| REQ-12/13 | Stage 3 views/controls; Stage 4 all 36 combinations, accessibility and visual review |
| REQ-14/15 | Stage 1 contracts; Stage 2 pure runtime; Stage 3 derived signals/views |
| REQ-16 | Stage 1 targeted invalid fixtures and build failure; Stage 4 startup error UI |
| REQ-17/18 | Stage 2 audio/event tests; Stage 3 feedback/log; Stages 4–5 actual interaction/playback |
| REQ-19 | Stage 4 extracted archive checks; Stage 5 checksum-attributed delivery |
| REQ-20 | Stages 1–4 automated suites; Stage 5 combined verify command |
| REQ-21 | Stage 4 browser/visual evidence; Stage 5 target rehearsal and owner decision |
| REQ-22 | Global constraints and Stage 5 scope review |
| REQ-23 | Stage 1 layout definitions and assets, Stage 2 switching, Stage 3 views, Stages 4–5 all four layouts |
| REQ-24 | Stages 1–3 exclude market inputs and preserve Stroller directions, Stage 4 checks visible controls, Stage 5 reviews scope |

## Document review and implementation handoff

This plan removes repeated business definitions, long implementation sketches and per-task commit gates. The five stages still carry explicit interfaces, file ownership, dependency order and falsifiable acceptance evidence. Read the normative spec alongside the relevant stage.

Check off only completed work with evidence. Treat a verified candidate, target rehearsal and product decision as separate milestones.
