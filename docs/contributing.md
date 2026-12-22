# Working on CV Scenario Studio

For the next Customer Demo, start with the [requirements by task](product/customer-demo/PRD.md#按任务选读) or the [A1 prototype source map](../prototype/customer-demo-a/README.md#原型维护). The application in `src/` is M1.

## M1 code and contracts

The [English specification](superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design.md) governs M1. Use the matching stage of the [implementation plan](superpowers/plans/2026-08-31-cv-scenario-studio-m1-customer-demo.md), both revised 2026-12-15. The [Chinese edition](superpowers/specs/2026-08-31-cv-scenario-studio-product-architecture-design-zh-CN.md) is a translation. For resumed work check the checkout against the [task tracker](superpowers/tasks/m1-tasks.md) and the relevant [review](qa/m1-feature-reviews.md). Historical branch instructions describe that delivery.

| Change | Read first | Keep true |
| --- | --- | --- |
| Order, type, direction, layout | Stage 1 · REQ-02–04, 14, 16, 23–24 · [config](../src/config), [domain](../src/domain), [ADR-001](decisions/001-vehicle-layouts-and-market-controls.md) | Separate order and layout. Twelve explicit bindings, 18 legal activations. Only installed doors exist on `solo-2`, `solo-3`, `artic-3`, `artic-4`. Stroller boarding and alighting are distinct from deferred ON/OFF and self-service controls. |
| Requests, resets, time, sound | Stage 2 · REQ-05–10, 15, 17–18 · [reducer](../src/runtime/reducer.ts), [adapters](../src/adapters) | Selection precedes activation. One active request. Only Door 2 changes example outputs. The reducer and projections stay pure. Adapters own time, timers, audio and browser effects. |
| Views, controls, geometry | Stage 3 · REQ-11–13 · [projection](../src/presentation/project-runtime.ts), [App](../src/visual/App.tsx), [VehicleStage](../src/visual/VehicleStage.tsx), [ADR-002](decisions/002-m1-vehicle-views.md) | Preserve the approved `dd33461` silver/blue geometry, camera controls and three columns. 3D, Side and Top share state. The embedded registered views work without WebGL on every layout. Fallback preserves the session. M1 image clicks do not operate doors. |
| Packaging, browser, handoff | Stages 4–5 · REQ-19–21 · [scripts](../scripts), [browser tests](../e2e), [delivery evidence](qa/m1-delivery-verification.md) | Preserve the root element before the script. Extracted HTML must run offline with embedded assets and no server. Keep evidence tied to the exact archive. |

Keep application code in [src](../src). Add a module when it has an implemented responsibility. M1 excludes authoring, persistence, a general rules engine, backend and vehicle integration. For config and runtime changes, first add a meaningful failing case. Build expected outputs independently of production maps. Check 36 door combinations and 648 activations. Use the specification for Order C and Normal, as historical v4 differs.

For rendering details, [Scene](../src/visual/Scene.tsx) draws the 3D geometry and [VehicleView](../src/visual/VehicleView.tsx) paints the registered sheets. [Startup](../src/main.tsx) checks embedded images. The [buzzer loop](../src/assets/buzzer.wav) was synthesized locally from 800 Hz and 1200 Hz tones as a half-second 16 kHz mono PCM recording.

## Setup and dependencies

Use the [supported Node and npm combinations](../README.md#run-the-project) and `npm ci`. If needed, set `npm_config_cache` to a task-owned temporary directory. Never repair the user's cache or change its ownership.

For deliberate dependency changes update [package.json](../package.json) and [package-lock.json](../package-lock.json) together. Check compatibility, MIT package metadata and the embedded notices in `template#license-notices`. Fiber's archive omits its license. Match the [local copy](licenses/react-three-fiber-9.8.2.txt) to the [upstream version](https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/LICENSE). Packaging tools include JSZip (MIT option), parse5 (MIT) and Lightning CSS (MPL-2.0).

## Verification

For **A1**, follow the [standalone checks](../prototype/customer-demo-a/README.md#本地复现). They run separately from `npm run verify`. The similarly named `npm run test:prototype` covers historical prototypes.

For **M1**, use the [package scripts](../package.json) and table below. Build failures must return nonzero. Check that tests ran and expected outputs exist.

| Scope | Command and evidence |
| --- | --- |
| Source or tooling | `npm run typecheck`, `npm run build`. The build validates configuration and raster integrity before producing `dist/index.html`. `npm run preview` serves this build for development. |
| M1 behavior | `npm test` runs config, runtime, adapters and presentation in Vitest. |
| Vehicle geometry or registration | Follow the [vehicle asset instructions](../src/assets/vehicle/README.md) for `npm run assets:vehicle`. Regenerate the eight sheets, registration and checksums only for these changes. Review all three views across all 36 door combinations. |
| Package | `npm run package:offline` builds the three-entry ZIP in `deliverables/` plus its sibling SHA-256. Then `npm run verify:package` checks names, CRCs, digest and fresh extraction against the build and templates. Run `npm run test:package` separately for archive and resource tests. |
| Development lifecycle | `npm run test:dev` uses Chrome and temporary loopback Vite for Strict Mode, suspend, restore and unmount. |
| Customer file | After packaging, `npm run test:browser` verifies and extracts the archive afresh. Use the extracted HTML directly. Check failed requests as well as successful loads. Separate the two deliberately damaged startup fixtures from acceptance cases. |
| Full M1 suite | `npm run verify` runs M1 tests, historical prototype tests, packaging and browser checks using the committed vehicle assets. |

### Visual verification

For M1, use installed Chrome with WebGL 2. `CV_BROWSER` selects another supported Chromium channel. Each `npm run test:browser` run replaces `test-results/m1-browser/`. Inspect `door-states.html` for the 3D, Side and Top comparisons and `browser-evidence.json` for digests, browser version, requests, errors and warnings. Compare with [browser QA](qa/m1-browser-qa.md) only for the corresponding artifact.

Reverify any rebuilt archive and extract it into a fresh directory. Report local checks, browser automation, target Windows Edge and Chrome rehearsal including speakers, and owner acceptance independently. Use a separate copy of the [blank rehearsal form](../deliverables/m1/REHEARSAL.md) tied to the tested digest. The [delivery report](qa/m1-delivery-verification.md) records the original evidence.

## Historical assets and cleanup

Retain v2/v3/v4 HTML, README files, scripts, tests, selected artwork, [provenance](../prototype/assets/v4-art-provenance.md) and QA records. The v3 build reads v2, v4 reads v3, and historical tests read v3/v4. For the approved prototype alone, reproduce [historical 3D checks](qa/visual-3d.md) in a separate `dd33461` checkout with Chrome and Playwright 1.62.1. Build there and run `node e2e/visual-prototype.cjs`. Its output replaces `test-results/visual-3d/` in that checkout.

Cleanup `7baa732` removed duplicate exports, archives and rejected artwork. Leave them in history (pre-cleanup tree `a7875d9`). Keep generated DOCX, ZIP, checksum, extraction, Python and macOS caches out of Git. After ignore changes `git ls-files -ci --exclude-standard` must print nothing. Inspect matches with `git check-ignore -v` before changing any tracking.

## Documentation changes

Keep shared rules and task links in [AGENTS.md](../AGENTS.md). Put working instructions beside the relevant task, public setup and current behavior in [README](../README.md), and future product decisions in the appropriate [PRD chapter](product/customer-demo/PRD.md). Preserve dated evidence. Link to prior decisions when the reason matters.

- **All docs** — check relative links, heading anchors and referenced commands. Include new files in the review, since `git diff` omits untracked files.
- **PRD** — check that Q1–Q72 each appear in exactly one chapter heading. Compare S01–S13 in the [scenario table](product/customer-demo/requests.md) with the [interview](backlog/2026-12-22-customer-demo.md#工程师可选的场景). Check affected acceptance examples and [A1 changes](product/customer-demo/PRD.md#a1-评审重点).
- **A1 screenshots** — see [prototype checks and image sources](../prototype/customer-demo-a/README.md#本地复现).

This layout follows [Codex instruction discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md#how-codex-discovers-guidance) and [OpenAI's repository guidance](https://openai.com/index/harness-engineering/). Codex discovers project instructions along the path to the working directory at startup. The task links are explicit reading directions, so a session started at the repository root can also find specialized material.
