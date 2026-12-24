# Customer Demo · 方案 A1 双语交互原型

双击 [Customer-Demo-A1.html](../../deliverables/Customer-Demo-Prototype-A1/Customer-Demo-A1.html) 可离线体验，建议用桌面版 Chrome 或 Edge 最大化窗口。文件默认显示英文。右上角「中文 / EN」随时切换，复位保留语言，重新打开恢复订单默认语言。局部放大后按 Esc 还原。可用[原方案 A](../../deliverables/Customer-Demo-Prototype-A/Customer-Demo-A.html)对照布局。

## Try it in English

Open the A1 HTML file offline. Choose **Stop requests → Standard · Front section**. Select the pin on the bus to locate the button, then press the large **STOP** button. Press it again and read the response. Click a 3D door to open it manually. **Activity log** shows what happened and when.

For a walkthrough, preview **Standard stop request** under **Preset demonstrations**, then select **Play demo**. Starting a preset resets the vehicle and log. Pause to inspect the indicators, or select **Take manual control** to continue from the current state. Change languages at any time.

## 建议体验

1. **一个逻辑只看一个按钮**　选「下车请求 → 前厢普通下车」。点车上的定位标记只会突出特写。按 STOP 后检查红色背光、下车请求灯、独立蜂鸣器与司机区 STOP。重复按键后查看说明，再打开任意车门。门开时重按，灯亮 1.3 秒。切换车内视图、侧视、俯视对照位置。
2. **两个场景共用一个输入**　复位后按「上车请求 → 残疾人上车」组合键，再切到「婴儿车上车」重复按键。两项共用一次请求和同一背光，2 号门打开时清除。
3. **为何同样按键开门结果不同**　复位后在「自助开门」分别按 2、3 号门车外按钮，8 秒内打开使能。3 号门自动打开，2 号门需要再按。手动控门使用 3D 门体或左侧开关。侧视和俯视用开关控门。
4. **自动关门与防夹**　运行「婴儿车保持与防夹」或「关门中防夹」。确认多个保持原因分别解除、最后一个解除后重新倒计时，以及关门中遇阻重开。试试暂停、切换语言、继续和手动接管。
5. **预设与实际对照**　点推荐流程只切换预览。可滚动或放大查看初始条件、全部步骤和时间。第九条「差异与超时体验」故意设置一项差异和一次超时。选择保留差异继续，超时后跳过，查看本轮结果与详情。

## 评审边界

按[新版 PRD](../../docs/product/customer-demo/PRD.md)制作。合成订单 DEMO-2612 是 18 米四门铰接车，13 个场景共用 12 个代表性输入，提供 9 条独立预设。2、3 号门配置防夹，自助开门全开后满足条件时延时 5 秒自动关闭。手动开门需手动关闭。婴儿车模式只关联 2 号门。其他订单的保持、联动和触发逻辑由工程师另行确认。

原型以样例数据验证界面与交互。没有订单编辑器、通用规则引擎、跨会话保存或实车连接。正式版本、目标平台和真实订单仍需独立验证。

### 已知限制与正式设计

第九条流程首次出现差异和超时是预设的体验。另有两项已复现的判定错误。重试可能沿用上次请求，把差异改判为通过。另一扇门按原计划关闭也可能被误算为重复按键的新响应。详见[架构评审 R1、R3 与对照组](../../docs/qa/2026-12-24-studio-review.md#已复现的高优先级问题)。正式播放器按[步骤快照](../../docs/architecture/studio/runtime.md#ar-02-完整快照与重试)与[事件因果](../../docs/architecture/studio/runtime.md#ar-01-操作与因果)验收。

## 原型维护

目录名沿用 `customer-demo-a`。这里的源文件生成 A1，原版 A 的 HTML 保留作对照。A1 复用 M1 的几何、图标和音频，场景与车辆响应由本目录的样例驱动。

| 要核对的内容 | 从这里开始 | 对应规格 |
| --- | --- | --- |
| 三栏、特写、标记、门体点击 | [main.jsx](main.jsx) 分派操作，[vehicle.js](vehicle.js) 处理车模与平面图，[art.jsx](art.jsx) 绘制按键，[style.css](style.css) 控制布局 | [UI-02 操作边界](../../docs/product/customer-demo/interface.md#ui-02-车门位置标记和按键q3q4q53) |
| 代表按钮、共用请求、背光 | [order.js](order.js) 的 `scenes`、`light` | [UI-03 代表位置](../../docs/product/customer-demo/interface.md#ui-03-代表性按钮与安装位置q54q58) · [REQUEST-02 请求分组](../../docs/product/customer-demo/requests.md#request-02-一个按键代表什么q17q18q20q22) |
| 控门、保持、实时说明 | [order.js](order.js) 的 `act`、`advance`、`response` | [DOOR 车门规则](../../docs/product/customer-demo/doors.md) |
| 步骤、预期、暂停、差异 | [flows.js](flows.js) 的 `flows`、`command`、`tick` | [FLOW 演示与验证](../../docs/product/customer-demo/demonstrations.md) |
| 双语文案与记录 | [messages.js](messages.js) 的 `catalog`、`format` 和 [main.jsx](main.jsx) 的 `chooseLanguage`。初始语言见 [order.js](order.js) 的 `order.language` | [控件用语](../../docs/product/customer-demo/interface.md#主要控件用语) · [FLOW-06 历史翻译](../../docs/product/customer-demo/demonstrations.md#flow-06-双语演示与记录) |

## 本地复现

直接体验已有 HTML 无需构建。只读核对模拟逻辑时运行第一条即可。修改源码时，先按[仓库环境说明](../../README.md#run-the-project)安装依赖，再从根目录按下表顺序执行。构建会覆盖 A1 HTML，布局检查会覆盖截图。两项 Chrome 检查读取磁盘上的 A1 HTML，跳过构建会检查旧版文件。

| 命令 | 用途 |
| --- | --- |
| `node prototype/customer-demo-a/check-a1.mjs` | [模拟检查](check-a1.mjs)核对代表按钮、共用请求、门状态和预设结果。断电、提前手动关门、延长计时或鸣响次数不符时，应能识别差异。 |
| `node prototype/customer-demo-a/build.mjs` | [构建脚本](build.mjs)检查双语文案和占位符，覆盖 [A1 单文件](../../deliverables/Customer-Demo-Prototype-A1/Customer-Demo-A1.html)。 |
| `node prototype/customer-demo-a/check-languages.mjs` | [离线检查](check-languages.mjs)用本机 Chrome 分别执行中英文的 13 个场景和 9 条预设，核对反馈、事件时间和结果。预设对照使用浏览器模拟时钟，暂停、切换语言和接管另用实时时钟检查。 |
| `node prototype/customer-demo-a/check-languages.mjs --layout` | 单独检查多尺寸布局与窄屏操作。覆盖 `test-results/customer-demo-a1/` 下的同名截图，需查看标记、反馈条和文字有无遮挡。 |

截图目录由 Git 忽略。更新[界面分册](../../docs/product/customer-demo/interface.md)配图时，从同一版 A1 的截图中选取 `en-stop.png`、`zh-holds.png`，核对后分别保存为 [a1-stop-en.png](../../docs/product/customer-demo/assets/a1-stop-en.png) 和 [a1-holds-zh.png](../../docs/product/customer-demo/assets/a1-holds-zh.png)。
