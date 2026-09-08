# CV Scenario Studio — M1 Customer Demo Specification

Revision: 2026-09-08, approved documentation optimization following prototype v3/v4 changes.

Status: implementation requirements; this revision does not certify the existing prototype or authorize implementation, commit, or push.

Authority: this English Markdown file is normative. The Chinese Markdown is a translation. Duplicate deliverable Markdown and generated DOCX exports were removed in the user-authorized repository cleanup; use the source documents here. Earlier exports remain available in Git history. Paths retain their original date to preserve existing links.

## 1. Purpose, scope, and evidence

**REQ-01 — Customer Demo first.** An application engineer uses the offline demo to explain order-specific passenger-request behavior to a customer. M1 validates clarity and repeatability before investment in authoring or integration.

The flow is: select order → select passenger type → set doors as needed → press an allowed boarding/alighting button → observe synchronized views and outputs → change doors → reset or switch passenger type.

M1 contains Order A/B/C, four passenger types per order, one fixed three-door vehicle layout, one active request, Side/Top/Driver Dashboard views, Signal/I/O, Event Log, logical buzzer and optional audible playback. It is a visualization tool and does not connect to or control a vehicle.

The target is a company laptop or external display using modern Windows Microsoft Edge or Google Chrome. Delivery must work offline without installation, administrator privileges, or a server. Record the exact browser versions used for acceptance; mobile is not a primary delivery target.

### 1.1 References and precedence

Repository-relative references:

| Reference | Role |
|---|---|
| `docs/qa/prototype-v3-design-qa.md` | Recorded direct-switching, direction-button and independent-door changes |
| `design-qa.md` | Recorded v4 imagery and allowed-direction corrections; pending visual/browser acceptance |
| `deliverables/CV-Scenario-Studio-Offline-Prototype-v4/README.txt` | Prototype operation and limitations |
| `prototype/v4-vehicle-view.js`, `prototype/v4-vehicle-view.css` | Inspectable door-view implementation references |
| `prototype/assets/v4-vehicle-art.json`, `prototype/assets/v4-art-provenance.md` | Raster registration and art provenance |
| `.design-references/selected-revised-option-1.png` | Visual direction; revised v4 controls take precedence over old controls |

The prototype demonstrates interaction intent; its minified HTML and string-replacement build scripts are not the maintainable M1 application source. Reuse suitable assets and view logic after inspection. Build typed M1 source separately.

### 1.2 Decisions incorporated in this revision

| Topic | Approved M1 decision |
|---|---|
| Switch to another passenger type while ACTIVE | Cancel old effects, clear functional outputs, preserve doors, enter SELECTED |
| Select the same passenger type | No-op; an ACTIVE request stays active |
| Direction | Only Wheelchair/Stroller allow boarding; all four allow alighting |
| Doors | Three independent OPEN/CLOSED inputs and synchronized Side/Top imagery |
| Image clicks | Clicking the vehicle image does not toggle a door |
| Output rules | Preserve the normative A/B/C matrix in Section 2; Door 2 is the related door |
| Known prototype discrepancy | v4 tests expect non-Normal Driver Alert ON when Door 2 is OPEN; M1 requires Order C Driver Alert to clear when OPEN. Do not copy that prototype expectation |

The v4 QA report records handler/static checks but no completed browser visual/interaction or Windows rehearsal acceptance. Historical checks are not evidence that this revised M1 is implemented.

## 2. Passenger directions and order behavior

**REQ-02 — Fixed package.** Supply exactly twelve explicit runtime-ready bindings: three orders × four passenger types. IDs follow `order-{a|b|c}-{normal|wheelchair|stroller|priority-area}`. Do not add a template/compiler/resolver chain.

**REQ-03 — Allowed directions.** One shared definition drives both visible controls and runtime validation:

| `requestKind` | UI label | Allowed `direction` | Buttons |
|---|---|---|---|
| `Normal` | 普通乘客 / Normal | `alighting` | One centered 下车 button |
| `Wheelchair` | 轮椅 / Wheelchair | `boarding`, `alighting` | 上车 and 下车 |
| `Stroller` | 婴儿车 / Stroller | `boarding`, `alighting` | 上车 and 下车 |
| `PriorityArea` | 优先区 / Priority Area | `alighting` | One centered 下车 button |

There are six legal type/direction combinations per order, eighteen across M1. Direction is an activation parameter, not a second set of bindings. Both directions share the binding's output maps in M1; direction must appear in active status and activation events. No boarding route, door interlock, or direction-specific output behavior is implied.

**REQ-04 — Normative outputs.** All twelve bindings use `DOOR_2` and a 1500 ms buzzer duration. The following matrix defines outputs immediately after activation or a relevant door transition, before any newly scheduled buzzer timeout:

| Order | Door 2 | `stopLamp` | `buzzer` | `clusterIndication` | `driverAlert` |
|---|---|---|---|---|---|
| A | CLOSED | ON | ON | NONE | NONE |
| A | OPEN | ON | OFF | NONE | NONE |
| B | CLOSED | ON | ON | Request indication | NONE |
| B | OPEN | ON | OFF | Request indication | NONE |
| C | CLOSED | ON | ON | Request indication | Request alert |
| C | OPEN | ON | OFF | Request indication | NONE |

| `requestKind` | Request indication | Request alert | Trigger signal |
|---|---|---|---|
| `Normal` | `NORMAL` | `NORMAL_REQUEST` | `INPUT_NORMAL_REQUEST` |
| `Wheelchair` | `WHEELCHAIR` | `WHEELCHAIR_REQUEST` | `INPUT_WHEELCHAIR_REQUEST` |
| `Stroller` | `STROLLER` | `STROLLER_REQUEST` | `INPUT_STROLLER_REQUEST` |
| `PriorityArea` | `PRIORITY_AREA` | `PRIORITY_AREA_REQUEST` | `INPUT_PRIORITY_AREA_REQUEST` |

These are representative M1 fixtures, not verified production-vehicle requirements. In particular, Normal also receives the B/C indication and C closed-door alert specified here; the prototype's special treatment of Normal is not normative.

Each binding explicitly supplies its closed/open output maps. Share constants, icons and labels where useful, but do not synthesize bindings through inheritance or overrides. Tests must maintain independent expected values, not derive them from production maps.

## 3. State and command contract

**REQ-05 — Single active lifecycle.** State must satisfy these invariants:

| Lifecycle | Selection | Active request | Functional outputs and pending timer |
|---|---|---|---|
| READY | None | None | All OFF/NONE; no timer |
| SELECTED | One binding in the current order | None | All OFF/NONE; no timer |
| ACTIVE | One binding in the current order | Same binding plus an allowed direction | Section 2 outputs, modified only by valid timeout or commands |

Door environment state is independent of functional outputs. Selection alone never activates output. Store selection once; an active direction exists only in ACTIVE. Do not allow a selected binding and a different active binding to coexist.

### 3.1 Commands

**REQ-06 — Deterministic command acceptance.** UI inputs are:

- `SELECT_ORDER(orderId)`
- `SELECT_REQUEST(bindingId)`
- `SET_DOOR_STATE(doorId, state)`
- `PRESS_TRIGGER(direction)`
- `RESET_FUNCTION`
- `RESET_DEMO`

The timer adapter alone sends `BUZZER_TIMEOUT(bindingId, timerToken)`. The controller adds `elapsedMs` to every command; UI components never provide time or timeout commands. Mute/unmute is a controller audio action, not a domain command.

| Command | READY | SELECTED | ACTIVE |
|---|---|---|---|
| Select a valid order | Initialize that order | Initialize that order | Stop/cancel effects, initialize that order |
| Select a different valid request | Enter SELECTED | Replace selection | Stop/cancel effects, clear old function, replace selection, enter SELECTED |
| Select the same request | Not applicable | No-op | No-op, including no sound restart |
| Set a changed door value | Update door and log | Update door and log | Update door and log; recompute only if related |
| Press allowed direction | Reject: select first | Activate → ACTIVE | Reject: reset function or switch type first |
| Functional Reset | No-op | No-op | Clear function → SELECTED; retain selection, doors and prior events |
| Demo Reset | Initialize current order | Initialize current order | Stop/cancel effects, initialize current order |

Selecting an order intentionally initializes it even if it is already selected. Setting a door to its existing value is a no-op. Selecting a request from another order, unknown IDs/enum values, or a prohibited direction returns explanatory feedback without state mutation, events or effects. A valid repeated no-op does not append duplicate events.

To activate another direction of the same type, use Functional Reset then press that direction. Disable activation controls in READY and ACTIVE; runtime validation must still reject direct invalid calls.

### 3.2 Switching, initialization and reset

**REQ-07 — Atomic clearing.** Switching to a different request, Functional Reset, Demo Reset and order selection clear the old active direction, trigger input and all functional outputs, cancel its timer, and stop its playback before any subsequent activation. No stale cluster indication, alert or sound may survive.

Functional Reset retains the current order, selection, all three doors and accumulated events, then records the reset. Direct request switching also preserves accumulated events and the door environment; log the switch and actual output changes.

**REQ-08 — Repeatable start.** First load starts Order A in READY, all three doors CLOSED, all request/output signals OFF/NONE, no pending timer and one `DEMO_INITIALIZED` event. Demo Reset returns the current order to this initial state and replaces the log with one `DEMO_INITIALIZED` event. Order selection initializes the chosen order and records `ORDER_SELECTED` after `DEMO_INITIALIZED`.

Page reload creates a new session at default Order A; it cannot remember a previously selected order without persistence. It has the same clean-state semantics as initialization, not restoration of the prior order. Existing app mute preference may remain across in-page resets/order changes; reload starts unmuted. Audio permission/playback feedback is not reset by domain initialization.

### 3.3 Doors and timing

**REQ-09 — Independent doors and reactive outputs.** `DOOR_1`, `DOOR_2`, `DOOR_3` mean front, middle, rear. Each supports `CLOSED`/`OPEN`. A changed Door 1/3 updates only its environment signal, view and event; it does not alter functional outputs or restart a buzzer timer.

In ACTIVE, opening Door 2 immediately resolves the OPEN output map, cancels the pending buzzer timer and stops playback. Closing it resolves the CLOSED map and starts a fresh 1500 ms buzzer interval without another trigger. This applies even if the earlier interval already expired. It does not change the selected type or active direction.

**REQ-10 — Owned timers.** Activation with Door 2 CLOSED starts one interval; activation with Door 2 OPEN starts none. A matching timeout turns only the buzzer OFF and stops playback; lifecycle, STOP lamp, indication and alert remain unchanged. New intervals get monotonically increasing tokens within the controller lifetime, never reused by reset or order selection. A timeout is accepted only if its binding and token match the current pending timer. Stale callbacks are no-ops, including reset followed by reactivation of the same binding.

Event numbering may restart on initialization; timer identity must not. Disposal cancels all timers and stops audio. No general scheduling engine is needed.

## 4. Controls and synchronized presentation

**REQ-11 — Shared projections.** Side, Top, Driver Dashboard, Signal/I/O and Event Log are read-only projections of the same state. Rendering does not dispatch commands or own functional state. UI callbacks route commands to one controller.

**REQ-12 — Three-door visual contract.** Use the approved silver/blue three-door raster vehicle direction. Side and Top must independently show all eight door combinations using closed/open image states. Door numbers appear at the corresponding front/middle/rear apertures in both views. The door controls, images and signals must agree after each command.

Use suitable existing raster assets and registration metadata; image changes outside the operated door must not jump. Inspect frame seams, crop, visible door leaves, aspect ratio and cross-view position correspondence. Exact CAD geometry is not required. Door state is discrete, not continuous mechanical animation. Vehicle images must not toggle doors when clicked. Do not replace the vehicle with an unrelated generic SVG/CSS illustration.

**REQ-13 — Presenter-facing controls.** Display selected order, READY/SELECTED/ACTIVE, selected type and active direction. Distinguish selection from activation using text and icons as well as color. Preserve distinct passenger-kind styling; boarding uses an outlined/dashed treatment and alighting a filled treatment. Single alighting buttons are centered.

Expose three labeled door controls, Functional Reset, Demo Reset and app mute. Functional Reset and Demo Reset have visibly different labels. Put Signal/I/O and Event Log in a collapsible Technical Details area. Driver Dashboard shows authoritative STOP, buzzer, request indication and driver alert; do not infer a driver alert from a door-open badge.

Use accessible names that include passenger type and direction; native buttons support Tab/Enter/Space, visible focus, pressed/disabled states and non-color status text. Rejection feedback uses a polite live region. Signal/I/O uses table semantics and Event Log uses an ordered list.

Avoid a fixed desktop minimum width. Use a readable three-column layout at ≥1200 CSS px, two columns at 768–1199 and one column below 768. Verify the presentation at a normal laptop viewport and an external-display viewport, plus a narrow-width overflow check. Responsive behavior does not add mobile authoring scope.

## 5. Minimum model and module boundaries

**REQ-14 — Small runtime-ready model.** Keep these concepts; additional generic registries are unnecessary:

| Concept | Required content |
|---|---|
| `Order` | `id`, `displayName`, four `scenarioBindingIds`, `initialDoorStates` |
| `OrderScenarioBinding` | `id`, `orderId`, `requestKind`, `triggerSignalId`, `relatedDoorId`, `closedOutputs`, `openOutputs`, `buzzerDurationMs` |
| `M1Package` | Three orders, twelve bindings, shared allowed-direction definition and display labels |
| `OutputState` | `stopLamp`, `buzzer`, `clusterIndication`, `driverAlert` |
| `RuntimeState` | `orderId`, `lifecycle`, optional `selectedBindingId`, optional `activeDirection`, `doorStates`, `outputs`, `events`, `nextEventSequence`, `nextTimerSequence`, optional `pendingTimer` |
| `pendingTimer` | Owning `bindingId` and numeric `timerToken` |
| `SemanticEvent` | `sequence`, controller-supplied `elapsedMs`, stable `type`, concise `message`, applicable binding/direction/door/output metadata |
| Fixed view configuration | Static raster assets, door registration and display anchors; no layout editor or catalog |

Derive current trigger signals, door signals and output signals from state instead of storing a second mutable signal map. Derive active binding from selection and ACTIVE lifecycle. Use stable strings for IDs; no production pin mapping is implied.

**REQ-15 — Pure transitions, thin effects.** `reduceRuntime(package, state, command)` returns `{ state, effects, feedback? }`. It must not read the clock, play audio, schedule timers, use storage/network/filesystem, generate random IDs or mutate input objects. Full desired outputs are resolved first; compare old/new outputs to produce semantic output changes and effects. No reusable Diff framework is required.

Use a thin controller with injected clock, timer and audio adapters. It commits state before executing effects and caches an immutable snapshot for React subscription. Playback availability, mute state and UI feedback belong in the controller snapshot, outside domain state. A pure `projectRuntime(package, state)` supplies view data; small projections may share one module.

**REQ-16 — Validate before use.** Validate the bundled configuration before interaction and during tests/build. Reject wrong order/binding counts; duplicate/missing request kinds; missing/mismatched order/binding IDs; unsupported door, output or direction values; invalid trigger mappings; missing closed/open output maps; nonpositive/nonfinite/noninteger duration; missing labels; and incomplete or invalid three-door raster registration.

Report an issue code, owning path and actionable message. Fatal validation failure shows a readable startup error and disables interaction; do not silently substitute defaults. Validate the fixed package, not an arbitrary external schema or import format.

## 6. Audio, events and feedback

**REQ-17 — Audible playback is optional.** Logical buzzer values remain authoritative when sound is muted or blocked. Bundle the sound locally. App mute stops audible playback immediately without changing logical outputs or the timeout. Unmute resumes only while the logical buzzer is still ON, without restarting its logical duration. An explicit unmute may retry previously blocked playback.

Report `Available`, `Muted` or `Blocked` as applicable, with a neutral not-yet-attempted status before the first playback attempt. Do not claim to detect OS volume, physical speakers or all browser mute settings. Catch playback rejection and provide visible feedback; no domain command fails because sound fails.

Use playback ownership/generation checks so a delayed play result from a cleared request or disposed controller cannot revive sound or overwrite current playback feedback. Playback must cover the logical ON period until stop/mute/timeout; a short asset may loop.

**REQ-18 — Explainable event trace.** Record meaningful initialization, order/request selection, activation with type and direction, actual door changes, output transitions, matching buzzer timeout and Functional Reset. A command's semantic event precedes changed outputs in stable order: STOP lamp, buzzer, cluster indication, driver alert. Log only changed output values; unchanged outputs and rejected/no-op commands do not create misleading transitions.

Events are in-memory demonstration evidence, not a persistent audit log. The controller supplies monotonic nonnegative elapsed time since session start. Resetting event sequence does not reset controller time. UI feedback is separate from the semantic trace.

## 7. Delivery and acceptance

**REQ-19 — Self-contained package.** Build one HTML file with all required scripts, styles, images and sound embedded. Deliver `CV-Scenario-Studio-M1.zip` containing exactly `CV-Scenario-Studio.html`, `README.txt`, `REHEARSAL.md`, plus an external `CV-Scenario-Studio-M1.zip.sha256`. No backend, external fonts, remote assets, storage or online license check is allowed.

README explains extraction, direct opening in Edge/Chrome, order/type/direction/door controls, both resets, mute/blocked audio and the visualization-only boundary. Instructions are bilingual. Each rehearsal record identifies the exact archive checksum and actual environment. A later update to an embedded rehearsal form changes the package checksum and requires regeneration; prior evidence remains attributed to the archive actually tested.

Verify ZIP integrity, expected entries, hash and equality between the extracted HTML and the built artifact. Inspect actual resource references and runtime requests, not every occurrence of an HTTP-looking string: an SVG namespace or documentation text is not a network dependency. Test the extracted HTML via `file://` with network requests monitored/blocked, including external attempts that fail. Initialize React only after its root node exists. Byte-identical ZIP rebuilds are not required.

**REQ-20 — Automated evidence.** The implementation must provide:

| Layer | Required assertions |
|---|---|
| Configuration | REQ-02/03/04/16 valid package and targeted invalid cases |
| Runtime | Eighteen legal type/direction combinations × eight door combinations = 144 activation cases; expected matrix independent of production configuration |
| Transitions/effects | Cross-type switch while ACTIVE; same-type no-op; allowed/forbidden direction; repeat activation rejection; unrelated-door noninterference; Door 2 open/close; both resets; order changes; timeout and stale callback after same-binding reactivation |
| Projections | Selection has no active output; doors, active direction and outputs agree across all relevant projections; input immutability |
| Controller/audio | Clock injection, snapshot stability, cancellation/disposal, blocked playback, mute/unmute, delayed playback completion |
| Browser/package | Eighteen legal activation combinations wired correctly; one complete reactive flow; 1/2-button variants; keyboard interaction; eight door combinations; direct extracted-file flow with no external requests or page errors |

Keep exhaustive output assertions in runtime tests. Browser tests verify wiring and representative output transitions rather than repeating all 144 output cases. Historical v3/v4 tests remain prototype evidence and cannot establish revised M1 acceptance.

**REQ-21 — Separate acceptance states.** Report each state independently and leave it pending until its evidence exists:

| Acceptance state | Required evidence |
|---|---|
| Logic verified | Revised configuration/runtime/controller/projection automated checks pass |
| Browser interaction and visuals accepted | Rendered screenshots and actual click/keyboard/console checks; all door combinations, button variants, seams, readability and viewport fit reviewed |
| Target offline rehearsal accepted | Application engineer opens the extracted package on target Windows Edge/Chrome, records exact version/checksum, checks sound, resets, repeated scenarios and customer-facing explanation |

The rehearsal answers: can the presenter distinguish A/B/C; distinguish selection from activation; explain Door 2 closed/open behavior; follow the same result across views and technical evidence; reset/repeat without residue; and operate using only the transferred offline package?

Record blocking behavior and actionable feedback. The product owner records `M1 accepted; M2 discovery may begin`, `M1 requires bounded Customer Demo corrections`, or `M1 does not justify M2 investment`. Automated success alone cannot select the first outcome.

## 8. Deferred scope and change control

**REQ-22 — Defer until justified.** Keep runtime and Event Log ephemeral. Do not add localStorage, IndexedDB, database, server, accounts, cloud sync, import/export workflows or vehicle connectivity.

| Deferred capability | Revisit trigger |
|---|---|
| Internal authoring, Excel/CSV import | Repeated validated order preparation cannot be maintained efficiently in the fixed package |
| Templates, resolver/compiler, generalized rules/timing, arbitration | Approved behaviors exceed explicit output maps or one active request |
| Editable/multiple vehicle layouts or exact engineering geometry | A validated demonstration requires another vehicle family or measurable geometry |
| Persistence and collaboration | Users validate a need to retain or share authored work |
| System integration, physical pin mapping, vehicle I/O | A separate approved integration use case with its own boundary and validation |
| Release governance, signing, byte-identical archives, desktop shell | Actual deployment requirements justify their cost |

The retained decisions are Customer Demo first, explicit bindings, one pure runtime with shared projections, narrow effects, ephemeral state and an offline browser package. These provide useful boundaries without prebuilding M2.

This revision supersedes prior M1 text about retaining an old active request during selection, generic directionless activation and single-door presentation. The corresponding plan must reference these requirement IDs. Future behavior changes update the normative matrix/state contract and its tests together. Document approval does not authorize implementation or Git publication.
