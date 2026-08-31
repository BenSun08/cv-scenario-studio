# CV Scenario Studio — 产品与精简 MVP 架构设计规范

**文档状态：** 已批准，可进入 M1 计划编制  
**决策日期：** 2026-08-31  
**主要读者：** 产品负责人、应用工程师、产品设计与实施团队  
**规范范围：** Prototype 与 M1  
**语言说明：** 本中文版与对应英文 Markdown 规范表达相同的已批准产品与架构决策。

---

## 1. 执行摘要

CV Scenario Studio 是一个基于浏览器、仅用于可视化展示的应用，面向商用车客户，在车辆交付前演示客户订单特定的乘客请求行为。

当前里程碑只需要回答一个产品问题：

> 应用工程师能否使用 CV Scenario Studio，清晰演示并确认某一客户订单中配置的乘客请求行为？

必须验证的客户核心体验是：

> 选择订单 → 选择乘客请求 → 按下触发按钮 → 观察车辆状态变化 → 改变车门状态等相关条件 → 观察行为变化 → 复位并重复演示。

M1 使用具有代表性的 **Normal（正常乘客）**、**Wheelchair（轮椅）**、**Stroller（婴儿车）** 和 **Priority Area（优先区）** 请求验证这一流程。应用通过同步的 Side（侧视）、Top（俯视）和 Driver Dashboard（驾驶员仪表台）三视图，展示 STOP 灯、蜂鸣器、仪表提示、驾驶员提醒、逻辑 Signal / I/O 状态与 Event Log。

本规范明确采用精简架构：

- M1 只包含 **Customer Demo**；Internal Authoring Studio 延后到 M2。
- 每个订单直接包含可供运行时使用的场景绑定。M1 不实现编译器、解析器、版本化运行时 IR 或规则图。
- 由一个纯确定性 reducer 负责运行时行为；仅为定时蜂鸣器保留一个很小、可取消的定时器边界。
- 配置与资产在构建时打包进应用。M1 不使用产品数据库，也不提供用户可编辑的持久化能力。
- 交付物是自包含的离线浏览器包。M1 不要求安装、服务器或 Go 本地主机。
- 测试只覆盖当前验证风险：代表性场景轨迹、车门响应、复位、共享状态一致性，以及一条完整的离线客户演示流程。

未来扩展能力只以约束和重新评估触发条件记录，不为 M1 增加实现复杂度。

---

## 2. 产品定位

### 2.1 产品定义

CV Scenario Studio 是用于沟通与确认商用车客户订单低压电器功能行为的工具。

它将订单配置转化为可见、可重复的模拟。它不控制真实车辆，不连接车载网络，不验证法规认证，不替代工程验证，也不提供监管或认证证据。

### 2.2 产品价值

技术文档通常使用信号、条件和输出来描述乘客请求逻辑。这种表达对工程工作精确，但客户不容易理解。CV Scenario Studio 将同一套配置行为转化为车辆导向的可视化展示，并辅以工程证据面板。

产品应帮助应用工程师：

- 不只依赖源代码或信号表，也能解释订单特定功能；
- 比较 Door 2 关闭和打开等条件下的行为；
- 同时展示客户可见效果与逻辑工程状态；
- 快速复位并以一致方式重复演示；
- 在交付前发现理解偏差。

### 2.3 非目标

在 Prototype 与 M1 阶段，本产品不是：

- 真实车辆控制器、HIL 工具或诊断测试仪；
- 完整的电气工程配置平台；
- Function Library、Function Configuration、Pin Definition、线束或验证系统的替代品；
- 企业级多用户系统；
- 监管级审计或发布治理系统；
- 通用规则引擎；
- 针对数百个并发项目或恶意环境优化的产品。

---

## 3. 验证假设与成功标准

### 3.1 验证假设

如果应用工程师可以选择具有代表性的客户订单，触发每一种乘客请求，改变相关车门条件，并解释同步的视觉与逻辑输出，那么 CV Scenario Studio 就具有足够产品价值，值得继续投入配置制作与系统集成能力。

### 3.2 M1 验证问题

M1 必须回答：

1. 应用工程师能否准备并完成演示，而不需要开发人员在会议期间协助？
2. 客户能否理解当前选择了哪个请求、何时激活，以及车辆上发生了什么变化？
3. 演示者能否解释 Door Closed 与 Door Open 行为的差异？
4. 三个车辆视图、Signal / I/O 面板和 Event Log 是否始终一致？
5. 演示者能否在没有残留状态的情况下复位并重复演示？
6. 三种代表性订单差异是否足以说明“客户订单特定行为”这一产品价值？

### 3.3 M1 成功指标

满足以下条件时，M1 视为成功：

- 应用工程师可完整演示 12 个代表性订单/请求绑定；
- 客户能区分四种请求类型及其相关输出；
- 当绑定要求车门响应时，改变配置的车门状态会立即重新计算可见和逻辑结果，无需再次按下 Trigger；
- Functional Reset 与 Demo Reset 的行为符合定义；
- 离线包可在约定的公司电脑浏览器中运行，无需安装或网络；
- 三视图、Signal / I/O、Event Log 与音频状态之间不存在矛盾；
- 结构化演练能够形成关于实用性、清晰度和代表性行为缺口的可执行反馈。

商业采用、配置效率、集成可行性和生产部署属于后续验证问题。

---

## 4. 用户与使用环境

### 4.1 主要用户：应用工程师

应用工程师准备正确的订单包、完成客户演示、解释输出变化原因，并在不同案例之间复位模拟。

应用工程师需要：

- 可靠的订单选择器；
- 明显的请求与车门控制；
- 一眼可理解的展示视图；
- 用于回答技术问题的 Signal / I/O 与 Event Log；
- 可预测的复位行为；
- 可复制到公司电脑的离线包。

### 4.2 次要用户：客户相关方

客户相关方观察并确认行为，不要求理解底层数据模型。

他们需要：

- 清晰的因果关系；
- 可识别的车辆环境；
- Normal、Wheelchair、Stroller 与 Priority Area 请求之间的明显差异；
- 明确的仪表与驾驶员提醒反馈；
- 确信演示代表当前选中的订单。

### 4.3 支持用户：产品或开发团队

M1 中，开发人员维护打包配置。这是一个有意采用的临时运行模式，并不是隐藏的 Authoring Studio。

### 4.4 使用环境

M1 主要用于客户会议或内部演练，运行在带现代浏览器的公司电脑上。完成文件传输后不得依赖网络。布局应在笔记本电脑上可用，并适合外接显示屏展示。可通过响应式布局支持移动端查看，但移动端不是 M1 的主要配置或客户演示目标。

---

## 5. 范围

### 5.1 Prototype 范围

Prototype 使用以下内容证明交互概念：

- 一个代表性订单；
- 一个 Wheelchair 请求；
- 请求选择与触发激活分离；
- Door 2 Closed/Open 控制；
- STOP 灯、蜂鸣器、仪表提示与驾驶员提醒变化；
- Side、Top 与 Driver Dashboard 三视图；
- Signal / I/O 与 Event Log；
- Functional Reset 与 Demo Reset；
- 无后端的浏览器运行方式。

Prototype 是设计与交互验证，不证明配置模型已经完整。

### 5.2 M1 范围

M1 包含：

- 三个代表性订单：Order A、Order B、Order C；
- 每个订单四种乘客请求：Normal、Wheelchair、Stroller、Priority Area；
- 12 条可直接供运行时使用的 `OrderScenarioBinding` 记录；
- 一套受控的商用车布局；
- Passenger Request Palette；
- 已配置关联车门的 Door State 控制；
- Press Trigger；
- Functional Reset 与 Demo Reset；
- READY、SELECTED、ACTIVE 三个生命周期状态；
- 同步的 Side、Top、Driver Dashboard 三视图；
- STOP 灯、蜂鸣器、仪表提示、驾驶员提醒；
- 逻辑 Signal / I/O 状态；
- Event Log；
- 确定性运行时 reducer；
- 通过可取消定时器实现的可选定时蜂鸣行为；
- 打包的订单配置和资产；
- 自包含离线浏览器包与简要 README；
- 聚焦的自动化测试和应用工程师演练。

### 5.3 M1 排除项

M1 不包含：

- Internal Authoring Studio；
- 在应用内编辑或保存订单配置；
- Excel 或 CSV 导入导出；
- 连接现有在线配置系统；
- Function Library、Function Configuration 或 Pin Definition 集成；
- 多套车辆布局；
- Visual Rule Graph；
- 通用延时、序列、脉冲列或任意表达式；
- 编译器、解析器、生成的运行计划或运行时 IR 版本管理；
- 用户账号、角色、协作或云同步；
- 生产级发布治理与审计回执；
- 真实车辆或总线网络连接。

---

## 6. Customer Demo 体验

### 6.1 主要用户流程

1. 在支持的浏览器中打开离线包。
2. 选择 Order A、B 或 C。
3. 确认模拟器处于 READY 状态。
4. 从 Passenger Request Palette 选择 Normal、Wheelchair、Stroller 或 Priority Area。
5. 确认请求已高亮，并且模拟器处于 SELECTED 状态。
6. 根据需要将相关 Door State 设置为 Closed 或 Open。
7. 按下 Trigger。
8. 在三视图中观察 ACTIVE 请求。
9. 观察 STOP 灯、蜂鸣器、仪表提示、驾驶员提醒、Signal / I/O 与 Event Log。
10. 改变 Door State，观察配置的响应变化。
11. 使用 Functional Reset 清除活动功能，但保留演示上下文。
12. 重复演示，或使用 Demo Reset 将整个模拟器恢复到初始状态。

### 6.2 选择不等于激活

选择请求只决定下一次 Trigger 要激活什么。选择操作不能打开功能输出、播放蜂鸣器或写入激活事件。

这一差异对客户解释非常重要：

- READY：没有选择请求，也没有活动请求；
- SELECTED：已选择请求，但尚未触发；
- ACTIVE：选中的请求已触发，当前输出已经应用。

### 6.3 Passenger Request Palette

M1 Palette 仅包含四类请求：

- Normal
- Wheelchair
- Stroller
- Priority Area

每一项展示可识别图标、短标签和当前视觉状态。Palette 是选择区域，不是配置区域。

### 6.4 Door State

Door State 是一等运行时输入，因为相关车门关闭或打开时，客户可见行为可能不同。

M1 支持所选绑定中配置的关联车门；代表性场景通常使用 Door 2。控制值只有：

- CLOSED
- OPEN

当 ACTIVE 绑定配置为车门响应时，Door State 变化会立即重新计算输出，并记录语义变化。用户无需再次按下 Trigger。

### 6.5 Press Trigger

Press Trigger 激活已选择的请求。如果没有选择请求，该命令以清晰且非破坏性的方式被拒绝，运行时状态不改变。

M1 同一时间只允许一个活动乘客请求。如果触发了另一个已选择请求，reducer 按规则替换原活动请求，并生成可追踪事件。

### 6.6 复位语义

**Functional Reset** 清除活动乘客请求功能及其功能输出，但保留：

- 已选择订单；
- 已选择请求；
- 当前 Door State；
- 已累计的 Event Log，包括本次复位事件。

Functional Reset 后，如果请求仍被选择，生命周期为 SELECTED；否则为 READY。

**Demo Reset** 将模拟器恢复到该订单的初始演示状态：

- 无选中请求；
- 无活动请求；
- Door State 恢复初始值；
- 所有功能输出关闭；
- 蜂鸣器音频停止；
- Signal / I/O 恢复初始值；
- Event Log 清空，并以一条 Demo Initialized 事件重新开始；
- 生命周期为 READY。

### 6.7 运行时反馈

Customer Demo 必须始终清晰展示：

- 当前订单；
- 当前选中请求；
- READY / SELECTED / ACTIVE 生命周期；
- 关联 Door State；
- 当前活动可见输出；
- 蜂鸣器逻辑状态与音频可用性；
- 当前逻辑信号；
- 有序语义事件。

---

## 7. 展示架构

### 7.1 一个状态，多种同步视图

Side、Top、Driver Dashboard、Signal / I/O、Event Log 和音频都是同一运行时状态的投影。任何视图都不拥有独立的功能真值。

```mermaid
flowchart LR
    C["用户命令"] --> R["确定性 reducer"]
    B["打包的订单绑定"] --> R
    R --> S["单一运行时状态"]
    S --> V1["Side 视图"]
    S --> V2["Top 视图"]
    S --> V3["Driver Dashboard"]
    S --> IO["Signal / I/O"]
    S --> L["Event Log"]
    S --> A["音频适配器"]
```

### 7.2 Side 视图

Side 视图提供车辆外部环境，只显示 M1 相关状态，例如：

- 关联车门位置；
- 配置存在时的外部 STOP 灯或状态灯；
- 对解释有帮助时的请求位置提示。

### 7.3 Top 视图

Top 视图用于说明请求位置与车门关系，应展示：

- 受控车辆布局；
- 相关车门区域；
- 当前选中或活动请求区域；
- 场景相关的可见状态变化。

### 7.4 Driver Dashboard 视图

第三视图展示驾驶员仪表台，而不是乘客舱 Interior 视图，应展示：

- 仪表乘客请求提示；
- 按配置显示 Wheelchair、Stroller、Priority Area 或 Normal 请求提示；
- STOP 请求提示；
- 相关时的车门打开提示；
- 驾驶员提醒；
- 蜂鸣器状态提示。

除非订单提供经过批准的资产，否则该仪表台只是展示抽象，不是生产仪表的精确复制品。

### 7.5 Signal / I/O 面板

该面板只展示解释当前场景所需的逻辑值，不是完整车辆信号数据库。

每行包含：

- 信号标识符；
- 有帮助时显示方向或角色（Input、Condition、Output）；
- 当前值；
- 可选的人类可读标签。

代表性信号包括：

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

Event Log 记录语义演示事件，而不是内部框架动作。例如：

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

每条事件包含单调递增序号、会话相对显示时间、事件类型和简短显示文本。M1 不要求持久化或监管级审计历史。

### 7.7 蜂鸣器行为

逻辑 `BUZZER` 输出与可听音频播放是两个不同问题：

- reducer 决定逻辑蜂鸣器状态；
- 音频适配器在状态变为 ON 时尝试播放；
- 浏览器音频限制或硬件静音不得改变逻辑状态；
- UI 同时显示逻辑状态，以及音频是否不可用或静音；
- Functional Reset、Demo Reset、订单切换和请求替换都会取消待处理蜂鸣器定时器并停止播放。

---

## 8. 精简架构

### 8.1 架构原则

M1 遵循五个约束：

1. 保留订单配置与运行时模拟之间的领域边界。
2. 保持运行时确定性和可测试性。
3. 使用一个运行时真值来源。
4. 将离线浏览器运行所需内容全部打包。
5. 只有在需求被验证后才增加未来基础设施。

### 8.2 逻辑组件

M1 包含：

- **Bundled Configuration：** 代表性订单、绑定、组件引用、布局与标签。
- **Configuration Validator：** 在启动或构建阶段检查必要引用和值的小型验证器。
- **Runtime Store：** 保存当前订单、选择、生命周期、车门输入、活动输出、信号、事件与定时器 token。
- **Deterministic Reducer：** 唯一把领域命令应用到运行时状态的组件。
- **Timer Adapter：** 调度或取消可选定时蜂鸣器结束，并分发语义超时命令。
- **Presentation Projections：** Side、Top、Driver Dashboard、Signal / I/O 与 Event Log。
- **Audio Adapter：** 将逻辑蜂鸣器状态转换为尽力而为的音频播放。
- **Offline Browser Shell：** 无后端加载打包的数据与资产。

### 8.3 M1 明确不存在的组件

M1 没有：

- 配置应用；
- 服务器或 API；
- 数据库；
- 编译流水线；
- 运行时中间表示；
- 包注册中心；
- 发布服务；
- 后台 worker；
- 插件架构；
- 通用规则引擎。

### 8.4 保留的低成本边界

M1 只保留成本很低的边界：

- 配置加载与运行时归约分离；
- 定时器与音频通过窄接口适配；
- 视图读取状态，不修改领域行为；
- 源配置与视觉资产分离；
- 领域标识符在 M1 包内保持稳定。

这些边界允许未来替换，但不在当前实现未来系统。

---

## 9. 最小领域模型

### 9.1 Order

`Order` 代表一个客户订单演示包。

最小字段：

| 字段 | 含义 |
|---|---|
| `id` | 包内稳定标识符 |
| `displayName` | 面向演示者的订单名称 |
| `description` | 简短订单说明 |
| `layoutId` | 指向受控车辆布局 |
| `initialDoorStates` | Demo Reset 使用的初始车门值 |
| `scenarioBindingIds` | 该订单可用的四个请求绑定 |

### 9.2 Component

`Component` 是绑定和视图引用的具名视觉或逻辑元素。

最小字段：

| 字段 | 含义 |
|---|---|
| `id` | 稳定组件标识符 |
| `kind` | Button、Door、Lamp、Buzzer、ClusterIndication、DriverAlert 或 Signal |
| `displayName` | 人类可读标签 |
| `viewAnchors` | 受控布局中的可选锚点引用 |

M1 不需要通用组件目录，只需支持代表性包。

### 9.3 OrderScenarioBinding

`OrderScenarioBinding` 是某一订单中一个乘客请求行为的运行时就绪定义，也是 M1 的核心领域对象。

最小字段：

| 字段 | 含义 |
|---|---|
| `id` | 稳定绑定标识符 |
| `orderId` | 所属订单 |
| `requestKind` | Normal、Wheelchair、Stroller 或 PriorityArea |
| `triggerSignalId` | Press Trigger 设置的逻辑输入 |
| `relatedDoorId` | 适用时，该绑定使用的车门条件 |
| `closedOutputs` | 关联车门 CLOSED 时的输出值 |
| `openOutputs` | 关联车门 OPEN 时的输出值 |
| `buzzerDurationMs` | 可选正数时长；缺省表示状态跟随输出映射 |
| `selectionText` | 简短客户可见选中状态文本 |
| `activationText` | 简短客户可见活动状态文本 |

绑定直接包含已解析的组件与信号标识符。M1 不存在 `ScenarioTemplate`、`OrderScenarioBinding`、`ResolvedScenarioPlan` 三段链路，只保留运行时就绪绑定。

### 9.4 OutputState

输出映射只包含 M1 展示所需输出：

- `stopLamp`：ON 或 OFF；
- `buzzer`：ON 或 OFF；
- `clusterIndication`：受支持的提示标识或 NONE；
- `driverAlert`：受支持的提醒标识或 NONE；
- Signal / I/O 解释所需的可选命名输出信号。

### 9.5 RuntimeState

唯一的 `RuntimeState` 包含：

| 字段 | 含义 |
|---|---|
| `orderId` | 当前订单 |
| `lifecycle` | READY、SELECTED 或 ACTIVE |
| `selectedBindingId` | 选中的请求绑定（如有） |
| `activeBindingId` | 活动请求绑定（如有） |
| `doorStates` | 当前车门输入 |
| `outputs` | 当前已解析的可见/逻辑输出 |
| `signals` | 当前 Signal / I/O 值 |
| `events` | 本次会话的有序语义事件 |
| `nextEventSequence` | 下一个单调递增事件序号 |
| `pendingTimer` | 可选蜂鸣器定时器 token 与所属绑定 |
| `audioAvailability` | Available、Muted 或 Blocked |

### 9.6 SemanticEvent

最小字段：

- `sequence`；
- 会话内用于显示排序的 `elapsedMs`；
- `type`；
- `message`；
- 可选的 `bindingId`、`componentId` 或信号/值元数据。

该事件是展示轨迹，不是不可变审计记录。

### 9.7 VehicleLayout

M1 使用一套 `VehicleLayout`，包含 Side、Top、Driver Dashboard 投影所需的稳定视图锚点。布局编辑、多布局族和任意定位全部延后。

---

## 10. 配置模型

### 10.1 表达方式

M1 配置使用纳入源代码管理的 JSON 或 TypeScript 数据，并打包进浏览器构建。实施团队可以二选一，产品架构不要求同时支持两种。

数据有意设计为运行时就绪：它描述演示应如何运行，而不是作者如何创建它。

### 10.2 代表性结构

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

该示例用于说明。第 11 节中已接受的代表性行为矩阵是 M1 fixture 的规范依据。

### 10.3 最小验证

出现以下情况时，验证器必须在演示前拒绝该包：

- 订单引用不存在的布局或绑定；
- 绑定引用不存在的订单、组件、信号或关联车门；
- 同一订单出现重复请求类型；
- 请求类型不属于四个 M1 值；
- 输出值或 Door State 不受支持；
- `buzzerDurationMs` 存在，但不是有限正整数；
- 绑定声明了关联车门，但缺少必要的 closed/open 输出映射；
- 缺少用户可见标签。

验证错误必须指出具体订单和绑定。M1 不需要图形化验证工作台。

### 10.4 跨订单复用

M1 复用共享标识符、布局锚点、展示组件、图标、音频资产与 reducer 行为。每个订单仍拥有显式的运行时就绪绑定，因为产品目的就是展示订单差异。

在只有 12 条记录时，少量有意重复比模板/覆盖/编译器系统更容易检查和验证。

只有真实配置工作证明重复维护耗时或容易出错时，模板加覆盖模型才有依据。

---

## 11. M1 代表性行为矩阵

fixture 集用于展示逐步增加的订单复杂度，不假装覆盖未来每一种客户订单。

### 11.1 订单特征

| 订单 | 演示目的 | 行为特征 |
|---|---|---|
| Order A | 基础乘客请求行为 | STOP 灯和蜂鸣器；有限仪表提示 |
| Order B | 增强驾驶员信息 | STOP 灯、蜂鸣器、请求特定仪表提示 |
| Order C | 车门响应行为 | Order B 行为，加驾驶员提醒和有意义的 Closed/Open 差异 |

### 11.2 必需绑定

每个订单恰好包含每种请求各一个绑定：

- Normal
- Wheelchair
- Stroller
- Priority Area

因此 M1 共 12 个绑定。

### 11.3 代表性输出意图

| 订单 | 触发后 Door Closed | 活动期间 Door Open |
|---|---|---|
| Order A | STOP 灯 ON；蜂鸣器按配置时长 ON；不要求请求特定仪表图标；驾驶员提醒 NONE | STOP 灯保持 ON；蜂鸣器 OFF；不要求请求特定仪表图标；驾驶员提醒 NONE |
| Order B | STOP 灯 ON；蜂鸣器按配置时长 ON；请求特定仪表提示 ON；驾驶员提醒 NONE | STOP 灯 ON；蜂鸣器 OFF；请求特定仪表提示保持 ON；驾驶员提醒 NONE |
| Order C | STOP 灯 ON；蜂鸣器按配置时长 ON；请求特定仪表提示 ON；请求特定驾驶员提醒 ON | STOP 灯 ON；蜂鸣器 OFF；请求特定仪表提示保持 ON；驾驶员提醒清除 |

四种请求使用不同触发信号、标签、图标与 Event Log 文本。如果生产订单需要其他行为，应在后续经验证的配置集中表达，而不是加入 M1 通用逻辑。

---

## 12. 运行时行为

### 12.1 命令

公共运行时命令集：

- `SELECT_ORDER(orderId)`
- `SELECT_REQUEST(bindingId)`
- `SET_DOOR_STATE(doorId, state)`
- `PRESS_TRIGGER`
- `RESET_FUNCTION`
- `RESET_DEMO`
- `BUZZER_TIMEOUT(bindingId, timerToken)`

`BUZZER_TIMEOUT` 仅由定时器适配器分发。保留该命令是为了让定时蜂鸣结束仍然确定且可测试。

### 12.2 Reducer 契约

在初始状态、打包配置和有序命令序列相同的情况下，reducer 必须产生相同的运行时状态序列和语义事件。

Reducer：

- 不直接读取时钟；
- 不播放音频；
- 不访问文件系统、网络或浏览器存储；
- 不修改视图组件；
- 不生成随机标识符；
- 返回供适配器执行的定时器与音频 effect。

### 12.3 命令接受规则

| 命令 | READY | SELECTED | ACTIVE |
|---|---|---|---|
| Select Order | 接受；复位为所选订单初始状态 | 接受；复位为所选订单初始状态 | 接受；取消活动 effect 并复位为所选订单初始状态 |
| Select Request | 接受 → SELECTED | 接受；替换选择 | 接受；改变选择，当前活动请求保留到 Press Trigger 或复位 |
| Set Door State | 接受 | 接受 | 接受；与活动绑定相关时重新计算输出 |
| Press Trigger | 无选择则拒绝 | 接受 → ACTIVE | 接受；激活所选绑定，若不同则替换原活动绑定 |
| Functional Reset | 无操作，可提供解释反馈 | 保持 SELECTED | 清除活动功能 → SELECTED |
| Demo Reset | 复位到 READY | 复位到 READY | 取消 effect 并复位到 READY |

### 12.4 活动绑定解析

请求激活时，reducer：

1. 将绑定触发输入信号设为 ON；
2. 读取关联车门当前状态；
3. 选择 `closedOutputs` 或 `openOutputs`；
4. 将可见和逻辑输出写入唯一运行时状态；
5. 以稳定顺序追加语义事件；
6. 如果逻辑蜂鸣器转为 ON，则请求音频播放；
7. 如果配置了时长，则调度超时。

### 12.5 车门响应

当绑定处于 ACTIVE 且关联车门变化时，reducer 重新计算该绑定的输出映射。只有语义状态确实改变时才生成事件，例如 Buzzer Turned Off 或 Driver Alert Cleared。

与活动绑定无关的车门变化只更新其信号和车门可视化，不重新计算无关输出。

### 12.6 单一活动请求

M1 只允许一个活动乘客请求，以保持演示易于理解，并避免引入未经验证的请求仲裁行为。

如果选中请求与活动请求不同，演示者可以查看新选择，同时当前请求仍保持活动。按下 Press Trigger 后，旧 effect 被取消，旧请求信号被清除，所选绑定在 reducer 语义上原子地成为活动请求。

### 12.7 定时器行为

如果绑定存在 `buzzerDurationMs`：

- 激活返回包含唯一运行时 token 的调度定时器 effect；
- 请求替换、订单切换、Functional Reset、Demo Reset 或相关车门变化取消原定时器；
- 只有 binding ID 与 token 都仍匹配待处理定时器时，超时才生效；
- 过期超时被忽略；
- 测试使用 fake clock 或直接分发超时命令。

M1 不实现通用调度引擎。

---

## 13. 最小持久化与打包模型

### 13.1 持久化

M1 没有用户可编辑的产品持久化。

- 订单配置存在于纳入源代码管理的数据文件中。
- 视觉与音频资产是普通项目文件。
- 浏览器将打包内容加载到内存。
- 运行时会话状态是临时的。
- 页面重新加载等同于 Demo Reset。
- Event Log 在会话结束后不保留。

M1 不需要浏览器 local storage、IndexedDB、SQLite、服务器数据库、不可变快照或 workspace journal。

### 13.2 离线包

应用工程师收到一个 ZIP，包含：

- 自包含浏览器应用；
- 打包的订单配置；
- 打包的车辆、图标、仪表与音频资产；
- 简明 README，说明打开/运行方式与支持的浏览器。

应采用已证明能在目标公司环境运行的最简单打开方式。如果浏览器允许从解压后的包直接实现所需行为，则不包含本地主机。

### 13.3 包检查

交付前验证：

- 必需文件存在；
- 不依赖任何网络资源；
- 从解压目录可以解析所有资产；
- 三个代表性订单均可加载；
- 12 个绑定均可选择；
- 音频失败会以可见且安全的方式降级；
- 主流程可在约定浏览器中运行；
- ZIP 可解压到普通用户目录并打开。

可以附带 SHA-256 校验值，作为低成本文件传输检查，但它不是发布治理系统。

### 13.4 不要求精确字节重现

M1 要求从源配置重现行为，不要求每次生成完全相同字节的 ZIP。确定性 ZIP 时间戳、内容寻址资产库、生成回执与精确字节恢复全部延后。

---

## 14. 测试策略

### 14.1 测试目标

测试保护当前验证风险：演示必须一致显示配置行为，并且能够干净复位。

### 14.2 必需自动化测试

**配置验证**

- 三个订单均可加载；
- 每个订单恰好有四个不同请求绑定；
- 引用和枚举值有效；
- 非法时长和缺失车门输出映射会被拒绝。

**Reducer 轨迹**

- 12 个绑定各有一条从选择到激活的轨迹；
- 每种订单行为特征都有代表性的 Closed-to-Open 响应；
- 请求替换；
- ACTIVE 状态切换订单；
- ACTIVE 状态执行 Functional Reset；
- READY、SELECTED、ACTIVE 状态分别执行 Demo Reset；
- 过期蜂鸣器超时被忽略；
- 音频不可用不会改变逻辑 `BUZZER` 状态。

**投影一致性**

- Side、Top、Driver Dashboard、Signal / I/O 与 Event Log 都来自同一个预期 RuntimeState；
- 生命周期、选中请求与活动请求提示一致；
- 车门和输出变化出现在所有相关投影中。

**离线 smoke flow**

- 在约定浏览器中打开解压后的包；
- 选择订单与 Wheelchair 请求；
- 将 Door 2 设为 Closed；
- 按下 Trigger；
- 确认可见与逻辑输出；
- 将 Door 2 设为 Open；
- 确认响应变化；
- 执行 Functional Reset 与 Demo Reset；
- 确认无网络依赖。

### 14.3 Golden traces

M1 可以为 12 个绑定保存小型、人类可读的预期状态/事件轨迹。它们只是测试 fixture，不是通用 Golden Trace 平台。审阅者应无需专用工具即可理解预期因果关系。

### 14.4 人工演练

至少一名应用工程师使用打包构建执行结构化演练，记录：

- 订单和请求控制是否清晰；
- 车门依赖差异是否容易解释；
- 三视图是提供帮助还是造成干扰；
- Signal / I/O 与 Event Log 是否足以回答技术问题；
- 复位行为是否支持自然的客户沟通；
- 哪些缺失行为阻碍代表性演示。

### 14.5 M1 不要求的测试

M1 不需要高规模负载测试、多用户并发测试、数据库恢复测试、加密签名测试、渗透认证、监管审计测试或通用编译器一致性测试。

---

## 15. M1 验收标准

只有以下条件全部满足，M1 才可验收。

### 15.1 产品行为

- Order A、B、C 可选择且标识清晰。
- 每个订单都有 Normal、Wheelchair、Stroller、Priority Area。
- 选择请求会进入 SELECTED，但不激活输出。
- Press Trigger 会进入 ACTIVE 并应用绑定中配置的输出。
- Door State 按绑定改变活动行为，无需再次 Trigger。
- STOP 灯、蜂鸣器、仪表提示、驾驶员提醒、Signal / I/O 与 Event Log 均有表现。
- Side、Top、Driver Dashboard 三视图保持同步。
- Functional Reset 与 Demo Reset 符合第 6.6 节。
- 同一时间只有一个活动请求。

### 15.2 运行时质量

- 所有命令都通过 reducer；
- 自动化轨迹具有确定性；
- 过期定时器不能改变已复位或已替换请求；
- 音频无法播放时，逻辑蜂鸣器状态仍正确；
- 非法打包配置会在演示前给出可执行诊断并停止加载。

### 15.3 打包

- 离线包可在约定浏览器和公司电脑环境中运行；
- 不要求安装、管理员权限、后端服务或网络连接；
- README 说明解压、打开、演示、复位与音频故障处理；
- 第 13.3 节全部包检查通过。

### 15.4 验证证据

- 12 个代表性绑定都有经过审阅的预期轨迹；
- 应用工程师完成演练；
- 反馈按 M1 验证问题记录；
- 产品负责人决定是否有依据开展 M2 配置工作。

---

## 16. 里程碑顺序

### 16.1 Prototype

**目的：** 证明面向客户的交互可以被理解。

**交付：**

- 一个订单和一个 Wheelchair 请求；
- Side、Top、Driver Dashboard 展示；
- Door 2 Closed/Open；
- Trigger、输出、Signal / I/O、Event Log、音频和复位；
- 响应式浏览器 Prototype。

**退出决策：** 批准交互方向和视觉层级。不能从 Prototype 代码推导未来架构规模。

### 16.2 M1 — Customer Demo 验证

**目的：** 验证具有代表性的订单特定乘客请求演示。

**交付：**

- 3 个订单 × 4 类请求；
- 一套受控布局；
- 运行时就绪绑定；
- validator、reducer、定时器/音频适配器和同步投影；
- 离线浏览器包；
- 聚焦的自动化轨迹与应用工程师人工演练。

**退出决策：** 决定产品是否足够有用，值得投入自助配置与更广配置覆盖。

### 16.3 M2 — 仅在有依据时实施最小内部配置

**目的：** 在 M1 证明产品价值后，减少开发人员制作演示包的参与。

可能的 M2 范围保持刻意收敛：

- 独立的 Internal Authoring Studio；
- 针对现有 M1 绑定模型的引导式表单；
- 创建/打开/保存一个项目文件；
- 验证必填字段与引用；
- 使用同一个 reducer 预览；
- 导出独立 Customer Demo 包；
- 基本非法草稿处理。

本规范不自动批准 M2。必须根据 M1 证据再次确认范围。

### 16.4 Production hardening

**目的：** 处理真实 pilot 已证明的运营风险。

可能包括系统集成、多布局、持久 workspace 行为、发布治理、更强包完整性、部署控制或更丰富逻辑。每一项都必须有独立触发条件和设计批准。

---

## 17. 延后架构与重新评估触发条件

| 延后项 | 延后原因 | 明确的重新评估触发条件 |
|---|---|---|
| Internal Authoring Studio | M1 验证客户演示价值，不验证配置效率 | M1 成功，且开发人员配置工作成为可量化瓶颈 |
| ScenarioTemplate 加覆盖 | 12 条显式绑定可检查、可管理 | 真实订单的重复修改造成缺陷或不可接受的配置耗时 |
| Compiler / resolver / ResolvedScenarioPlan | 绑定已经可直接运行 | 配置源数据与运行时数据有意不同，且需要经过验证的转换 |
| Runtime IR 版本管理 | 只有一个打包的生产者与消费者 | 独立发布的生产者/消费者或持久包需要跨版本兼容 |
| Visual Rule Graph | M1 行为只是小型 Closed/Open 映射 | 应用工程师确实需要有意义的分支、序列或可复用子图 |
| 通用定时引擎 | 只需要可选蜂鸣时长 | 已接受场景出现多个并发延时、脉冲、取消或序列 |
| Function Library 集成 | 当前没有定义集成契约 | 系统记录源提供稳定、已授权接口，且手工重复已被证明代价高 |
| Function Configuration 集成 | 同上 | pilot 要求经过验证的导入/导出归属和语义映射 |
| Pin Definition 集成 | M1 展示逻辑信号，不展示物理线束 | 客户需要 pin 级证据，且存在权威数据源 |
| 产品数据库 | 打包配置已足够 | 用户需要脱离源代码管理创建、搜索、共享或保留大量项目 |
| 不可变快照与 atomic HEAD | 当前没有应用内可编辑 workspace | 配置功能引入崩溃恢复或部分保存风险，普通原子文件写已不足 |
| Workspace 或 catalog locking | M1 单会话且只读 | 同一项目/目录的并发写入成为真实支持流程 |
| 内容寻址资产 | 普通打包文件已足够 | 大型共享资产造成可量化重复、缓存或完整性问题 |
| Release Candidate / Immutable Release | M1 只需要可用演示 ZIP，不需要治理状态 | 组织批准、回滚、追踪或监管交接要求受控晋级 |
| Resolution Receipt | 当前不存在 resolution 阶段 | 未来编译器必须证明源输入如何转化为运行时行为 |
| Generation Attempt / Receipt | 普通构建日志已足够 | 可审计包生成与恢复成为合同要求 |
| Deterministic ZIP / 精确字节重现 | 行为可重现已足够 | 签名、归档恢复或监管比较要求完全相同字节 |
| Go 本地主机 | 优先直接离线浏览器包 | 目标浏览器限制已复现，并阻止必要路由、资产或音频行为 |
| 包签名/强完整性控制 | pilot 在受控方式下传输 | 分发扩大、发现篡改风险或公司政策要求签名 |
| 多用户角色与认证 | M1 不存在多用户服务 | 批准托管或共享配置流程 |

记录延后项不代表批准实施。

---

## 18. 未来集成约束

M1 不集成 Function Library、Function Configuration、Pin Definition、Excel、CSV 或现有在线系统。以下低成本约束用于保留未来评估空间：

- 为订单、组件、信号、车门与绑定使用稳定字符串标识符；
- 将用户可见标签与标识符分离；
- 区分逻辑信号与视觉组件；
- 在一个小边界后面加载配置；
- reducer 与存储、传输无关；
- 只有真实集成获批时才记录源系统与源版本；
- 不把数据库 key、pin 语义或外部协议假设嵌入 reducer。

这些约束不要求 M1 实现适配器、外部 schema、API、同步器或导入流水线。

---

## 19. 我们刻意暂不解决的事项

- M1 不允许用户配置场景。
- 不建模所有商用车电气功能。
- 不支持任意 Boolean 表达式、规则图、序列或状态机。
- 不运行编译器，也不生成版本化运行时 IR。
- 不连接真实车辆、CAN、LIN、PLC 或诊断接口。
- 不导入 Excel 或 CSV。
- 不集成现有在线工程系统。
- 不把逻辑信号映射到物理 pin。
- 不创建通用组件或功能目录。
- 不支持多套可编辑车辆布局。
- 不持久化客户会话或 Event Log。
- 不构建数据库、API 服务器、云服务或账号系统。
- 不解决并发编辑、锁或冲突处理。
- 不构建不可变快照、atomic HEAD 指针或 workspace journal。
- 不引入内容寻址资产存储。
- 不创建 Release Candidate、Immutable Release、Resolution Receipt、Generation Attempt 或 Generation Receipt 实体。
- 不保证 deterministic ZIP 字节或精确字节重现。
- 除非目标环境证明必要，否则不增加 Go 本地主机。
- 不宣称监管级可审计性、网络安全认证或法规认证证据。
- 不针对数百个订单、多组织或恶意公开分发优化。
- 不在未使用的边界后面预建未来 Visual Rule Graph 基础设施。

---

## 20. 架构决策记录

### ADR-01 — Customer Demo 优先

**决策：** M1 只包含 Customer Demo。  
**原因：** 当前里程碑验证客户沟通价值，Authoring 不回答这一问题。  
**结果：** M1 由开发人员在纳入源代码管理的数据中维护 12 个代表性绑定。

### ADR-02 — 运行时就绪订单绑定

**决策：** 使用一种可直接运行的 `OrderScenarioBinding` 表达。  
**原因：** M1 fixture 小且受控，不存在配置源模型。  
**结果：** 不存在模板/覆盖编译器或 resolved-plan artifact。

### ADR-03 — 确定性 reducer

**决策：** 所有领域命令必须经过纯 reducer。  
**原因：** 同步视图、复位正确性和演示可重现性是当前风险。  
**结果：** 时间与音频是外部 effect；无需浏览器即可测试 reducer。

### ADR-04 — 临时运行时

**决策：** M1 运行时状态只存在于内存。  
**原因：** 用户不会在 Customer Demo 中编辑或恢复项目。  
**结果：** 重新加载等于 Demo Reset；Event Log 只存在于会话中。

### ADR-05 — 离线浏览器包

**决策：** 交付不要求安装或网络的自包含浏览器包。  
**原因：** 跨操作系统客户演示与公司电脑文件传输是当前要求。  
**结果：** 只有经过验证的目标浏览器确实需要时才加入本地主机。

### ADR-06 — 一个活动请求

**决策：** 同一时间只允许一个活动乘客请求。  
**原因：** 验证产品不需要同时请求仲裁。  
**结果：** 激活另一个请求时，以可预测方式替换当前请求。

### ADR-07 — 一套受控布局

**决策：** M1 使用一套车辆布局，提供 Side、Top、Driver Dashboard 投影。  
**原因：** 验证目标是订单行为是否清晰，而不是布局配置。  
**结果：** 订单差异通过绑定和输出表达，不通过任意几何布局表达。

---

## 附录 A — Order C Wheelchair 示例轨迹

初始条件：

- 已选择 Order C；
- 生命周期 READY；
- Door 2 CLOSED；
- 所有请求输出 OFF。

轨迹：

1. `SELECT_REQUEST(order-c-wheelchair)`
   - 生命周期变为 SELECTED；
   - 功能输出不变；
   - 事件：Wheelchair Request Selected。
2. `PRESS_TRIGGER`
   - 生命周期变为 ACTIVE；
   - `INPUT_WHEELCHAIR_REQUEST = ON`；
   - `STOP_LAMP = ON`；
   - `BUZZER = ON`；
   - `CLUSTER_REQUEST_ICON = WHEELCHAIR`；
   - `DRIVER_ALERT = WHEELCHAIR_REQUEST`；
   - 调度定时蜂鸣 effect。
3. `SET_DOOR_STATE(DOOR_2, OPEN)`
   - `DOOR_2_STATE = OPEN`；
   - `STOP_LAMP` 保持 ON；
   - `BUZZER = OFF`；
   - 仪表 Wheelchair 提示保持 ON；
   - `DRIVER_ALERT = NONE`；
   - 取消待处理蜂鸣器定时器；
   - 追加语义变化事件。
4. `RESET_FUNCTION`
   - 清除活动绑定；
   - 清除触发输入和输出；
   - 生命周期变为 SELECTED；
   - Door 2 保持 OPEN；
   - Event Log 保留，并记录 Functional Reset。
5. `RESET_DEMO`
   - 清除选择；
   - Door 2 恢复订单初始 CLOSED；
   - 所有输出 OFF；
   - 生命周期 READY；
   - Event Log 以 Demo Initialized 重新开始。

---

## 附录 B — 审阅与变更控制

本规范是编制 M1 实施计划的已批准依据。任何增加配置界面、持久化层、服务器、编译器、通用规则表达、发布治理实体或系统集成的建议，都属于范围变更，必须单独批准。

如果不改变本文档的领域或架构边界，可在设计与实施审阅中微调代表性标签、图标、颜色、文案与 fixture 值。

M1 后第一次架构评审必须从演练和 pilot 的实际证据开始，而不是从延后架构列表开始。
