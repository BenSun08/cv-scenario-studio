# CV Scenario Studio

Explore how bus doors, indicators and the buzzer respond to passenger requests. The offline demos use illustrative data and never connect to a vehicle.

| What do you want to do? | Where to start |
| --- | --- |
| **Use the released demo · M1 v0.1.0 · 中文界面** | [Download and run](#download-v010) · [Presenter guide / 双语演示指南](deliverables/m1/README.txt) · [Release notes](CHANGELOG.md) |
| **Customer Demo A1 · English / 中文 · 已确认的展示基准** | [Try the offline prototype / 体验原型](prototype/customer-demo-a/README.md) · [新版需求与验收](docs/product/customer-demo/PRD.md#按任务选读) |
| **Order export PoC · 独立技术验证** | [Open the offline editor / 打开工程师原型](deliverables/Export-PoC/Engineer.html) · [操作、样例与验证范围](prototype/export-poc/README.md) |
| **Explore the Studio design · 工程师端与客户播放器** | [产品设计](docs/product/studio/PRD.md) · [10 份离线草图](docs/product/studio/sketches/index.html) · [按模块查设计与验收](docs/architecture/README.md#按业务模块查找设计与验收) |
| **M6 · Flows / 流程编排** | [Record, edit and replay](#m6-workbench) · [Offline practice / 离线练习](#m6-internal-practice) · [流程与独立预期](docs/product/studio/delivery.md#流程编排) |
| **M5 · Studio rules / 参数与规则** | [Edit door timers and review changes](#m5-workbench) · [矩阵验收](docs/product/studio/workbench.md#w2-验收用例) |
| **M4 · Studio workspace / 本地工程** | [Open orders and recover a working copy](#m4-workspace) · [工作区与工程格式](docs/architecture/m4-workspace.md) |
| **M3 · Bilingual offline player / 双语离线播放器** | [Build five synthetic orders and try the controls](#m3-offline-player) · [回放与独立判据](#m3-simulation) |
| **Studio · M2–M8 · 正式执行基线已确认** | [实施计划与验收标准](docs/planning/plan.md) · [开发任务、进度与证据](docs/planning/todo.md#当前状态) |

Studio targets v1.0.0. See the [task tracker](docs/planning/todo.md#当前状态) for development status. To try A1, the export experiment or the sketches, download the files and open the HTML locally. Keep the entire `sketches/` folder together.

## Download v0.1.0

[Offline ZIP](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip) · [SHA-256](https://github.com/BenSun08/cv-scenario-studio/releases/download/v0.1.0/CV-Scenario-Studio-M1.zip.sha256)

1. Download both named files from Assets. The automatic source archives require a development build.
2. In PowerShell, compare `Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256` with the first field of the checksum file. Stop if they differ.
3. Use **Extract All**, disconnect and open `CV-Scenario-Studio.html` in Edge or Chrome. You only need the browser.

### Try M1 in one minute

Start with Order A and three closed doors. Choose **Order C → 轮椅 → 下车**. Selection alone has no output. Open **2 门** to stop the 1.5 s buzzer and clear the driver alert. Close it to restore the alert and restart the buzzer. Other installed doors leave these outputs unchanged.

M1 has three selectable orders, four layouts and one active request. Use the door switches to operate doors. Rotate the silver/blue model, zoom or switch to Side and Top without resetting the session. Both flat views work without WebGL. For resets, sound and event history see the [presenter guide](deliverables/m1/README.txt).

## Run the project

The root npm development server and packaged ZIP target M1. For other work, choose the [artifact and its checks](docs/contributing.md#verification) first.

Prefer Node 24.14+ (24.x) with npm 11. For existing Node 20 environments, use 20.19+ (20.x) with npm 10 and the reviewed lockfile. The default in [`.nvmrc`](.nvmrc) is 24. [Node 20 is end-of-life](https://nodejs.org/en/about/eol). Vite requires at least 20.19.0 on that line, and the test suite pins Vitest 4 for compatibility.

```sh
npm ci
npm run dev
```

Open the printed loopback URL. The initial install usually requires network access. For a standalone build run `npm run build` and open `dist/index.html`. To create the ZIP and checksum in `deliverables/`, run `npm run package:offline` followed by `npm run verify:package`.

## Studio workspaces

Use the same clean install from the root. These commands cover the Studio workspaces separately from M1.

| Command | Scope |
| --- | --- |
| `npm run check:docs` | Documentation links, references, contracts, negative examples and synthetic milestone reporting tests |
| `npm run metrics -- compare` | Rebuild the private [milestone comparison](docs/qa/milestone-metrics.md) from local handoff records |
| `npm run check:boundaries` | Import and environment rules plus negative fixtures |
| `npm run typecheck:studio` | All six workspaces, tests and build configurations |
| `npm run test:studio` | Vitest in Node, without a WebView |
| `npm run test:portable` | Reject an unexpected Windows variant, dependencies or digest |
| `npm run build:packages` | Compile core, scenario, visuals and project independently |
| `npm run build:customer` | Build the M3 template and five self-contained orders at `apps/player/dist/customer/` |
| `npm run build:player` | Build the M2 player at `apps/player/dist/index.html` and the separate M3 files |
| `npm run build:studio` | Build the player then Studio at `apps/studio/dist/index.html` |
| `npm run test:studio:browser` | Open the built files offline in Chrome |
| `npm run verify:studio` | Run the Studio checks and builds in sequence |
| `npm run rehearse:m2` | After the Studio build, replay the full edit, export and readback, then open the exact standalone HTML in a new offline process |
| `npm run replay:m2` | Produce deterministic R1, R2, R3 and retiming evidence. Add `-- --verify <file>` to compare a saved replay |
| `npm run measure:m2` | After the Studio build, measure 13 synthetic profiles and the two offline browser apps locally |
| `npm run handoff:m3` | After building the customer files, verify the ORBIT-417 projection and three M4-00 samples. Write a fresh internal copy with a bilingual start page, schemas, checklists, traces and file digests |
| `npm run handoff:m4` | After the Studio build, create and verify an internal order pack across four layouts, forks, a pending draft and protected originals |
| `npm run measure:m4` | After the Studio build, measure five cold starts and 13 offline authoring profiles. See [inputs, timing boundaries and limitations](docs/qa/m4-measurement.md) |
| `npm run handoff:m5` | Build Studio first. Generate a fresh [offline trial](#m5-workbench), six synthetic projects and their rule traces. Use `-- --m4` to compare the pinned internal M4 order |
| `npm run measure:m5` | After the Studio build, check startup, two size protections, and 13 profiles covering rule changes, matrix switching, preview and save. Each key response must come from the same player that passed the preview checks. See [M5 measurements and limits](docs/qa/m5-measurement.md) |
| `npm run handoff:m6` | After building Studio, create and verify the [bilingual practice pack](#m6-internal-practice). Add `-- --m5` to use the preserved M5 inputs |
| `npm run measure:m6` | After building Studio, time 20 offline batch runs per size and check coverage, storage and [memory measurements](docs/qa/m6-measurement.md) |
| `npm run replay:m3` | Run the formal engine against seven synthetic cases and compare six time adapters. Add `-- --verify <traces.json>` to verify a previous run |

### M6 workbench

Run `npm run build:studio` and open a copy of `apps/studio/dist/index.html` named `Studio-M6.html` in Chrome or Edge. Create a three-door order and open **流程编排**. The browser works offline and saves a new project download. Use a separate workspace for each internal desktop build.

1. **F3 录制新流程** starts a separate draft. Choose **流程初态 · 1 号门打开** and **开始手动录制**. Press **普通下车请求**, advance 800 ms and press it again. Finish and add the recording to the step list. In real time, use **暂停思考** to freeze the clock. Cancelling leaves the order intact.
2. In **F1 步骤列表** edit the first step. Add a duration check from the bell turning on to turning off. Set duration and observation to 1300 ms and tolerance to zero. Add a second-step **无新增响应** check with a 1000 ms window. Enter your own bilingual explanations. Save unfinished steps if needed. They remain unverified until you supply the expected behavior.
3. Choose **快速验证** and inspect **F2 时间轴**. The lights go out at 1300 ms. The second observation ends at 1800 ms. Move the second action to 1400 ms and run again to see an extra response. Restore a step to compare attempts or use undo to restore the interval. Changing configuration requires a new run.
4. To try anti-pinch timing, start another recording with passenger door buttons enabled. Press the outside door 2 button, advance 6900 ms and apply obstruction on door 2. End the recording. You can keep the fixed gap or explicitly convert to a wait for 500 ms of continuous closing. Verify from the beginning after any timer change.
5. Open **步骤文案 2** or **T1 就地编辑** on a selected item. Type Chinese and English, for example “等待 `{delay}` 毫秒” and “Wait `{delay}` ms”. Choose **存为待核对** to save an incomplete pair. Edit the other side in **双语校对**, check the parameter values and confirm. You can restore the original wording from the same editor.
6. In **T3 预览** or **客户预览 2**, switch languages in the embedded offline player. Check the three-column, narrow and enlarged layouts. Click a step, a position or a log entry, then **反查** to return to that text. A step opens its flow alone. Studio keeps the full review record in the project.
7. Open **独立验证**. Run one flow or **全部批验**. Differences leave other executable steps running. A wait timeout leaves its action unexecuted and the rest of that flow uncovered. Use the result links to inspect a step, device, rule or caption.
8. In **关键规则**, follow **定位规则** or start **新建用例** for a branch. Write its own starting conditions, actions and checks. Reusing another flow copies its inputs and leaves every expectation blank. **独立用例** also works on a zero-flow order.
9. Save and reopen the project. A stale result retains its original steps and observations. A new run starts at the initial conditions. Cases, evidence and review metadata stay in the engineering project. The player receives only the selected demonstrations. If adding results would exceed the archive limit, the order stays unchanged and Studio displays the results for this visit only.

### M6 internal practice

Run `npm run build:studio`, then `npm run handoff:m6`. Open **START.html** in the printed folder under `deliverables/internal/handoffs/`. Switch the guide between English and 简体中文, launch Studio and open a copy of a project. Try each exercise before revealing the reference steps. Save each attempt in a separate folder.

| Start in | What to check |
| --- | --- |
| `project/demo-source.cvproj` | Record the outside button on door 2. In F2 set its delay to 200 ms. The door opens fully at 1600 ms and starts closing at 4600 ms. Compare the original 5000 ms expectation with the revised 3000 ms setting in both languages. Keep the difference and corrected copies. |
| `project/ten-unrun.cvproj` | Run the untested sixth flow. The full batch has six passes, two differences and two timeouts. Inspect both unexecuted actions and both uncovered steps. Compare with `ten-corrected.cvproj`. Ten passing demonstrations still leave missing rule evidence. |
| `project/missing.cvproj` | Leave the flow list empty. Create two cases that release the sensor and stroller holds in opposite orders. The last release at 2700 ms starts a 5000 ms timer. Compare with `complete.cvproj`, then edit an expectation or the door policy and reopen to inspect stale results. |
| A copy of `workspaces/` | Follow ORBIT-417 from west to east. Compare the initial switch change, rerun, and private-only edit. The last edit changes the verification result and preserves the player bytes. |

The default exercise rebuilds synthetic inputs. With the original local M5 handoff, `npm run handoff:m6 -- --m5` checks the pinned originals before and after the exercise. See `checks/verification.json` for the build, observed results and file identities. From the practice folder, run `shasum -a 256 -c SHA256SUMS`. In **独立验证**, expand **本地复现摘要** to copy result numbers, statuses and times without order names or paths. Keep the full projects, screenshots and traces internal.

The [tracker](docs/planning/todo.md#m6) records engineering evidence and the separate owner exercise. [Batch results](docs/qa/m6-measurement.md) distinguish saved and view-only evidence. M7 covers customer delivery and archiving.

### M5 workbench

Run `npm run build:studio` and open a copy of `apps/studio/dist/index.html` named `Studio-M5.html` in Chrome or Edge. The [workspace](#m4-workspace) and original order files remain available. Use a separate directory for each internal Windows build.

On the M5 desktop, you can select **保存工程** while automatic recovery is writing. One manual save waits for that write to finish and uses the changes applied when you clicked. Wait for **保存成功 · 已回读验证**. If you kept editing, **有未保存修改** means the newer changes still need saving.

Create a **单节三门** order. Under **参数矩阵**, change the outside timer of door 2 from 5 to 3 seconds. Select **核对修改** and review the exclusions before **确认套用**. The inside timer stays at 7 seconds. Use **来源核实** to confirm the new value with a basis before trying it. Undo changes the latest transaction, including a verification. For a reference order, import its original snapshot into the same library to restore a mapped field. [W2-06](docs/product/studio/workbench.md#w2-06-恢复与撤销对照) distinguishes the inherited 4.1 seconds from the 5 second field basis. Review the [execution record](docs/planning/todo.md#当前状态) for checks and the outstanding personal trials.

Open **设备与场景 → 按钮属性** for the selected button. Compare a saved reference, change its request group or link other backlights. Use **车辆与门 → 快速修改** for the same quantity, symbol and accepted color checks. To make only three of twelve units independent, use **拆分与合并** first. Review the count and affected references, then change the new unit’s logic. An equivalent group needs one scene representative. The physical STOP label never creates a driver light.

Open **请求与反馈** to select or add a request. **编辑反馈** changes clearing doors, repeat behavior, each lamp’s duration and buzzer overlap. A finite lamp can finish its remaining time after release. Choose **恢复默认** on one lamp to follow its request again. In **试演与反查** select 轮椅, locate 上车辅助请求 and compare S05 with S13. Switching scenes keeps one request. With 普通下车 and 轮椅下车 active, opening door 1 clears only the ordinary request. Driver STOP stays on until door 2 opens. See the [customer acceptance examples](docs/product/customer-demo/requests.md#验收示例).

With door 1 open, set **普通下车** to **仅重新计时** and disable **允许重计** on both lamps. Press STOP twice, 0.8 seconds apart. The lamps go out at 1.3 seconds and the request stays active until 2.1 seconds. The activity log shows the request timer restart. A check expecting no new response reports a difference.

Under **业务规则**, choose **功能预设** to link a switch to an existing request. **L1 规则** edits the conditions and branches. **L2 判定表** lists the states checked, any unexamined combinations and branches to try. After source verification, open **L3 事件回放**, start from the order’s initial state and turn the switch on. Select the condition, lamp or timer in the trace to edit it. Verify the change and use **从同一初态重放** to repeat the same timed inputs. A matching local reference shows both event sequences in order. Reset discards the current trial’s inputs.

Choose **车门控制**. Select door 2 in G2 to change its travel time, hold switches or obstruction protection. Open a source cell to change permission, request memory, closing or takeover. The same delay is visible under **参数矩阵**. Removing a sensor lists every automatic source it will turn manual. Check the impact first and use one undo to restore the sensor and all three strategies.

After verification, select **G3 实时门控**. Trigger the outside request before enabling it, advance the clock, then enable it. Compare the last operation with the source that controls closing. Release holds one at a time to see when a fresh countdown starts. Under **断电保持**, add an object, choose its clock and restoration policy, then review the entire list before applying. Use power off and on in G3 to compare the state before and after each transition.

To check a change against an existing flow, import the complete ORBIT-417 sample and choose **继续修订 → 试演与反查**. Select **使能前按键的两种结果 → 复验当前流程**. Change door 2 outside from 4.1 to 3 seconds and verify its source. Run the same flow again and compare the two event times. The saved expectation stays at 4.1 ± 0.08 seconds. The customer player reports the early response as well. This local check uses the selected flow's own initial state and leaves the order’s independent checks and review evidence intact.

Run `npm run handoff:m5` for an offline practice pack under `deliverables/internal/handoffs/m5-*`. Open **START.html** in the printed directory and keep its folders together. Try the shared-button investigation, then create an independent four-door order before opening the reference. The original and revised copies are separate. Use **checks/harbor.json** to compare rule versions, branches, inputs and logical times. **checks/verification.json** records the build revision and readbacks. Verify the extracted files with `shasum -a 256 -c SHA256SUMS` from that directory.

The default command rebuilds the M4 exercise through Studio. When the preserved M4 handoff is available, `npm run handoff:m5 -- --m4` reads the pinned original and verifies it stayed unchanged. Both modes use synthetic data. The answer key includes five sets of L3 inputs. The checks enter the displayed labels and elapsed times through Studio and compare the visible event sequence with the reference. The engineering pack and its traces are for internal review only.

For the [M5 handoff](docs/planning/todo.md#2026-12-31--m5-15-集成验证与交接), the owner authorized Computer Use to check S05 and S13 and to create a separate four-door order. These exercises count as conditional completion for M5-04 through M5-06 and M5-15. Personal testing and formal acceptance remain pending. On the prepared Mac, use the **Workspace-A.command** or **Workspace-B.command** launcher supplied with the internal desktop build. In one direct launch, the app stalled while reading the default directory.

The [measurements](docs/qa/m5-measurement.md#m5-实测记录) cover 13 order profiles, 100 save and reopen cycles, four hours of editing and two hours of normal playback. With all 500 images assigned to buttons, a large order hit both the preview and save limits after the rule change. Undoing source verification and the rule change allowed a new save. The controlled Windows runs cover CI machines. Company account restrictions, device policy, physical disconnection and sound through actual speakers still need on-site checks.

### M4 workspace

Build with `npm run build:studio`. The [desktop trial](#desktop-trial) opens the order library. In Windows PowerShell, start a separate workspace with `.\CV-Scenario-Studio.exe --workspace "D:\订单试验\样例"`. Use **工作空间与诊断** to switch to another folder or inspect the loaded resources. When moving between computers, close Studio and copy the entire workspace to a separate writable location.

Use **导入工程** with one of the [M3 engineering samples](#m3-engineering-samples). Check the previewed identity, then select **打开工程**. Edit **工程备注**, apply it and choose **保存工程**. The first save writes a format 4 copy. Reopen it from **订单库**. Subsequent saves of that working copy preserve the prior bytes. **恢复工程** shows automatic, interrupted and backup copies. Recovery always creates a separate file. See [the file contract](docs/architecture/m4-workspace.md) for limits.

Use **新建订单** to choose one of four synthetic vehicles, enter an order number and set the language. Change power, switches, open doors or obstruction inputs under **订单与初态**. Each door has a **防夹输入** row. Use **添加** for an unconfigured sensor or **核对** for an absent or unconfirmed one. A new door inherits no sensor from an unmapped door. **试演初态** runs an independent M3 simulation. If a trial is blocked, follow the prompt to review the device, missing link or source. Review unapplied text before saving. **来源核实** lists the reference values, installation status and review basis. Undo restores a whole batch.

For a [two-workspace trial](docs/architecture/m4-workspace.md#交换与复用), change only the initial enable input on ORBIT-417. Save and use **写出交换副本**, transfer the file to the other workspace’s `exchange/` directory and choose **重建索引**. Compare file identities, then open it. **参考新建** creates a separate project. **继续修订** keeps the project identity and advances its revision. When several versions match, use **对照副本** to choose a file to compare. Check the displayed digest when filenames or snapshot IDs match.

**参考新建** updates device references inside event filters for inherited flows and independent checks. If a trial reports a missing reference in an older copy, keep that file and compare the named check with the original order. A missing device ID blocks scoring, including checks that expect zero events.

Use **车辆与门** to [inspect the body and door attachments](docs/architecture/m4-workspace.md#车辆与换型). Try the side and top views, focus a door and move the travel slider. A layout change lists all affected objects before applying it. Unresolved attachments can be saved and located again after reopening. If an attached leaf survives a missing door link, only its parent door is offered. For an unreadable file, open **查看诊断详情** to see the underlying error.

Choose **设备与场景** to [inspect installed hardware, choose a scene representative and edit its appearance](docs/architecture/m4-workspace.md#设备与场景). On an articulated four-door bus, reuse the rear stroller button at door 3. Check that the installed count becomes two and S12 still has one representative. Locate the same button from the door area and inspect its mounting position. The workbench shows device names. Search by name or ID, and select **显示工程标识与路径** in **来源核实** to inspect the exact references.

Compare a version under **单设备模板** and review its values and dependencies before applying it. In **试演与反查**, start the [isolated player](docs/architecture/m4-workspace.md#单设备模板与试演). Wait for **试演中** before checking the lights. Trigger S01 and S02, then open door 1 and inspect the remaining request for the shared indicator. On macOS, **重新试演** should also return to the applied initial state with a fresh response from the player. Switching views closes the player. Changes to a draft invalidate the earlier trial.

For the complete internal walkthrough, run `npm run handoff:m4` after the build. Open `START.html` in the new folder printed by the command. Its independent exercise uses the desktop editor and two workspaces. The browser walkthrough uses local files. Try `DEMO-04.cvproj` for mixed door types, then locate the missing mount in `TEST-003.cvproj`. Compare `FORK-A.cvproj` and `FORK-B.cvproj` before saving either one. The [journey test](tests/browser/m4-journey.spec.ts) uses the same authoring controls. The pack includes 11 synthetic projects, three screenshots, `checks/verification.json` and `SHA256SUMS`.

For a browser-only trial copy `apps/studio/dist/index.html` to `Studio-M4.html` and open the copy in Chrome or Edge. Saving starts a download. Reopen the downloaded file to check it. Desktop workspaces, backups and automatic recovery require the desktop application. See the [M4 handoff](docs/planning/todo.md#2026-12-30--m4-18-集成验证与交接) and [measured profiles and sustained trials](docs/qa/m4-measurement.md#m4-实测记录). The product owner delegated the desktop exercise to Computer Use. Personal testing and formal acceptance remain pending.

### M3 offline player

Run `npm run build:customer` and open one HTML file in `apps/player/dist/customer/` in Chrome or Edge. Each order works alone, including its English and Chinese labels, graphics, buzzer and licenses. The template contains an empty data slot for the build tool. The M2 rehearsal below still uses its own editor and export path.

| File | Fixed order | What to try |
| --- | --- | --- |
| `orbit.html` | ORBIT-417, articulated, four doors | Independent airport shuttle with different IDs, mounting points, timings and four demonstrations |
| `index.html` | NOVA-1842, articulated, four doors | Mixed swing and sliding doors, shared STOP light and obstruction recovery |
| `solo-2.html` | LARK-1202, rigid, two doors | Chinese start, free operation only |
| `solo-3.html` | DEMO-ARCH-001, rigid, three doors | Play **Enable passenger door buttons** and compare the 3 s actual delay with the 5 s expectation. Retry, then keep the difference and continue. Open **Activity log** and select a previous attempt to compare its timeline with the current one |
| `artic-3.html` | CIRRUS-1803, articulated, three doors | Compare the rear section, door-mounted buttons and fixed controls |

Choose a scenario or a pin to locate a button. Press the close-up to make the request. In **Door requests**, compare the outside buttons at Doors 2 and 3 before enabling them. Follow the response beside the button and in **Activity log**. Try the same actions in Side and Top. Both views remain available without WebGL. To try a preset, preview its steps, then select **Start guided demo** or **Play demo**. Starting resets the vehicle and log. Use **中文 / EN** at any time. **Esc** restores the normal layout.

选场景或点标记只定位，按实体特写才发请求。可比较两扇门在未使能时的不同响应，再切换侧视和俯视。引导中自己执行操作，自动演示可暂停、接管、重试或保留差异。切换语言保留车辆状态和当时的记录。样例仅供内部试验，没有生成正式交付修订。

The [customer schema](packages/core/src/customer.ts) and [reference checks](packages/core/src/validate.ts) validate the [independent input](tools/independent-order.ts) before [assembly](packages/project/src/customer.ts). The player reads one fixed order, with no project reader or editor. Run `npm run test:studio:browser -- m3-` after the build. The [bilingual checks](tests/browser/m3-matrix.spec.ts) compare the exact standalone files with hand-authored expectations and the same inputs in the simulation.

For [local measurements and results](docs/qa/m3-measurement.md) use `npm run measure:m3 -- --browser orbit` or omit `orbit` for NOVA. The `--scale` option runs 13 profiles in fresh processes, each with its own output directory. Use `--scale medium-all` for a single profile. The `--stability` option runs NOVA for two hours after warm-up. The short `--smoke` run is incomplete by design. The tool saves exact inputs, environment, sample counts and failures under `deliverables/internal/measurements/`. Keep these local. Controlled Windows checks, a company standard account, speaker output and owner acceptance have separate evidence.

### M3 engineering samples

After `npm run build:customer`, run `npm run handoff:m3`. In the new directory under `deliverables/internal/handoffs/`, open `START.html` for the offline trial. Each file in `player/` works independently. Keep the engineering files internal. These synthetic examples carry no customer delivery revision.

The [engineering contract and field map](docs/architecture/m3-exchange.md) explain how to trace a door, its switch, rule and expectation from the project to the player. Read `checks/M4-00.json` and `checks/ORBIT-417.objects.md`. The complete project reproduces the independent HTML byte for byte. The pending-reference and unsupported-capability samples preserve the original problem and block projection. This covers the [M4-00 entry check](docs/planning/todo.md#m4-00-工程数据契约与兼容样例). Use the [M4 workspace](#m4-workspace) for editable copies.

### M3 simulation

Run `npm run replay:m3`. In the new directory printed under `deliverables/internal/replays/`, read `causes.txt` for the ordered causes and `traces.json` for the exact inputs, expectations, active and prior attempts. Follow the event numbers backwards from a response to its initiating command. R1 and R2 deliberately retain their differences on retry. The background door closure in R3 is independent of the repeat press. [The runtime tests](tests/studio/flow.test.ts) also cover waiting, guided deviations, interruption and batch validation. Logical sound events are checked independently of the audio device.

### M2 rehearsal

Open the original built Studio `index.html` in Chrome or start the Windows desktop trial with `--m2` after the workspace argument. The editor opens the synthetic `DEMO-ARCH-001` project. Choose **2 号门**, change **车外关门延时** from 5 to 3 seconds, then select **保存工程**. Close and reopen the project. **开始仿真** should show full opening at 1.4 s, closing at 4.4 s, an actual wait of 3 s and an independent expectation of 5 s. The interior delay stays at 7 s. **重试本步** keeps earlier evidence in **事件明细**. **布局试验** opens a separate read-only set of layout and mounting examples.

Browser Save downloads a copy. Reopen from a fresh page with **打开副本**. The current open project stays in memory until you leave the page. The desktop app writes a verified temporary file and keeps the previous version in the same workspace. Use a fresh workspace for a repeatable run. See the [experimental files and checksums](tests/fixtures/m2/README.md).

Choose **预览与导出**. In the isolated player select **播放演示** to see the difference. The export stays disabled until the player reports ready and you enter a reason and tick **确认保留差异**. Use a synthetic reason such as `M2-REHEARSAL-ONLY`. Choose **导出独立 HTML**. In the browser, choose **核对下载文件** and select the downloaded HTML to compare every byte. On Windows, the application reads back the file automatically. A frozen copy of the input, exact preview and internal evidence stays separate in the workspace or the browser's local IndexedDB. If the record store is incompatible, blocked or times out, the browser stops the export. Keep existing data intact and use a fresh browser profile or desktop workspace. Only the most recent file selection can receive a successful readback. Browser storage can be cleared and should only be used for synthetic trials.

Copy just the exported HTML to an empty directory. Open it offline, press **播放演示**, and check **实际 3 秒** and **预期 5 秒**. Switch to English or change views during playback. In free mode a door operates manually. A marker locates a button whose separate control triggers its request. The prebuilt player under `apps/player/dist/` has the unedited 5-second order for comparison. Only the single HTML contains the projected order for playback. Keep all engineering records and rehearsal artifacts internal.

The [measurement guide](docs/qa/m2-measurement.md) defines the inputs, timings, opt-in hour-long sample and limitations. Read [M2 evidence](docs/planning/todo.md#执行记录) for scope and results. The rehearsal writes to a fresh directory under `deliverables/internal/rehearsals/`. Open `Studio.html`, `Reference-5s.html` or `standalone/Door-2.html`. The separate `engineering/` and `evidence/` directories contain synthetic project copies, the internal record, screenshots and digests.

### Desktop trial

For local development use macOS with Command Line Tools or Windows x64 with MSVC build tools, and Rust 1.101.0. The [locked Tauri 2 application](apps/studio/src-tauri) embeds the result of `npm run build:studio`. Run that first, then `npm run test:desktop` to check the workspace and compiled permissions. `npm run build:desktop` builds the UI and a release executable. The internal Windows Lite trial uses an existing WebView2 runtime.

On a controlled Windows build host, run `npm run package:windows` after the release build, then `npm run test:windows` to launch a fresh read-only extraction and exercise a Chinese workspace. The test uses Windows UI Automation against its own packaged process and checks loading from a separate local copy of the runner’s WebView2 installation. Packages stay under ignored `deliverables/internal/`. The required Windows job also builds the previous compatible editor in its own directory and runs `npm run test:windows -- --rollback` against a copy of the updated project. It checks five fresh launches. The CI workflow does not publish these files. See the [internal rehearsal instructions](tools/windows-readme.txt).

Both packaged builds exercise an ORBIT rule edit, the timing matrix, door control, player and an independently decoded save. The M6 desktop checks also open the flow editor, inspect the missing evidence on a zero-flow order and open a new independent case. MSVC also opens three synthetic sizes. The small and medium samples time a real button press through the D3 receipt. The original large sample must keep the saved initial switch setting and report the preview size limit. See the [measurement boundaries](docs/qa/m5-measurement.md).

The standard MSVC archive is `CV-Scenario-Studio-M6-Windows-Lite.zip`. On a Mac or Windows host with Rust 1.101.0, the `x86_64-pc-windows-gnullvm` target and [LLVM-MinGW 20261215 UCRT](https://github.com/mstorsjo/llvm-mingw/releases/tag/20261215) on PATH, run `npm run build:windows:llvm`, then `npm run package:windows -- --gnullvm`. This creates `CV-Scenario-Studio-M6-Windows-Lite-LLVM.zip` with its required loader. It still needs an installed WebView2 runtime. On Windows, `npm run test:windows -- --gnullvm` selects that ZIP. CI compares inputs and tests both variants separately, including rollback. Packaging also [reads the embedded assets back from the executable](tools/embedded.mjs) and rejects stale editor, player template or preview policy bytes. Keep each native executable's hash and runtime evidence separate.

## Visual verification

Run `npm test` for M1 behavior or `npm run verify` for the full M1 suite with Chrome and WebGL 2. The [verification guide](docs/contributing.md#verification) maps each artifact to its checks, including the separate A1 checks.

For the archived 3D prototype at `dd33461`, use the [historical reproduction steps](docs/contributing.md#historical-assets-and-cleanup).

The original M1 verification used Node 24.14.0 and npm 11.21.1. [Recorded macOS Chrome evidence](docs/archive/m1/qa/delivery-verification.md) applies to the tested archive. **Windows Edge and Chrome rehearsal, physical audio checks and product owner acceptance remain pending.** Save observations in a copy of the [rehearsal form](deliverables/m1/REHEARSAL.md) with the tested hash.

## Contributing

[Documentation / 文档导航](docs/README.md) · [Agent instructions](AGENTS.md) · [Studio task and contract map](docs/contributing.md#studio-design-and-contracts) · [M1 code map](docs/contributing.md#m1-code-and-contracts) · [Documentation checks](docs/contributing.md#documentation-changes) · [Deferred work](docs/planning/backlog.md)

## License

[MIT](LICENSE) © 2026 BenSun08. The offline HTML embeds third-party notices. See [dependencies and licensing](docs/contributing.md#setup-and-dependencies) and [vehicle asset provenance](src/assets/vehicle/README.md).
