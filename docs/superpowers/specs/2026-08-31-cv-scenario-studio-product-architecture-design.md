# CV Scenario Studio — Product / Lean MVP Architecture Design Specification

**Document status:** Approved for M1 planning  
**Decision date:** 2026-08-31  
**Primary audience:** Product owner, application engineers, product design, and implementation team  
**Normative scope:** Prototype and M1  
**Language authority:** This English Markdown specification and its aligned Chinese counterpart describe the same approved product and architecture decisions.

---

## 1. Executive Summary

CV Scenario Studio is a browser-based, visualization-only application for demonstrating customer-specific commercial-vehicle passenger-request behavior before vehicle delivery.

The current milestone exists to answer one product question:

> Can an application engineer use CV Scenario Studio to clearly demonstrate and confirm a customer's configured passenger-request behavior?

The required customer experience is:

> Select an order → select a passenger request → press the trigger → observe vehicle state changes → change a relevant condition such as door state → observe the changed behavior → reset and repeat.

M1 validates this workflow with representative **Normal**, **Wheelchair**, **Stroller**, and **Priority Area** requests. It visualizes the STOP lamp, buzzer, cluster indication, driver alert, logical Signal / I/O state, and Event Log through synchronized Side, Top, and Driver Dashboard views.

This specification deliberately adopts a lean architecture:

- M1 contains the **Customer Demo only**. An Internal Authoring Studio is deferred to M2.
- Each order contains runtime-ready scenario bindings. M1 has no compiler, resolver, versioned runtime IR, or rule graph.
- A pure deterministic reducer owns the runtime behavior, with one small cancellable-timer seam for timed buzzer behavior.
- Configuration and assets are bundled with the application at build time. M1 has no product database or user-editable persistence.
- The deliverable is a self-contained offline browser package. M1 does not require installation, a server, or a Go local host.
- Testing is proportional to the validation risk: representative scenario traces, door reactivity, resets, shared-state consistency, and one complete offline customer-demo flow.

Future extensibility is documented through constraints and revisit triggers. It does not add implementation complexity to M1.

---

## 2. Product Positioning

### 2.1 Product definition

CV Scenario Studio is a communication and confirmation tool for customer-specific low-voltage electrical-function behavior in commercial vehicles.

It translates order configuration into a visible, repeatable simulation. It does not control a real vehicle, connect to vehicle networks, validate homologation, replace engineering verification, or provide regulatory evidence.

### 2.2 Product value

Technical documents commonly describe passenger-request logic as signals, conditions, and outputs. That representation is precise for engineering work but difficult for a customer to interpret. CV Scenario Studio makes the same configured behavior observable through a vehicle-oriented presentation and an engineering evidence panel.

The product should help an application engineer:

- explain an order-specific function without relying on source code or signal tables alone;
- compare behavior under relevant conditions such as Door 2 closed and open;
- show both customer-facing effects and logical engineering state;
- reset the demonstration quickly and repeat it consistently;
- identify misunderstandings before delivery.

### 2.3 Non-goals

For Prototype and M1, the product is not:

- a real vehicle controller, Hardware-in-the-Loop tool, or diagnostic tester;
- a complete electrical engineering authoring platform;
- a substitute for Function Library, Function Configuration, Pin Definition, wiring, or validation systems;
- an enterprise multi-user system;
- a regulatory-grade audit or release-governance system;
- a general-purpose rules engine;
- a product optimized for hundreds of simultaneous orders or hostile deployment environments.

---

## 3. Validation Hypothesis and Success Criteria

### 3.1 Hypothesis

If an application engineer can select a representative customer order, trigger each passenger-request type, change the relevant door condition, and explain the synchronized visual and logical outputs, then CV Scenario Studio is useful enough to justify investment in authoring and integration capabilities.

### 3.2 M1 validation questions

M1 must answer:

1. Can an application engineer prepare and conduct the demonstration without developer assistance during the session?
2. Can a customer understand which request is selected, when it becomes active, and what changes on the vehicle?
3. Can the presenter explain the difference between Door Closed and Door Open behavior?
4. Do the vehicle views, Signal / I/O panel, and Event Log remain consistent?
5. Can the presenter reset and repeat the demonstration without stale state?
6. Are three representative order variants enough to communicate customer-specific behavior?

### 3.3 M1 success indicators

M1 is successful when:

- an application engineer can complete the core flow for all twelve representative order/request bindings;
- the customer can distinguish the four request types and the relevant outputs;
- changing the configured door state recomputes the visible and logical result without another trigger when the binding requires reactive behavior;
- Functional Reset and Demo Reset produce their defined outcomes;
- the offline package runs on the agreed company-computer browser without installation or network access;
- no contradictory state appears between the three vehicle views, Signal / I/O, Event Log, or audio state;
- a structured rehearsal produces actionable feedback about usefulness, clarity, and missing representative behavior.

Commercial adoption, authoring efficiency, integration feasibility, and production deployment are later validation questions.

---

## 4. Users and Usage Context

### 4.1 Primary user: application engineer

The application engineer prepares the correct order package, conducts the customer demonstration, explains why outputs change, and resets the simulation between cases.

The application engineer needs:

- a reliable order selector;
- obvious request and door controls;
- a presentation view that is understandable at a glance;
- Signal / I/O and Event Log evidence for technical questions;
- predictable reset behavior;
- an offline package that can be copied to a company computer.

### 4.2 Secondary user: customer stakeholder

Customer stakeholders observe and confirm behavior. They are not expected to understand the underlying data model.

They need:

- clear cause-and-effect;
- recognizable vehicle context;
- visible differences between Normal, Wheelchair, Stroller, and Priority Area requests;
- explicit cluster and driver-alert feedback;
- confidence that the demonstration represents the selected order.

### 4.3 Supporting user: product or development team

In M1, developers maintain the bundled configuration. This is an intentional temporary operating model, not a hidden Authoring Studio.

### 4.4 Usage environment

The primary M1 environment is a customer meeting or internal rehearsal on a company computer with a modern browser. Network access must not be required after the package is transferred. The layout should remain usable on a laptop and presentable on an external display. Mobile viewing may be supported by responsive layout, but mobile is not the primary authoring or customer-presentation target for M1.

---

## 5. Scope

### 5.1 Prototype scope

The Prototype proves the interaction concept with:

- one representative order;
- one Wheelchair request;
- request selection separate from trigger activation;
- Door 2 closed/open control;
- STOP lamp, buzzer, cluster indication, and driver-alert changes;
- Side, Top, and Driver Dashboard views;
- Signal / I/O and Event Log;
- Functional Reset and Demo Reset;
- browser execution without a backend.

The Prototype is a design and interaction proof. It is not evidence that the configuration model is complete.

### 5.2 M1 scope

M1 includes:

- three representative orders: Order A, Order B, and Order C;
- four passenger-request types per order: Normal, Wheelchair, Stroller, and Priority Area;
- twelve runtime-ready `OrderScenarioBinding` records;
- one controlled commercial-vehicle layout;
- a Passenger Request Palette;
- Door State control for the configured related door;
- Press Trigger;
- Functional Reset and Demo Reset;
- lifecycle states READY, SELECTED, and ACTIVE;
- synchronized Side, Top, and Driver Dashboard views;
- STOP lamp, buzzer, cluster indication, and driver alert;
- logical Signal / I/O state;
- Event Log;
- a deterministic runtime reducer;
- optional timed buzzer behavior through a cancellable timer;
- bundled order configuration and assets;
- a self-contained offline browser package and concise README;
- focused automated tests and an application-engineer rehearsal.

### 5.3 M1 exclusions

M1 excludes:

- Internal Authoring Studio;
- editing or saving order configuration in the app;
- Excel or CSV import/export;
- connection to existing online configuration systems;
- Function Library, Function Configuration, or Pin Definition integration;
- multiple vehicle layouts;
- Visual Rule Graph;
- general delays, sequences, pulse trains, or arbitrary expressions;
- compiler, resolver, generated runtime plan, or runtime IR versioning;
- user accounts, roles, collaboration, or cloud sync;
- production release governance and audit receipts;
- real vehicle or bus network connection.

---

## 6. Customer Demo Experience

### 6.1 Primary user flow

1. Open the offline package in the supported browser.
2. Select Order A, B, or C.
3. Confirm that the simulator is in READY state.
4. Select Normal, Wheelchair, Stroller, or Priority Area from the Passenger Request Palette.
5. Confirm that the selected request is highlighted and the simulator is in SELECTED state.
6. Set the related Door State to Closed or Open as needed.
7. Press Trigger.
8. Observe the ACTIVE request across all three views.
9. Observe STOP lamp, buzzer, cluster indication, driver alert, Signal / I/O, and Event Log.
10. Change Door State and observe the configured reactive change.
11. Use Functional Reset to clear the active function while preserving the demonstration context.
12. Repeat, or use Demo Reset to return the entire simulator to its initial state.

### 6.2 Selection is not activation

Selecting a request only chooses what the next trigger will activate. Selection must not turn on functional outputs, play the buzzer, or write an activation event.

This distinction is essential for customer explanation:

- READY: no request selected and no active request;
- SELECTED: a request is selected but has not been triggered;
- ACTIVE: the selected request has been triggered and its current outputs are applied.

### 6.3 Passenger Request Palette

The palette contains exactly four M1 request types:

- Normal
- Wheelchair
- Stroller
- Priority Area

Each item shows a recognizable icon, short label, and current visual state. The palette is the selection surface, not an authoring surface.

### 6.4 Door State

Door State is a first-class runtime input because customer-visible behavior may differ when the related door is closed or open.

M1 supports the configured related door for the selected binding, normally Door 2 in representative scenarios. The control exposes two values:

- CLOSED
- OPEN

When an ACTIVE binding is configured as door-reactive, changing Door State immediately recomputes its outputs and logs the semantic change. The user does not need to press Trigger again.

### 6.5 Press Trigger

Press Trigger activates the selected request. If no request is selected, the command is rejected with a clear, non-destructive message and no runtime state change.

M1 supports one active passenger request at a time. Triggering a different selected request replaces the previous active request according to the reducer rules and produces a traceable event.

### 6.6 Reset semantics

**Functional Reset** clears the active passenger-request function and its functional outputs while preserving:

- selected order;
- selected request;
- current Door State;
- accumulated Event Log, including the reset event.

After Functional Reset, lifecycle state is SELECTED if a request remains selected; otherwise it is READY.

**Demo Reset** restores the simulator to the order's initial demonstration state:

- no selected request;
- no active request;
- initial Door State;
- all functional outputs off;
- buzzer audio stopped;
- Signal / I/O reset to initial values;
- Event Log cleared and restarted with a single Demo Initialized entry;
- lifecycle state READY.

### 6.7 Runtime feedback

The Customer Demo must always make these states apparent:

- selected order;
- selected request;
- READY / SELECTED / ACTIVE lifecycle;
- related Door State;
- active visible outputs;
- buzzer logical state and audio availability;
- current logical signals;
- ordered semantic events.

---

## 7. Presentation Architecture

### 7.1 One state, multiple synchronized views

Side, Top, Driver Dashboard, Signal / I/O, Event Log, and audio are projections of one runtime state. No view owns independent functional truth.

```mermaid
flowchart LR
    C["User command"] --> R["Deterministic reducer"]
    B["Bundled order binding"] --> R
    R --> S["Single runtime state"]
    S --> V1["Side view"]
    S --> V2["Top view"]
    S --> V3["Driver Dashboard"]
    S --> IO["Signal / I/O"]
    S --> L["Event Log"]
    S --> A["Audio adapter"]
```

### 7.2 Side view

The Side view provides the external vehicle context and should show only M1-relevant state, such as:

- related door position;
- external STOP or status lamp state when configured;
- selected request location cue when useful for explanation.

### 7.3 Top view

The Top view establishes request location and door relationship. It should show:

- the controlled vehicle layout;
- the related door zone;
- the selected or active request zone;
- visible state changes relevant to the scenario.

### 7.4 Driver Dashboard view

The third view represents the driver's dashboard rather than a passenger-interior view. It should show:

- cluster passenger-request indication;
- Wheelchair, Stroller, Priority Area, or Normal request indication as configured;
- STOP request indication;
- door-open indication when relevant;
- driver alert;
- buzzer status cue.

The dashboard is a presentation abstraction, not an exact replica of a production cluster unless an order specifically provides approved assets.

### 7.5 Signal / I/O panel

The panel shows the current logical values required to explain the active scenario. It is not a complete vehicle signal database.

Each row contains:

- signal identifier;
- direction or role when useful (Input, Condition, Output);
- current value;
- optional human-readable label.

Representative values include:

- `INPUT_NORMAL_REQUEST`
- `INPUT_WHEELCHAIR_REQUEST`
- `INPUT_STROLLER_REQUEST`
- `INPUT_PRIORITY_AREA_REQUEST`
- `DOOR_2_STATE`
- `STOP_LAMP`
- `BUZZER`
- `CLUSTER_REQUEST_ICON`
- `DRIVER_ALERT`

### 7.6 Event Log

The Event Log records semantic demonstration events, not internal framework actions. Examples:

- Demo Initialized
- Order C Selected
- Wheelchair Request Selected
- Door 2 Set to Closed
- Wheelchair Trigger Pressed
- Wheelchair Request Activated
- STOP Lamp Turned On
- Buzzer Started
- Cluster Wheelchair Indication Turned On
- Door 2 Set to Open
- Driver Alert Cleared
- Functional Reset

Each event contains a monotonically increasing sequence number, a session-relative display time, an event type, and concise display text. M1 does not require durable or regulatory-grade audit history.

### 7.7 Buzzer behavior

The logical `BUZZER` output and audible playback are separate concerns:

- the reducer determines the logical buzzer state;
- an audio adapter attempts playback when the state turns on;
- browser audio restrictions or muted hardware must not change the logical state;
- the UI shows both the logical state and whether audio is unavailable or muted;
- Functional Reset, Demo Reset, order change, and request replacement cancel pending buzzer timers and stop playback.

---

## 8. Lean Architecture

### 8.1 Architecture principles

M1 follows five constraints:

1. Preserve the domain boundary between order configuration and runtime simulation.
2. Keep the runtime deterministic and testable.
3. Use one source of runtime truth.
4. Package all required content for offline browser execution.
5. Add future infrastructure only after a validated need.

### 8.2 Logical components

M1 contains:

- **Bundled Configuration:** representative orders, bindings, component references, layout, and labels.
- **Configuration Validator:** a small startup/build-time validator for required references and values.
- **Runtime Store:** the current order, selection, lifecycle, door input, active outputs, signals, events, and timer tokens.
- **Deterministic Reducer:** the only component that applies domain commands to runtime state.
- **Timer Adapter:** schedules or cancels the optional timed buzzer completion and dispatches a semantic timeout command.
- **Presentation Projections:** Side, Top, Driver Dashboard, Signal / I/O, and Event Log.
- **Audio Adapter:** maps logical buzzer transitions to best-effort audible playback.
- **Offline Browser Shell:** loads bundled data and assets without a backend.

### 8.3 Explicitly absent from M1

M1 has no:

- authoring application;
- server or API;
- database;
- compiler pipeline;
- runtime intermediate representation;
- package registry;
- release service;
- background worker;
- plugin architecture;
- generalized rules engine.

### 8.4 Cheap seams preserved

M1 preserves only inexpensive boundaries:

- configuration loading is separate from runtime reduction;
- timer and audio are adapters behind narrow interfaces;
- views read state rather than mutate domain behavior;
- source configuration is separate from visual assets;
- domain identifiers are stable within the M1 package.

These seams allow later replacement without implementing the future system now.

---

## 9. Minimum Domain Model

### 9.1 Order

An `Order` represents one customer-order demonstration package.

Minimum fields:

| Field | Meaning |
|---|---|
| `id` | Stable identifier within the package |
| `displayName` | Presenter-facing order name |
| `description` | Short order summary |
| `layoutId` | Reference to the controlled vehicle layout |
| `initialDoorStates` | Initial door values for Demo Reset |
| `scenarioBindingIds` | The four request bindings available for this order |

### 9.2 Component

A `Component` is a named visual or logical element referenced by bindings and views.

Minimum fields:

| Field | Meaning |
|---|---|
| `id` | Stable component identifier |
| `kind` | Button, Door, Lamp, Buzzer, ClusterIndication, DriverAlert, or Signal |
| `displayName` | Human-readable label |
| `viewAnchors` | Optional anchor references for the controlled layout |

M1 does not require a universal component catalog. Components only need to support the representative package.

### 9.3 OrderScenarioBinding

`OrderScenarioBinding` is the runtime-ready definition of one passenger-request behavior for one order. It is the central M1 domain object.

Minimum fields:

| Field | Meaning |
|---|---|
| `id` | Stable binding identifier |
| `orderId` | Owning order |
| `requestKind` | Normal, Wheelchair, Stroller, or PriorityArea |
| `triggerSignalId` | Logical input set by Press Trigger |
| `relatedDoorId` | Door condition used by the binding, when applicable |
| `closedOutputs` | Output values while the related door is CLOSED |
| `openOutputs` | Output values while the related door is OPEN |
| `buzzerDurationMs` | Optional positive duration; absent means state follows the output map |
| `selectionText` | Short customer-facing selected-state text |
| `activationText` | Short customer-facing active-state text |

The binding contains resolved component and signal identifiers. There is no `ScenarioTemplate`, `OrderScenarioBinding`, and `ResolvedScenarioPlan` chain in M1; only the runtime-ready binding survives.

### 9.4 OutputState

An output map contains only outputs needed by the M1 presentation:

- `stopLamp`: ON or OFF;
- `buzzer`: ON or OFF;
- `clusterIndication`: a supported indication identifier or NONE;
- `driverAlert`: a supported alert identifier or NONE;
- optional named output signals needed for Signal / I/O.

### 9.5 RuntimeState

The single `RuntimeState` contains:

| Field | Meaning |
|---|---|
| `orderId` | Current order |
| `lifecycle` | READY, SELECTED, or ACTIVE |
| `selectedBindingId` | Selected request binding, if any |
| `activeBindingId` | Active request binding, if any |
| `doorStates` | Current door inputs |
| `outputs` | Current resolved visible/logical outputs |
| `signals` | Current Signal / I/O values |
| `events` | Ordered semantic events for this session |
| `nextEventSequence` | Next monotonic event sequence |
| `pendingTimer` | Optional buzzer timer token and owning binding |
| `audioAvailability` | Available, Muted, or Blocked for presentation feedback |

### 9.6 SemanticEvent

Minimum fields:

- `sequence`;
- `elapsedMs` for display ordering within the session;
- `type`;
- `message`;
- optional `bindingId`, `componentId`, or signal/value metadata.

The event is a presentation trace, not an immutable audit record.

### 9.7 VehicleLayout

M1 uses one `VehicleLayout` with stable view anchors for Side, Top, and Driver Dashboard projections. Layout editing, multiple layout families, and arbitrary positioning are deferred.

---

## 10. Configuration Model

### 10.1 Representation

M1 configuration is stored as source-controlled JSON or TypeScript data bundled into the browser build. The implementation team may choose one of these two representations; the product architecture does not require both.

The data is intentionally runtime-ready. It describes what the demonstration should do, not how an author created it.

### 10.2 Representative shape

```json
{
  "id": "order-c-wheelchair",
  "orderId": "order-c",
  "requestKind": "Wheelchair",
  "triggerSignalId": "INPUT_WHEELCHAIR_REQUEST",
  "relatedDoorId": "DOOR_2",
  "closedOutputs": {
    "stopLamp": "ON",
    "buzzer": "ON",
    "clusterIndication": "WHEELCHAIR",
    "driverAlert": "WHEELCHAIR_REQUEST"
  },
  "openOutputs": {
    "stopLamp": "ON",
    "buzzer": "OFF",
    "clusterIndication": "WHEELCHAIR",
    "driverAlert": "NONE"
  },
  "buzzerDurationMs": 1500,
  "selectionText": "Wheelchair request selected",
  "activationText": "Wheelchair alighting request active"
}
```

This example is illustrative. The accepted representative behavior matrix in Section 11 is normative for M1 fixtures.

### 10.3 Minimum validation

The validator rejects the package before demonstration if:

- an order references a missing layout or binding;
- a binding references a missing order, component, signal, or related door;
- an order has duplicate request kinds;
- a request kind is outside the four M1 values;
- an output value or Door State is unsupported;
- `buzzerDurationMs` is present but not a positive finite integer;
- a binding declares a related door but lacks the required closed/open output maps;
- a user-facing label is missing.

Validation errors identify the exact order and binding. M1 does not require a visual validation workbench.

### 10.4 Reuse across orders

M1 reuses shared identifiers, layout anchors, display components, icons, audio assets, and reducer behavior. Each order still owns an explicit runtime-ready binding because the purpose is to demonstrate order-specific differences.

This is deliberate duplication at a small scale. Twelve explicit bindings are easier to inspect and validate than a template/override/compiler system.

A template-and-override model becomes justified only when real authoring work shows that repeated maintenance is costly or error-prone.

---

## 11. Representative M1 Behavior Matrix

The fixture set must demonstrate increasing order complexity without pretending to model every future customer order.

### 11.1 Order characteristics

| Order | Demonstration purpose | Behavior profile |
|---|---|---|
| Order A | Basic passenger-request behavior | STOP lamp and buzzer; limited dashboard indication |
| Order B | Enhanced driver communication | STOP lamp, buzzer, request-specific cluster indication |
| Order C | Door-reactive behavior | Order B behavior plus driver alert and meaningful Closed/Open differences |

### 11.2 Required bindings

Each order contains exactly one binding for each request kind:

- Normal
- Wheelchair
- Stroller
- Priority Area

This produces twelve M1 bindings.

### 11.3 Representative output intent

| Order | Door Closed after trigger | Door Open while active |
|---|---|---|
| Order A | STOP lamp ON; buzzer ON for configured duration; no required request-specific cluster icon; driver alert NONE | STOP lamp remains ON; buzzer OFF; no required request-specific cluster icon; driver alert NONE |
| Order B | STOP lamp ON; buzzer ON for configured duration; request-specific cluster indication ON; driver alert NONE | STOP lamp ON; buzzer OFF; request-specific cluster indication remains ON; driver alert NONE |
| Order C | STOP lamp ON; buzzer ON for configured duration; request-specific cluster indication ON; request-specific driver alert ON | STOP lamp ON; buzzer OFF; request-specific cluster indication remains ON; driver alert clears |

The four request kinds use distinct trigger signals, labels, icons, and Event Log text. If a production order requires different behavior, that behavior belongs to a later validated configuration set, not to generalized M1 logic.

---

## 12. Runtime Behavior

### 12.1 Commands

The public runtime command set is:

- `SELECT_ORDER(orderId)`
- `SELECT_REQUEST(bindingId)`
- `SET_DOOR_STATE(doorId, state)`
- `PRESS_TRIGGER`
- `RESET_FUNCTION`
- `RESET_DEMO`
- `BUZZER_TIMEOUT(bindingId, timerToken)`

`BUZZER_TIMEOUT` is dispatched only by the timer adapter. It is included because timed buzzer completion must remain deterministic and testable.

### 12.2 Reducer contract

Given the same initial state, bundled configuration, and ordered command sequence, the reducer produces the same sequence of runtime states and semantic events.

The reducer:

- does not read the clock directly;
- does not play audio;
- does not access the filesystem, network, or browser storage;
- does not mutate view components;
- does not generate random identifiers;
- returns timer and audio effects for adapters to execute.

### 12.3 Command acceptance

| Command | READY | SELECTED | ACTIVE |
|---|---|---|---|
| Select Order | Accept; reset to the selected order's initial state | Accept; reset to the selected order's initial state | Accept; cancel active effects and reset to the selected order's initial state |
| Select Request | Accept → SELECTED | Accept; replace selection | Accept; selection changes, current active request remains until Press Trigger or reset |
| Set Door State | Accept | Accept | Accept; recompute active outputs when related |
| Press Trigger | Reject without selection | Accept → ACTIVE | Accept; activate selected binding and replace prior active binding if different |
| Functional Reset | No-op with optional explanatory feedback | Preserve SELECTED | Clear active function → SELECTED |
| Demo Reset | Reset to READY | Reset to READY | Cancel effects and reset to READY |

### 12.4 Active binding resolution

When a request activates, the reducer:

1. sets the binding's trigger input signal ON;
2. reads the current state of its related door;
3. selects `closedOutputs` or `openOutputs`;
4. writes visible and logical outputs into the single runtime state;
5. appends semantic events in a stable order;
6. requests buzzer playback if the logical buzzer transitioned ON;
7. schedules a timeout if a duration is configured.

### 12.5 Door reactivity

When the related door changes while a binding is ACTIVE, the reducer recomputes the binding's output map. It emits events only for semantic changes, such as Buzzer Turned Off or Driver Alert Cleared.

A door change unrelated to the active binding updates its signal and door visualization but does not recompute unrelated outputs.

### 12.6 One active request

M1 permits only one active passenger request. This keeps the demonstration understandable and avoids unvalidated arbitration behavior.

If the selected request differs from the active request, the presenter may inspect the selection while the current request remains active. Press Trigger replaces the active request atomically in reducer terms: old effects are cancelled, old request signals are cleared, and the selected binding becomes active.

### 12.7 Timer behavior

If a binding has `buzzerDurationMs`:

- activation returns a schedule-timer effect with a unique runtime token;
- replacement, order change, Functional Reset, Demo Reset, or relevant door change cancels the prior timer;
- a timeout is applied only if both binding ID and token still match the pending timer;
- stale timeouts are ignored;
- tests use a fake clock or directly dispatch timeout commands.

M1 does not implement a general scheduling engine.

---

## 13. Minimum Persistence and Packaging

### 13.1 Persistence

M1 has no user-editable product persistence.

- Order configuration lives in source-controlled data files.
- Visual and audio assets live as ordinary project files.
- The browser loads the bundled content into memory.
- Runtime session state is ephemeral.
- Reloading the page performs the equivalent of Demo Reset.
- Event Log data is not retained after the session.

Browser local storage, IndexedDB, SQLite, server databases, immutable snapshots, and workspace journals are not required.

### 13.2 Offline package

The application engineer receives one ZIP containing:

- the self-contained browser application;
- bundled order configuration;
- bundled vehicle, icon, cluster, and audio assets;
- a concise README with open/run instructions and supported-browser statement.

The preferred package opens through the simplest mechanism proven to work in the target company environment. If the browser permits the required application behavior directly from the extracted package, no local host is included.

### 13.3 Package checks

Before handoff, the team verifies:

- required files are present;
- no network resource is required;
- assets resolve from the extracted package;
- all three representative orders load;
- all twelve bindings are selectable;
- audio failure degrades visibly and safely;
- the primary flow works on the agreed browser;
- the ZIP can be extracted and opened from a normal user directory.

A SHA-256 checksum may accompany the package as a low-cost transfer check. It is not a release-governance system.

### 13.4 No exact-byte requirement

M1 requires reproducible behavior from source, not byte-for-byte identical ZIP regeneration. Deterministic ZIP timestamps, content-addressed asset stores, generation receipts, and exact-byte recovery are deferred.

---

## 14. Testing Strategy

### 14.1 Test objective

Testing protects the current validation risk: the demonstration must show the configured behavior consistently and reset cleanly.

### 14.2 Required automated tests

**Configuration validation**

- all three orders load;
- each order has exactly four distinct request bindings;
- references and enum values are valid;
- invalid duration and missing door output maps are rejected.

**Reducer traces**

- one trace for each of the twelve bindings from selection through activation;
- representative Closed-to-Open reactivity for each order profile;
- request replacement;
- order change while active;
- Functional Reset from ACTIVE;
- Demo Reset from READY, SELECTED, and ACTIVE;
- stale buzzer timeout ignored;
- audio unavailability does not alter logical `BUZZER` state.

**Projection consistency**

- Side, Top, Driver Dashboard, Signal / I/O, and Event Log derive from the same expected runtime state;
- lifecycle and selected/active request cues agree;
- door and output changes appear in all relevant projections.

**Offline smoke flow**

- open the extracted package in the agreed browser;
- select an order and Wheelchair request;
- set Door 2 Closed;
- press trigger;
- confirm visible/logical outputs;
- set Door 2 Open;
- confirm reactive changes;
- run Functional Reset and Demo Reset;
- confirm no network dependency.

### 14.3 Golden traces

M1 may store small, human-readable expected state/event traces for the twelve bindings. They are test fixtures, not a generalized Golden Trace platform. Reviewers should be able to understand the expected cause-and-effect without specialized tooling.

### 14.4 Manual rehearsal

At least one application engineer conducts a structured rehearsal using the packaged build. The rehearsal records:

- whether the order and request controls are clear;
- whether door-dependent differences are easy to explain;
- whether the three views help or distract;
- whether Signal / I/O and Event Log answer technical questions;
- whether reset behavior supports a natural customer conversation;
- what missing behavior prevents representative demonstration.

### 14.5 Not required in M1

M1 does not require high-scale load tests, multi-user concurrency tests, database recovery tests, cryptographic signing tests, penetration certification, regulatory audit tests, or generalized compiler conformance suites.

---

## 15. M1 Acceptance Criteria

M1 is accepted only when all of the following are true:

### 15.1 Product behavior

- Order A, B, and C are selectable and clearly identified.
- Normal, Wheelchair, Stroller, and Priority Area are available for every order.
- Selecting a request changes lifecycle to SELECTED without activating outputs.
- Press Trigger changes lifecycle to ACTIVE and applies the binding's configured outputs.
- Door State changes the active behavior according to the binding without another trigger.
- STOP lamp, buzzer, cluster indication, driver alert, Signal / I/O, and Event Log are all represented.
- Side, Top, and Driver Dashboard views remain synchronized.
- Functional Reset and Demo Reset match Section 6.6.
- only one request is active at a time.

### 15.2 Runtime quality

- all commands flow through the reducer;
- automated traces are deterministic;
- stale timers cannot change a reset or replaced request;
- logical buzzer state remains correct when audio cannot play;
- invalid bundled configuration fails with actionable diagnostics before demonstration.

### 15.3 Packaging

- the package runs offline on the agreed browser and company-computer environment;
- no installation, administrator privilege, backend service, or network connection is required;
- a README explains how to extract, open, demonstrate, reset, and troubleshoot audio;
- all package checks in Section 13.3 pass.

### 15.4 Validation evidence

- the twelve representative bindings have reviewed expected traces;
- an application engineer completes the rehearsal;
- feedback is captured against the M1 validation questions;
- the product owner decides whether M2 authoring work is justified.

---

## 16. Milestone Sequence

### 16.1 Prototype

**Purpose:** Prove that the customer-facing interaction is understandable.

**Deliver:**

- one order and one Wheelchair request;
- Side, Top, and Driver Dashboard presentation;
- Door 2 Closed/Open;
- trigger, outputs, Signal / I/O, Event Log, audio, and resets;
- responsive browser prototype.

**Exit decision:** Approve the interaction direction and visual hierarchy. Do not infer architecture scale from prototype code.

### 16.2 M1 — Customer Demo validation

**Purpose:** Validate representative order-specific passenger-request demonstrations.

**Deliver:**

- three orders × four request kinds;
- one controlled layout;
- runtime-ready bindings;
- validator, reducer, timer/audio adapters, and synchronized projections;
- offline browser package;
- focused automated traces and manual application-engineer rehearsal.

**Exit decision:** Decide whether the product is useful enough to invest in self-service authoring and broader configuration coverage.

### 16.3 M2 — Minimal internal authoring, only if justified

**Purpose:** Reduce developer involvement in creating a demo package after M1 proves product usefulness.

Potential M2 scope is intentionally narrow:

- a separate Internal Authoring Studio;
- guided forms for the existing M1 binding model;
- create/open/save one project file;
- validate required fields and references;
- preview using the same reducer;
- export a separate Customer Demo package;
- basic invalid-draft handling.

M2 is not automatically approved by this specification. Its scope must be confirmed from M1 evidence.

### 16.4 Production hardening

**Purpose:** Address operational risks demonstrated by real pilots.

Possible work includes system integrations, multiple layouts, durable workspace behavior, release governance, stronger package integrity, deployment controls, or richer logic. Each item requires its own trigger and design approval.

---

## 17. Deferred Architecture and Revisit Triggers

| Deferred item | Why it is deferred | Explicit trigger to revisit |
|---|---|---|
| Internal Authoring Studio | M1 tests customer-demo value, not authoring efficiency | M1 succeeds and developer configuration effort becomes a measured bottleneck |
| ScenarioTemplate plus overrides | Twelve explicit bindings are inspectable and manageable | Real orders show repeated edits causing defects or unacceptable authoring time |
| Compiler / resolver / ResolvedScenarioPlan | Bindings are already runtime-ready | Authoring data becomes intentionally different from runtime data and needs validated transformation |
| Runtime IR versioning | There is one bundled producer and consumer | Independently released producers/consumers or stored packages require compatibility across versions |
| Visual Rule Graph | M1 behavior is a small closed/open mapping | Application engineers require logic that forms meaningful branches, sequences, or reusable subgraphs |
| General timing engine | Only optional buzzer duration is required | Multiple concurrent delays, pulses, cancellations, or sequences appear in accepted scenarios |
| Function Library integration | No current integration contract is defined | The system of record exposes a stable, authorized interface and manual duplication is proven costly |
| Function Configuration integration | Same as above | A pilot requires verified import/export ownership and semantic mapping |
| Pin Definition integration | M1 displays logical signals, not physical wiring | Customers need pin-level evidence and an authoritative source is available |
| Product database | Bundled configuration is sufficient | Users must create, search, share, or retain many projects independently of source control |
| Immutable snapshots and atomic HEAD | No in-app editable workspace exists | Authoring introduces crash-recovery or partial-save risk that ordinary atomic file write cannot manage |
| Workspace or catalog locking | M1 is single-session and read-only | Concurrent writers to the same project/catalog become a real supported workflow |
| Content-addressed assets | Ordinary bundled files are adequate | Large shared asset sets create measurable duplication, cache, or integrity problems |
| Release Candidate / Immutable Release | M1 needs a usable demo ZIP, not governance states | Organizational approval, rollback, traceability, or regulated handoff requires controlled promotion |
| Resolution Receipt | No resolution stage exists | A future compiler must prove how source inputs became runtime behavior |
| Generation Attempt / Receipt | Ordinary build logs are sufficient | Auditable package generation and recovery become contractual requirements |
| Deterministic ZIP / exact-byte regeneration | Behavioral reproducibility is sufficient | Signing, archival restoration, or regulated comparison requires identical bytes |
| Go local host | Direct offline browser package is preferred | Target browser restrictions prevent required routing, asset, or audio behavior and the issue is reproduced |
| Package signing / strong integrity controls | Package is transferred in a controlled pilot | Distribution expands, tampering risk is identified, or company policy mandates signing |
| Multi-user roles and authentication | No M1 multi-user service exists | A hosted or shared authoring workflow is approved |

Documentation of a deferred item is not approval to implement it.

---

## 18. Future Integration Constraints

M1 does not integrate with Function Library, Function Configuration, Pin Definition, Excel, CSV, or the existing online system. The following cheap constraints keep future evaluation possible:

- use stable string identifiers for orders, components, signals, doors, and bindings;
- keep user-facing labels separate from identifiers;
- distinguish logical signals from visual components;
- keep configuration loading behind a small boundary;
- keep the reducer independent from storage and transport;
- record the source system and source version only when a real integration is approved;
- do not embed database keys, pin semantics, or external protocol assumptions into the reducer.

These constraints do not require adapters, schemas, APIs, synchronizers, or import pipelines in M1.

---

## 19. Things We Deliberately Will NOT Solve Yet

- We will not let users author scenarios in M1.
- We will not model every commercial-vehicle electrical function.
- We will not support arbitrary Boolean expressions, graphs, sequences, or state machines.
- We will not run a compiler or generate a versioned runtime IR.
- We will not connect to real vehicles, CAN, LIN, PLCs, or diagnostic interfaces.
- We will not import Excel or CSV.
- We will not integrate with existing online engineering systems.
- We will not map logical signals to physical pins.
- We will not create a universal component or function catalog.
- We will not support multiple editable vehicle layouts.
- We will not persist customer sessions or Event Logs.
- We will not build a database, API server, cloud service, or account system.
- We will not solve concurrent editing, locking, or conflict resolution.
- We will not build immutable snapshots, atomic HEAD pointers, or workspace journals.
- We will not introduce content-addressed asset storage.
- We will not create Release Candidate, Immutable Release, Resolution Receipt, Generation Attempt, or Generation Receipt entities.
- We will not guarantee deterministic ZIP bytes or exact-byte regeneration.
- We will not add a Go local host unless the target environment proves it necessary.
- We will not claim regulatory-grade auditability, cybersecurity certification, or homologation evidence.
- We will not optimize for hundreds of orders, multiple organizations, or hostile public distribution.
- We will not build future Visual Rule Graph infrastructure behind an unused seam.

---

## 20. Architectural Decision Record

### ADR-01 — Customer Demo first

**Decision:** M1 contains the Customer Demo only.  
**Reason:** The milestone validates customer communication value. Authoring does not answer that question.  
**Consequence:** Developers maintain the twelve representative bindings in source-controlled data for M1.

### ADR-02 — Runtime-ready order bindings

**Decision:** Use one runtime-ready `OrderScenarioBinding` representation.  
**Reason:** M1 has a small, controlled fixture set and no authoring source model.  
**Consequence:** No template/override compiler or resolved-plan artifact exists.

### ADR-03 — Deterministic reducer

**Decision:** All domain commands pass through a pure reducer.  
**Reason:** Synchronized views, reset correctness, and reproducible demonstrations are current risks.  
**Consequence:** Time and audio are external effects; the reducer remains testable without a browser.

### ADR-04 — Ephemeral runtime

**Decision:** M1 runtime state exists only in memory.  
**Reason:** Users do not edit or resume projects in the Customer Demo.  
**Consequence:** Reload equals Demo Reset; Event Log is session-only.

### ADR-05 — Offline browser package

**Decision:** Deliver a self-contained browser package that requires no installation or network.  
**Reason:** Cross-operating-system customer demonstrations and company-computer transfer are current requirements.  
**Consequence:** A local host is included only if the validated target browser requires one.

### ADR-06 — One active request

**Decision:** Only one passenger request may be active.  
**Reason:** Simultaneous-request arbitration is not required to validate the product.  
**Consequence:** Activating another request replaces the current one predictably.

### ADR-07 — One controlled layout

**Decision:** M1 uses one vehicle layout with Side, Top, and Driver Dashboard projections.  
**Reason:** Order-behavior clarity is the validation target; layout authoring is not.  
**Consequence:** Order variation is expressed through bindings and outputs, not arbitrary geometry.

---

## Appendix A — Illustrative Order C Wheelchair Trace

Initial conditions:

- Order C selected;
- lifecycle READY;
- Door 2 CLOSED;
- all request outputs OFF.

Trace:

1. `SELECT_REQUEST(order-c-wheelchair)`
   - lifecycle becomes SELECTED;
   - no functional outputs change;
   - event: Wheelchair Request Selected.
2. `PRESS_TRIGGER`
   - lifecycle becomes ACTIVE;
   - `INPUT_WHEELCHAIR_REQUEST = ON`;
   - `STOP_LAMP = ON`;
   - `BUZZER = ON`;
   - `CLUSTER_REQUEST_ICON = WHEELCHAIR`;
   - `DRIVER_ALERT = WHEELCHAIR_REQUEST`;
   - timed buzzer effect scheduled.
3. `SET_DOOR_STATE(DOOR_2, OPEN)`
   - `DOOR_2_STATE = OPEN`;
   - `STOP_LAMP` remains ON;
   - `BUZZER = OFF`;
   - cluster Wheelchair indication remains ON;
   - `DRIVER_ALERT = NONE`;
   - pending buzzer timer cancelled;
   - semantic change events appended.
4. `RESET_FUNCTION`
   - active binding cleared;
   - trigger input and outputs cleared;
   - lifecycle becomes SELECTED;
   - Door 2 remains OPEN;
   - Event Log remains and records Functional Reset.
5. `RESET_DEMO`
   - selection cleared;
   - Door 2 returns to the order's initial CLOSED state;
   - all outputs OFF;
   - lifecycle READY;
   - Event Log restarts with Demo Initialized.

---

## Appendix B — Review and Change Control

This specification is the approved basis for M1 implementation planning. Any proposed change that adds an authoring surface, persistence layer, server, compiler, generalized rule representation, release-governance entity, or integration must be treated as a scope change and approved separately.

Minor adjustments to representative labels, icons, colors, copy, and fixture values may be made during design and implementation review if they do not change the domain or architectural boundaries in this document.

The first post-M1 architecture review must begin with observed rehearsal and pilot evidence, not with the deferred architecture list.
