# CV Scenario Studio 工程师端与客户播放器技术设计

2026-12-24 · 产品负责人已确认设计文档、AR-01 至 AR-08 和两项计时规则。实施范围与交接按 [M2～M8 正式执行基线](../../../tasks/plan.md#依据与边界)，进度与证据见[任务清单](../../../tasks/todo.md#当前状态)。设计确认不授予实施、提交、远程构建或发布权限。M1 发布契约与历史原型保持独立。

## 阅读地图

| 读者任务 | 文档 |
| --- | --- |
| 产品目标、范围与全部交互草图 | [Studio PRD](../../product/studio/PRD.md) · [离线草图目录](../../product/studio/sketches/index.html) · [客户 PRD](../../product/customer-demo/PRD.md) |
| 车辆、设备、规则与控制权 | [领域模型及变更约束](../../architecture/studio/model.md) |
| 时间、状态机、验证、快照与事件 | [仿真与流程契约](../../architecture/studio/runtime.md) |
| 持久化、构建、升级与交付 | [工程文件与发布](../../architecture/studio/engineering.md) |
| 已复现的故障、八项修正、验收证据 | [架构评审记录](../../qa/2026-12-24-studio-review.md) |
| 零流程交付、断电保持、反馈续计及跳过后的固定间隔 | [文档复核清单](../../product/studio/PRD.md#文档复核清单) |

## 按业务模块查找设计与验收

先读对应交互与契约，再按编号查[架构补充 AR](../../qa/2026-12-24-studio-review.md#调整和八项补充)、[技术风险 P0 / P1](../../qa/2026-12-24-studio-review.md#技术风险与通过条件)、[评审用例 TEST-001～014](../../qa/2026-12-24-studio-review.md#回归场景目录)或[计划补充 TEST-015～020](../../../tasks/plan.md#补充回归用例)。编号用于定位验收条件，实际结果须另有运行证据。

| 业务模块 | 交互入口 | 技术契约 | 重点验收 |
| --- | --- | --- | --- |
| 订单复用与修订 | [A 订单库](../../product/studio/PRD.md#从建单到再次交付) | [S2 工程交换](../../architecture/studio/engineering.md#s2-离线工程与交换)、[COMP3 兼容](../../architecture/studio/engineering.md#comp3-版本与再交付) | AR-06、AR-07、P0-07、TEST-010、TEST-015、TEST-017、TEST-019 |
| 车辆与布局 | [W1 / W2](../../product/studio/workbench.md#工作台与选择)、[D1 / D2](../../product/studio/workbench.md#车辆与设备) | [V2 安装空间](../../architecture/studio/model.md#v2-车辆与安装空间) | P0-08、TEST-003 |
| 按钮与反馈 | [P1–P3](../../product/studio/workbench.md#按钮属性与反馈)、[D3 反查](../../product/studio/workbench.md#车辆与设备) | [EQ3 类型](../../architecture/studio/model.md#eq3-类型与实例)、[R3 独立反馈](../../architecture/studio/model.md#r3-请求与独立反馈) | AR-04、P0-03、TEST-001、TEST-002、TEST-004、TEST-013、TEST-020 |
| 逻辑规则 | [W3 与 L1–L3](../../product/studio/workbench.md#逻辑核对与试演) | [K3 动作意图](../../architecture/studio/model.md#k3-与-dc3-的接口)、[写入权](../../architecture/studio/model.md#ar-03-唯一写入权) | AR-03、TEST-005 |
| 车门与条件 | [G1–G3](../../product/studio/workbench.md#车门与条件) | [DC3 逐门运行](../../architecture/studio/runtime.md#逐门运行)、[断电保持](../../architecture/studio/runtime.md#订单断电保持) | P0-04、TEST-005 至 TEST-008 |
| 演示编排与验证 | [F1–F3](../../product/studio/delivery.md#流程编排)、[零流程验证](../../product/studio/delivery.md#仅交付自由操作) | [SIM3 时间线](../../architecture/studio/runtime.md#sim3-一条时间线)、[FL3 执行与判定](../../architecture/studio/runtime.md#fl3-执行和判定分开) | AR-01、AR-02、P0-02、P0-05、TEST-009、TEST-014、TEST-016 |
| 双语文案 | [T1–T3](../../product/studio/delivery.md#双语文案) | [事件与历史参数](../../architecture/studio/runtime.md#ar-01-操作与因果)、[客户语言切换](../../product/customer-demo/demonstrations.md#flow-06-双语演示与记录) | TEST-011 |
| 预览与导出 | [E1–E3](../../product/studio/delivery.md#交付检查与导出) | [VAL3 校验](../../architecture/studio/engineering.md#val3-六层校验)、[交付原件](../../architecture/studio/engineering.md#ar-05-从候选到交付原件)、[隔离](../../architecture/studio/engineering.md#ar-08-输入和预览隔离) | AR-05、AR-08、P0-06、TEST-011、TEST-012、TEST-016 至 TEST-018 |

## 目标与边界

一次配置，工程师能查原因、批量验证和复用。客户只需一个文件即可离线演示。工程师端允许在订单副本中修订不完整配置。客户只能操作已配设备。正式交付可追溯至预览字节、实际配置和独立预期。编辑器、仿真运行与交付快照不互相改写。

主要风险是完整订单能否在目标 Windows 普通账户上脱离开发工具，稳定生成一致的独立 HTML。A1 确认了展示方向，[导出实验](../../../prototype/export-poc/README.md)验证了较窄的数据组装路径。它们没有验证通用规则、跨版本工程文件、完整桌面运行和真实交付。只处理离线说明与模拟，不连接实车。单文件交付不承诺程序或数据保密。没有服务端、远程插件或开发时构建工具的运行依赖。

## 架构与数据流

~~~mermaid
flowchart TD
    UI["Studio · W1 / W2 / W3"] --> Draft["可撤销的工程草稿"]
    IO["Tauri / Rust · 本地文件与索引"] <--> Draft
    Draft --> Scope["选择交付范围与依赖"]
    Scope --> Candidate["不可变候选 · 客户字段与资源"]
    Candidate --> Check["VAL3 校验与独立预期对照"]
    Core["共享 TypeScript 核心 · SIM3 / FL3"] --> Check
    Core --> Player["开发时构建通用播放器"]
    Candidate --> Export["离线导出器"]
    Player --> Export
    Export --> Preview["隔离预览同一份 HTML"]
    Check --> Gate{"当前候选满足交付条件"}
    Preview --> Gate
    Gate -->|是| Output["保存原件并归档"]
    Gate -->|否| UI
~~~

两端的桥梁是**版本化的客户订单数据、选定资源和预编译播放器**。工程文件包含编辑信息。导出器按白名单生成客户数据。编辑时局部试演可只跑内核，交付预览必须运行真正的候选文件。选中同一配置与同一组操作时，两个运行环境应产生一致业务事件。文件相同比较和运行行为比较分开验收。

## 方案取舍记录

编号沿用评审时的本地语境。M1 作为产品名指 v0.1.0，作为建模选项指按场景组织数据。订单入口、升级方式等各自有 A/B/C。双语 T1–T3 与设备模板层级同样分开。

| 议题 | 采用方案与理由 | 其他路线与代价 |
| --- | --- | --- |
| 工程师与客户边界 | A，离线桌面编辑并导出独立 HTML，便于管理文件和长期订单 | 纯 HTML 编辑器适合验证组装，工程文件、备份和本地库集成较弱。把编辑器送给客户会扩大交付范围 |
| 核心语言 | A，Tauri 2 薄桌面层和共享 TypeScript 核心，复用同一播放器 | B Rust + WASM 增加两端绑定、构建与验证成本。C Electron 自带 Chromium，体积较大，保留为 WebView2 受限时的备选 |
| 工程组织 | ARCH3 单仓多模块，一次修改同步两端 | ARCH1 单体起步易但导出边界弱。ARCH2 多仓发布协调成本高 |
| 工程存储 | S2 可独立传递的 ZIP + JSON，SQLite 只做可重建索引 | S1 裸 JSON 难携带资源，S3 集中数据库不便单单传递与断网工作 |
| 领域 | M3 独立实体和稳定引用，工程师沿 M2 设备操作，客户沿 M1 场景体验 | 纯场景模型重复共用按钮。只靠设备模型难追踪跨设备规则 |
| 车辆 | V2 参数化为主，V1 快选、V3 受限微调，B 布局还原 | 固定预设不能改门位。完全自由 CAD、实车型号级还原增加几何维护，纯功能示意缺少布局差异 |
| 设备 | EQ3 类型、实例、关联，吸收 EQ2 输入输出。外观 B 加 C 可选物料字段 | EQ1 按功能造设备类重复。完全通用属性表难限制非法动作 |
| 请求 | R3 默认策略加 R2 独立绑定与共享输出 | R1 直接灭灯影响其他请求。逐条重复编辑 R2 成本高 |
| 逻辑 | K3 业务模板，B 分支编辑加受约束的 C 自定义 | K1 固定参数覆盖有限。K2 任意事件逻辑易引入冲突和循环 |
| 车门 | DC3 逐门状态机与可配置策略 | DC1 分散在通用规则中难协调。DC2 固定状态机不易适配订单 |
| 仿真与流程 | SIM3 事件调度加连续状态，FL3 混合时机 | SIM1 独立定时器难同步，SIM2 固定步长可用于初期对照。FL1 固定时间轴易随参数漂移，FL2 纯状态等待不能表达精确间隔 |
| 校验与扩展 | VAL3 分层检查，可保存草稿。EX1 数据模板加 EX2 内置能力 | VAL1 发现问题晚，VAL2 阻碍批量修改。EX3 可执行插件引入分发、权限和旧版依赖 |
| 构建与兼容 | BUILD1 Windows CI 为主，BUILD2 虚拟机辅助，COMP3 原件冻结、迁移副本和行为对照 | BUILD3 Mac 交叉编译后备。COMP1 只迁最新难追溯，COMP2 长期并带所有旧内核成本高 |

## 代码边界与技术栈

采用 npm Workspaces，同一仓库维护两端和锁定依赖。以下为**目标路径**，当前根目录工程仍服务 M1。先四个共享包，保持十个逻辑职责，出现独立依赖或构建需求再拆。保留 `prototype/`、历史交付物、证据与许可，不在原型上原地切换正式发布目标。

| 目标路径 | 内部职责 | 禁止或限制 |
| --- | --- | --- |
| `apps/studio/src` | 订单库、工作台、车辆、设备、请求、规则、门控、流程、仿真调试、翻译、交付、历史、设置 | 编辑状态不直接改运行状态，不依赖播放器页面内部实现 |
| `apps/studio/src-tauri` | Rust 管文件、原子保存与恢复、备份、索引、受限系统能力，保存 Rust 依赖锁 | 不复制车辆规则，不向客户预览开放工程能力 |
| `apps/player` | 客户三栏、控件、操作记录、投影与播放入口 | 禁止依赖 Studio、Tauri、SQLite、工程读写、内部日志与编辑组件 |
| `packages/core` | domain + engine，类型、命令、时钟、事件、规则、请求、反馈、门、运行快照 | 纯 TypeScript，不读 DOM、文件、真实时间或渲染帧，不引用 React 和 Three.js |
| `packages/scenario` | scenario + verification，编排、观察、判定、重放，录制为工程专用入口 | 依赖 core 的公开契约，不从规则生成预期 |
| `packages/visuals` | vehicle + resources + i18n，几何、2D/3D、设备资源、双语视图 | 从同一模型投影，不反向决定业务进度。按目标筛选资源 |
| `packages/project` | project + validation + exporter，格式、迁移、影响检查、客户数据投影、组装 | 工程专用。播放器所需的客户格式定义放在 core，避免播放器反向引用 project |
| `tests/`、`tools/` | 合成基准、集成、兼容、导出和端到端测试，以及构建、打包与核验 | 开发依赖、测试订单、真实客户信息不进入交付物 |

**依赖方向**　scenario 和 visuals 读取 core，project 调用公共数据和验证接口。player 只消费运行所需的入口，studio 通过公共接口操作四个包。播放器模板作为构建产物输入导出器，不能形成源码循环。建议构建时检查包的导入边界和最终 HTML 资源清单。独立运行核心测试不得初始化 WebView。

- 工程师界面选 React 19、严格 TypeScript、Vite、Ant Design、Zustand、React Flow 和 dnd-kit。分别用于界面、类型、构建、表单表格、编辑会话、L3 受限节点与排序。Zod 校验外部结构，不代替业务验证。
- 视觉使用 Three.js 和 SVG，WebGL 不可用仍有完整侧视、俯视与操作能力。工程与客户共用几何、模板语义及展示资源。
- Vitest 测领域和时间，Playwright 测交付物及交互。Windows 桌面权限、WebView2 和扬声器另验。Node/npm 沿用[仓库开发环境](../../../README.md#run-the-project)，新依赖按需要引入，不声称已安装。

## 验收与实现自由度

按[架构评审](../../qa/2026-12-24-studio-review.md)先核对高风险链路。工程师既可复用订单也可独立建立最小订单。交付验证包含离线独立打开、双语、2D 回退、时间因果、选择性交付及历史恢复。客户体验以 [A1](../../../prototype/customer-demo-a/README.md) 为基准，历史代码的重试等问题不能固化成正式预期。

包内目录、队列容器、索引建立时机、压缩实现、快照保存密度及具体组件 API 由实现者选择。分册中标明“建议起点”的技术细节可用等效方案替换，须保持已确认的用户可见行为。反馈续计范围和跳过后的计时起点按 TEST-013、TEST-014、TEST-020 验收。

首版按[连续验收订单](../../../tasks/plan.md#连续验收订单)覆盖四种布局、四种门型和混装。具体客户车型与设备按订单确认。目标机证据按 [Windows 条件](../../../tasks/plan.md#windows-条件)记录。
