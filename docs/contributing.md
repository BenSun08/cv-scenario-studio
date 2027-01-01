# Working on CV Scenario Studio

[Studio M2–M8](#studio-design-and-contracts) · [Released M1](#m1-code-and-contracts) · [Setup](#setup-and-dependencies) · [Checks by artifact](#verification) · [Historical assets](#historical-assets-and-cleanup) · [Documentation](#documentation-changes)

## Studio design and contracts

When resuming a task, start with the [tracker and current status](planning/todo.md#当前状态). Use the [execution plan](planning/plan.md#里程碑与交接) for milestone exits and the [module map](architecture/README.md#按业务模块查找设计与验收) for one feature's behavior, contract and checks. The [planned package paths](planning/plan.md#职责分配) describe the intended layout. The application in `src/` is M1.

| Task | First reference |
| --- | --- |
| [M2 foundation](planning/todo.md#m2) | [Workspace boundaries](architecture/README.md#代码边界与技术栈), [failure cases](qa/2026-12-24-studio-review.md#已复现的高优先级问题) and [Windows conditions](planning/plan.md#windows-条件) |
| [M3 engineering samples](architecture/m3-exchange.md) | Run `npm run build:customer` then `npm run handoff:m3` to check project identities, source locations, field projection, known blocked variants and replays. Keep all generated files internal. |
| [M3 simulation and player](planning/todo.md#m3) | [Customer behavior by task](product/customer-demo/PRD.md#按任务选读) and [simulation and flow semantics](architecture/runtime.md) |
| [M4 orders and devices](planning/todo.md#m4) | [Order workflow](product/studio/PRD.md#从建单到再次交付), [workbench](product/studio/workbench.md) and [project exchange](architecture/engineering.md#s2-离线工程与交换). For [internal samples](../README.md#m4-workspace) and [scale measurements](qa/m4-measurement.md), build Studio first. Keep the files and profiles local. |
| [M5 rules and door control](planning/todo.md#m5) | [Editing rules](product/studio/workbench.md#逻辑核对与试演) and [domain model and state ownership](architecture/model.md). Build Studio before generating the [internal trial and traces](../README.md#m5-workbench) or running the [M5 scale checks](qa/m5-measurement.md). Keep owner observations separate from the automated route comparison. |
| [M6 flows, languages and validation](planning/todo.md#m6) | [Authoring](product/studio/delivery.md), [observations and retries](architecture/runtime.md#fl3-执行和判定分开) and [key rule checks](architecture/engineering.md#val3-六层校验). Build Studio before the [internal practice pack](../README.md#m6-internal-practice) and [batch measurements](qa/m6-measurement.md). Verify the original and repaired copies separately. The personal exercise needs its own evidence. |
| [M7 export and recovery](planning/todo.md#m7) | [Release conditions](product/studio/delivery.md#放行规则), [candidate identity](architecture/engineering.md#ar-05-从候选到交付原件) and [version compatibility](architecture/engineering.md#comp3-版本与再交付) |
| [M8 acceptance](planning/todo.md#m8) | [Measurements](planning/plan.md#测量与判定), [human trials](planning/plan.md#人工验收判据) and [G01–G18](planning/plan.md#发布评审) |

For product questions, the [Studio PRD](product/studio/PRD.md#文档边界) distinguishes editor workflows from exported behavior. Use the [glossary](glossary.md) for terms, the [interview](research/2026-12-22-customer-demo.md#按功能查阅) for history and the [offline sketches](product/studio/sketches/index.html) for comparisons. Preserve dated observations. The [backlog](planning/backlog.md) tracks deferred work.

## M1 code and contracts

The [English specification](archive/m1/specification.md) governs M1. Use the matching stage of the [implementation plan](archive/m1/plan.md), both revised 2026-12-15. The [Chinese edition](archive/m1/specification-zh-CN.md) is a translation. For resumed work check the checkout against the [task tracker](archive/m1/tasks.md) and the relevant [review](archive/m1/qa/feature-reviews.md). Historical branch instructions describe that delivery.

| Change | Read first | Keep true |
| --- | --- | --- |
| Order, type, direction, layout | Stage 1 · REQ-02–04, 14, 16, 23–24 · [config](../src/config), [domain](../src/domain), [ADR-001](decisions/001-vehicle-layouts-and-market-controls.md) | Separate order and layout. Twelve explicit bindings, 18 legal activations. Only installed doors exist on `solo-2`, `solo-3`, `artic-3`, `artic-4`. Stroller boarding and alighting are distinct from deferred ON/OFF and self-service controls. |
| Requests, resets, time, sound | Stage 2 · REQ-05–10, 15, 17–18 · [reducer](../src/runtime/reducer.ts), [adapters](../src/adapters) | Selection precedes activation. One active request. Only Door 2 changes example outputs. The reducer and projections stay pure. Adapters own time, timers, audio and browser effects. |
| Views, controls, geometry | Stage 3 · REQ-11–13 · [projection](../src/presentation/project-runtime.ts), [App](../src/visual/App.tsx), [VehicleStage](../src/visual/VehicleStage.tsx), [ADR-002](decisions/002-m1-vehicle-views.md) | Preserve the approved `dd33461` silver/blue geometry, camera controls and three columns. 3D, Side and Top share state. The embedded registered views work without WebGL on every layout. Fallback preserves the session. M1 image clicks do not operate doors. |
| Packaging, browser, handoff | Stages 4–5 · REQ-19–21 · [scripts](../scripts), [browser tests](../e2e), [delivery evidence](archive/m1/qa/delivery-verification.md) | Preserve the root element before the script. Extracted HTML must run offline with embedded assets and no server. Keep evidence tied to the exact archive. |

Keep application code in [src](../src). Add a module when it has an implemented responsibility. M1 excludes authoring, persistence, a general rules engine, backend and vehicle integration. For config and runtime changes, first add a meaningful failing case. Build expected outputs independently of production maps. Check 36 door combinations and 648 activations. Use the specification for Order C and Normal, as historical v4 differs.

For rendering details, [Scene](../src/visual/Scene.tsx) draws the 3D geometry and [VehicleView](../src/visual/VehicleView.tsx) paints the registered sheets. [Startup](../src/main.tsx) checks embedded images. The [buzzer loop](../src/assets/buzzer.wav) was synthesized locally from 800 Hz and 1200 Hz tones as a half-second 16 kHz mono PCM recording.

## Setup and dependencies

Use the [supported Node and npm combinations](../README.md#run-the-project) and `npm ci`. If needed, set `npm_config_cache` to a task-owned temporary directory. Never repair the user's cache or change its ownership.

For deliberate dependency changes update [package.json](../package.json) and [package-lock.json](../package-lock.json) together. Check compatibility, MIT package metadata and the embedded notices in `template#license-notices`. Fiber's archive omits its license. Match the [local copy](licenses/react-three-fiber-9.8.2.txt) to the [upstream version](https://github.com/pmndrs/react-three-fiber/blob/v9.8.2/LICENSE). Packaging tools include JSZip (MIT option), parse5 (MIT) and Lightning CSS (MPL-2.0).

## Verification

| Artifact | Check first | What the result covers |
| --- | --- | --- |
| Studio plan or design | [Documentation checks](#studio-documentation-changes) | Coverage and consistency. Runtime evidence belongs in the [tracker](planning/todo.md#执行记录) |
| Studio code, when authorized | [Task completion criteria](planning/plan.md#通用完成条件) | M2 establishes the Studio checks. Record actual commands as they become available. Root npm results cover M1 and its listed fixtures |
| A1 | [Source map](../prototype/customer-demo-a/README.md#原型维护) and [standalone checks](../prototype/customer-demo-a/README.md#本地复现) | The simulation runs in memory. The build replaces the A1 HTML. Browser checks read that file |
| Export PoC | [Commands and write effects](#order-export-experiment) | Two layouts and limited order options. Check the [known retry issue](../prototype/export-poc/README.md#已知限制与正式设计) |
| M1 release | [M1 checks](#m1-checks) and [visual verification](#visual-verification) | The exact build or archive tested. The full suite rebuilds the ZIP and replaces browser evidence |
| v3/v4 prototypes | `npm run test:prototype` | [Historical prototypes](#historical-assets-and-cleanup) only. A1 and the PoC have separate tests |

### Order export experiment

The [PoC reproduction guide](../prototype/export-poc/README.md#本地复现) lists the commands in order. These checks run separately from M1 and A1.

| From the repository root | Effects |
| --- | --- |
| `node --test prototype/export-poc/config.test.mjs prototype/export-poc/runtime.test.mjs` | Checks configuration and runtime cases in memory. Leaves the exported files intact |
| `node prototype/export-poc/build.mjs` | Replaces `deliverables/Export-PoC/Engineer.html` |
| `node prototype/export-poc/check.mjs` | Runs offline Chrome. On success replaces DEMO-A02, DEMO-B04 and CUSTOM-03 in the same directory. Writes evidence under `test-results/export-poc/` |

For a read-only review, use the in-memory cases and the [reproduction notes](qa/2026-12-24-studio-review.md#本机证据及复现). Reserve the two file-writing commands for deliberate regeneration.

### M1 checks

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

For M1, use installed Chrome with WebGL 2. `CV_BROWSER` selects another supported Chromium channel. Each `npm run test:browser` run replaces `test-results/m1-browser/`. Inspect `door-states.html` for the 3D, Side and Top comparisons and `browser-evidence.json` for digests, browser version, requests, errors and warnings. Compare with [browser QA](archive/m1/qa/browser-qa.md) only for the corresponding artifact.

Reverify any rebuilt archive and extract it into a fresh directory. Report local checks, browser automation, target Windows Edge and Chrome rehearsal including speakers, and owner acceptance independently. Use a separate copy of the [blank rehearsal form](../deliverables/m1/REHEARSAL.md) tied to the tested digest. The [delivery report](archive/m1/qa/delivery-verification.md) records the original evidence.

## Historical assets and cleanup

The [v3 scoped controls report](archive/prototypes/v3-design-qa.md) and [v4 three-door imagery report](archive/prototypes/v4-design-qa.md) record verification gaps for those historical prototypes. Keep their original findings separate from M1, A1 and Studio acceptance.

Retain the [v2 folder](../deliverables/CV-Scenario-Studio-Offline-Prototype-v2), [v3 folder](../deliverables/CV-Scenario-Studio-Offline-Prototype-v3), [v4 folder](../deliverables/CV-Scenario-Studio-Offline-Prototype-v4), scripts, tests, selected artwork, [provenance](../prototype/assets/v4-art-provenance.md) and QA records. Each folder pairs its offline HTML with its own README. The [v3 build](../scripts/build_prototype_v3.mjs) reads v2, the [v4 build](../scripts/build_prototype_v4.mjs) reads v3, and both replace their respective HTML. Tests read v3/v4.

For the approved prototype alone, reproduce [historical 3D checks](archive/prototypes/visual-3d.md) in a separate `dd33461` checkout with Chrome and Playwright 1.62.1. Build there and run `node e2e/visual-prototype.cjs`. Its output replaces `test-results/visual-3d/` in that checkout.

Cleanup `7baa732` removed duplicate exports, archives and rejected artwork. Leave them in history (pre-cleanup tree `a7875d9`). Keep generated DOCX, ZIP, checksum, extraction, Python and macOS caches out of Git. After ignore changes `git ls-files -ci --exclude-standard` must print nothing. Inspect matches with `git check-ignore -v` before changing any tracking.

## Documentation changes

Keep shared rules and task links in [AGENTS.md](../AGENTS.md). Put working instructions beside the relevant task, public setup and current behavior in [README](../README.md), and product decisions in the relevant [customer](product/customer-demo/PRD.md) or [Studio](product/studio/PRD.md) chapter. Preserve dated evidence. Link to prior decisions when the reason matters.

- **All docs** — check relative links, heading anchors and referenced commands. Include new files in the review, since `git diff` omits untracked files.
- **Customer PRD** — check that Q1–Q72 each appear in exactly one customer chapter heading. Compare S01–S13 in the [scenario table](product/customer-demo/requests.md) with the [interview](research/2026-12-22-customer-demo.md#工程师可选的场景). Check affected acceptance examples and [A1 changes](product/customer-demo/PRD.md#a1-评审重点).
- **A1 screenshots** — see [prototype checks and image sources](../prototype/customer-demo-a/README.md#本地复现).

### Studio documentation changes

1. Follow the [module map](architecture/README.md#按业务模块查找设计与验收) to the affected interaction, technical contract and acceptance case. Keep confirmed behavior distinct from implementation suggestions and pending verification.
2. For customer-visible changes, reconcile the matching customer chapter, [glossary](glossary.md) and examples. For export changes, check both selected flows and free operation, including zero flows.
3. Resolve R1–R3, AR-01–08, P0-01–08, P1-09 and TEST-001–014 in the [architecture review](qa/2026-12-24-studio-review.md). Resolve TEST-015–020 in the [supplemental cases](planning/plan.md#补充回归用例) and G01–G18 in the [release review](planning/plan.md#发布评审).
4. For plan or tracker edits, compare parent counts per milestone, child IDs, prerequisite references, cycles and the final handoff. Check that an agent can find the current task, governing contract, acceptance case and evidence from [AGENTS.md](../AGENTS.md). Run `npm run check:docs` for [M2-06](planning/todo.md#目标机先行). This checks the local links, cited scripts, coverage and tracker structure. Review semantics and rendered interactions separately.
5. If sketch paths change, open the [gallery](product/studio/sketches/index.html) offline and verify the affected pages and local assets.

This layout follows [Codex instruction discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md#how-codex-discovers-guidance) and [OpenAI's repository guidance](https://openai.com/index/harness-engineering/). Codex discovers project instructions along the path to the working directory at startup. The task links are explicit reading directions, so a session started at the repository root can also find specialized material.
