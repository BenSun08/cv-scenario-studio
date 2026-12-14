# CV Scenario Studio · M1 Customer Demo

## Windows 离线演练表 / Offline rehearsal

请另存本表副本，每个 ZIP 校验值和实机环境各用一份。保留原始 ZIP 和校验文件。所有空格及未勾选项均为 **PENDING**。逐项写入 PASS、FAIL 或 PENDING，失败时在末尾记录问题编号。

Save a separate copy for each archive digest and target environment. Keep the original ZIP and checksum. Blank and unchecked fields are **PENDING**. Record PASS, FAIL or PENDING for each check. Link failures to the issue log below.

| 环境 / Environment | 实测 / Actual |
|---|---|
| 日期、时区、演示人 / Date, time zone, presenter | |
| Windows 版本、设备 / OS build, device | |
| ZIP / Archive | CV-Scenario-Studio-M1.zip |
| 实测 SHA-256 / Actual digest | |
| 与外部校验文件一致 / Matches sidecar | PENDING |
| 显示器、分辨率、缩放 / Display, resolution, scaling | |
| 断网、普通用户、解压路径 / Offline, standard user, extracted path | |
| Edge 完整版本 / Exact Edge version | |
| Chrome 完整版本 / Exact Chrome version | |

按 README.txt 校验，若校验失败请停止。全部解压后断网，以普通用户分别用 Edge 和 Chrome 打开本地 HTML。两次均使用同一个包。

Follow README.txt and stop on a digest mismatch. Extract all, disconnect and open the local HTML as a standard user in each browser using the same package.

## 订单与方向 / Orders and directions

使用单节三门。每次选订单或演示复位，确认 READY、三门关闭、无输出。选类型后确认 SELECTED、无触发。按表中每个方向各一次，第二个方向前做功能复位。确认 ACTIVE、类型与方向、信号、仪表和事件。每个浏览器共 18 次。

Use solo-3. Select the order or use Demo Reset before each row. Check READY, three closed doors and no outputs. Selecting a type gives SELECTED with no trigger. Run each listed direction, using Functional Reset before the second direction. Check ACTIVE, type, direction, signals, dashboard and events for all 18 activations per browser.

- 下车 D = alighting， 上车 U = boarding。普通乘客 Normal、优先区 Priority Area 只显示一个居中的下车键。轮椅 Wheelchair、婴儿车 Stroller 显示两个方向。
- Normal and Priority Area have one centered alighting button. Wheelchair and Stroller have both directions.
- 2 门关闭时，A 显示 STOP 和 1.5 秒蜂鸣，B 增加类型指示，C 再增加司机提醒。开 2 门只清除蜂鸣和提醒。普通乘客同样适用。
- With Door 2 closed, A shows STOP and a 1.5 s buzzer. B adds the type indication. C also shows the driver alert. Opening Door 2 clears only the buzzer and alert. Normal follows the same rules.

| 订单 Order | 乘客 Type | 方向 Directions | Edge | Chrome |
|---|---|---|---|---|
| A | Normal | alighting | D ___ | D ___ |
| A | Wheelchair | boarding / alighting | U ___ D ___ | U ___ D ___ |
| A | Stroller | boarding / alighting | U ___ D ___ | U ___ D ___ |
| A | Priority Area | alighting | D ___ | D ___ |
| B | Normal | alighting | D ___ | D ___ |
| B | Wheelchair | boarding / alighting | U ___ D ___ | U ___ D ___ |
| B | Stroller | boarding / alighting | U ___ D ___ | U ___ D ___ |
| B | Priority Area | alighting | D ___ | D ___ |
| C | Normal | alighting | D ___ | D ___ |
| C | Wheelchair | boarding / alighting | U ___ D ___ | U ___ D ___ |
| C | Stroller | boarding / alighting | U ___ D ___ | U ___ D ___ |
| C | Priority Area | alighting | D ___ | D ___ |

## 四种车型 / Four layouts

每种车型选 Order C → 演示复位 → 轮椅 → 2 门关闭时下车 → 提醒亮 → 开 2 门，提醒消失且蜂鸣 OFF → 关 2 门，提醒恢复且重新蜂鸣 1.5 秒 → 功能复位保留选中与门状态 → 演示复位。中途独立开关其他已安装门，说明为何不改变四路输出。切换车型时保持订单、清除请求并仅保留新车已安装的关闭门。

For each layout choose Order C → Demo Reset → Wheelchair → alight with Door 2 closed → alert on → open Door 2, alert NONE and buzzer OFF → close Door 2, alert restored and fresh 1.5 s buzzer → Functional Reset with selection and doors retained → Demo Reset. Toggle other installed doors independently and explain why they do not change the outputs. A layout change keeps the order, clears the request and leaves only the new closed doors.

| 车型 Layout | 门位 Doors | Edge | Chrome |
|---|---|---|---|
| solo-2 | 单节 1–2 / single | | |
| solo-3 | 单节 1–3 / single | | |
| artic-3 | 两节 1–2 + 3 / articulated | | |
| artic-4 | 两节 1–2 + 3–4 / articulated | | |

## 实机检查 / On-device checks

| 实测项目 / Check | Edge | Chrome |
|---|---|---|
| 核实 file 协议、断网可用、无安装 / Local file opens offline without installation | | |
| 3D 全车与门特写、旋转、缩放、恢复 / 3D full view, close-ups, orbit, zoom and reset | | |
| Side、Top 门号及门叶一致，点击图像不开门 / Matching door labels and leaves, inert image | | |
| 若 3D 不可用，记录自动回退和状态保留 / If unavailable, record fallback and continuity | | |
| 全屏布局、控件文字与门缝 / Full-screen fit, text, controls and door seams | | |
| Tab、Enter、空格、焦点 / Keyboard navigation and focus | | |
| 扬声器是否有声、静音与恢复、受阻提示 / Speaker sound, mute, resume and any blocked state | | |
| 蜂鸣结束后其余输出保留 / Timeout leaves other outputs intact | | |
| 改选类型、同型重选、两种复位、重复演示 / Switch, reselect, both resets and repeat | | |
| 信号和日志展开、方向与时间一致 / Expand signals and log, check direction and timing | | |
| 刷新恢复默认值 / Reload restores defaults | | |

## 向演示人提问 / Presenter questions

请记录回答或困难。Record answers or difficulties.

1. 能否区分 A、B、C，说明如何选车型及切换影响？ Can you distinguish the orders and explain layout selection and its effects? ___
2. 如何区分选择乘客与激活请求？ What changes between selection and activation? ___
3. 四种车型中 2 门为何影响输出，其他门为何不影响？ Why does only Door 2 affect these outputs on each layout? ___
4. 能否通过视图、仪表、信号与事件追踪结果？ Can you trace a result across views, dashboard, signals and events? ___
5. 如何复位并重演，确认无残留？ Can you reset and repeat without residual state? ___
6. 只用转交的包能否完成离线演示？ Can you run offline with the transferred package alone? ___

## 证据与决策 / Evidence and decision

| 独立状态 / Separate state | 结果 / Result | 证据与日期 / Evidence and date |
|---|---|---|
| 逻辑验证 / Logic verified | PENDING | |
| 浏览器交互与画面 / Browser interaction and visuals accepted | PENDING | |
| Windows 离线演练 / Target offline rehearsal accepted | PENDING | |
| 产品负责人决定 / Product owner decision | PENDING | |

| 编号 ID | 浏览器与步骤 / Browser and steps | 预期与实际 / Expected and observed | 是否阻塞 / Blocking | 可执行反馈 / Actionable feedback |
|---|---|---|---|---|
| | | | | |

仅由产品负责人择一填写。Product owner only, choose one.

- [ ] M1 接受，可以开始 M2 调研 / `M1 accepted; M2 discovery may begin`
- [ ] M1 需要限定范围的演示修正 / `M1 requires bounded Customer Demo corrections`
- [ ] M1 不支持继续投资 M2 / `M1 does not justify M2 investment`

负责人、日期、理由与后续授权 / Owner, date, rationale and further authorization ___
