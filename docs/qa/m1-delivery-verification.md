# M1 Customer Demo · 本地候选包交付验证

2026-12-15 · 本记录对应下列 SHA-256。每次更换 HTML 或双语文档都须重建、校验并从新包重跑浏览器。若摘要变化，旧的实机记录仅适用于原包。

> F15-R2 已更换 ZIP 和 HTML。以下列新摘要为准，替换前的通过记录只用于问题复现。

## 验收状态

| 项目 | 结论 | 证据或边界 |
|---|---|---|
| Engineering Implementation Complete | PASS | F00–F15 本地集成，范围见下表 |
| Automated Verification Passed | PASS | 修复版 `7c33d49` 对应的新包已通过干净安装和完整 `verify`，退出 0 |
| Browser Verification Passed | PASS | 53 项真实浏览器测试，另验 688 次平面图尺寸、交付目录正常和禁用 WebGL 两种打开方式 |
| Independent Review Passed | PASS | 两位独立审查人均同意集成 `7c33d49`。文档与 18 幅原图另核到 `d57bda2`。无遗留 P0、P1、P2 |
| M1 Release Candidate Ready | 见本地交接单 | 仅当最终集成 SHA、ZIP 与 HTML 摘要匹配，干净安装、完整验证及解压直开通过时成立 |
| Windows Target Rehearsal Passed | PENDING | 尚缺目标机 Edge 和 Chrome 的实测记录及扬声器反馈 |
| Product Owner Accepted | PENDING | 仅产品负责人可作决定。原型的批准不替代这一步 |

本地交接单为 `test-results/m1-final/verification.json`，其中 `releaseCandidate` 给出上述检查后的结论。将最终提交 SHA 记录在工作区的验证输出中，以免新增提交改变被验证的 SHA。若无法取得交接单，请按下方步骤重新验证，勿将旧结论用于新包。Windows 演练、产品决定和正式发布各自独立。

## 可以交接的文件

生成目录为仓库根下的 `deliverables/`。交给演示人的是 ZIP 及同目录的外部摘要。解压后的 HTML 可单独打开。说明和表单用 UTF-8 文本查看。

| 文件 | 字节 | 用途 |
|---|---:|---|
| `CV-Scenario-Studio-M1.zip` | 1,880,390 | 转交的三条目压缩包 |
| `CV-Scenario-Studio-M1.zip.sha256` | 92 | 传输完整性检查 |
| `CV-Scenario-Studio.html` | 3,400,659 | 解压后直接打开 |
| [README.txt](../../deliverables/m1/README.txt) | 5,816 | 中英文使用方法与演示流程 |
| [REHEARSAL.md](../../deliverables/m1/REHEARSAL.md) | 7,718 | 空白双语演练表，填写时另存副本 |

| 对象 | SHA-256 |
|---|---|
| ZIP | `c6eb72c547e9be74aa2bf68377a81954d60ba5d980023bf0ba5d8a5a4557d850` |
| HTML | `24390e4c2ce67f61d48f3f63f06c6ac6a9e03b7aa229715597e52c8f3e698c45` |

本地可直接使用 `deliverables/CV-Scenario-Studio-M1/CV-Scenario-Studio.html`。重新检出仅包含生成这些文件的源码、说明和 QA 证据。ZIP、外部摘要、解压目录和自动化日志均不入 Git。

## 验证基线

- 开始于 `main` 的 `dd33461`。先在本地 `codex/m1-integration` 用 `0f4a7fe` 原样保存 5 份已修改文件和未跟踪的 ADR-001，再对齐中英文规范和计划。后续保持主分支不动。完成本地验证时尚未推送或发布。随后 3d6eb05 已推送至集成分支。[v0.1.0](../../CHANGELOG.md) 使用同一摘要的交付包，发布状态与实机演练、产品验收分别记录。
- 正式业务替代样例。原型的 `Diagram.tsx` 与 `vehicle.ts` 已分别由配准栅格、车型契约及统一运行时替代。历史 v2/v3/v4、脚本、既有图稿、原型 QA 和 `dd33461` 可单独追溯。
- 技术顺序调整为先定车型和产出同源图，再做完整配置校验。生命周期与输出矩阵、三视图与降级、四项界面工作分别合并为三个审查单元。包测试走独立 Node 测试进程。React 开发模式单独用回环服务，客户 HTML 不需要它。
- [任务记录](../superpowers/tasks/m1-tasks.md)给出各批依赖与提交，[审查表](m1-feature-reviews.md)给出固定范围、发现、处理和复验，[浏览器记录](m1-browser-qa.md)给出操作、截图、故障注入和警告。
- 基于 `e4125e0` 集成版，按 `88eb75f` 审查意见修正两栏显示。后续审查或记录提交须以同一 ZIP 摘要复验。最终集成提交在 `codex/m1-integration` 上以 `git rev-parse HEAD` 读取，确切 SHA 和该次结果随最终交接单记录。同一目录包含 `verify.log`、`browser-evidence.json`、`handoff-checks.json`、`raster-layouts-688.json` 与 `independent/independent-summary.json`，分别对应安装及验证、浏览器、交付路径直开、尺寸探针与独立复验。

## 分层证据

| 范围 | 要求 | 本地结果 |
|---|---|---|
| 需求与边界 | REQ-01、21–24 | 四车型、三订单、单活动请求、离线演示。无市场使能、自助开门、婴儿车开关、车辆通信、创作或持久化。人工决定待记录 |
| 配置 | REQ-02–04、14、16、23、24 | 90 项。12 绑定、方向及非法配置、车型与注册检查。错误时构建退出非零，启动错误在隔离浏览器验证 |
| 运行时 | REQ-03–10、14、15、18、20 | 682 项。独立预期 18 × (4 + 8 + 8 + 16) = 648 激活，余下 34 项包含拒绝、改选、复位、门变化和过期回调 |
| 音频与计时 | REQ-07–10、15、17、18 | 14 项适配器测试。另验浏览器原生播放与计时、拒播、静音、回退、清理。实际扬声器待验 |
| 展示 | REQ-11–15、18、23、24 | 94 项。四路输出、车门、触发、信号及事件取自同一状态。逐门和跨视图实际画面另验 |
| 浏览器 | REQ-01、03–13、16–21、23、24 | 共 53 项，包含两项损坏启动样本。18 个合法激活、四次 Order C 联动、三视图各 36 组、12 个门特写、13 个主要视口及两栏专项、离线和 WebGL 故障检查 |
| 归档 | REQ-16、19–21 | 38 项。资源解析、八张图和一段音频内嵌、入口顺序、许可、结构、CRC、SHA-256、三文件与输入逐字节一致，异常退出可传播 |
| 历史 | 独立保留 | 16 项，仅说明原型回归结果 |

### 独立审查结论

合并重复编号后共 27 项。P0 为 0，4 项 P1、8 项 P2 全部修复复验。15 项 P3 中 14 项已修正，F15-R1 已明确约束，非标准调度器支持延后。固定范围、逐项复现与处置见[完整记录](m1-feature-reviews.md)。

- final_runtime 复核 648 激活、35,712 条命令和 336,420 项值，另测 500 轮快速重激活、延迟播放和旧回调。浏览器实测隐藏 3D 后丢失上下文，原计时 1502.3 ms，播放与暂停各一次。51 个视口、四车型和三个视图的 612 次检查全部通过。
- final_offline 在新导出副本重建，逐字节比对 ZIP、校验文件、HTML 和两份说明。复核 18 次激活、四车型联动、键盘、重选、两种复位、声音和刷新。独立的 108 图实际开关门差分中，每次目标区有 1,056–6,245 个明显变化像素，其余门区变化少于 5 个。全部关回后全图还原。7 组实包探针仅有 9 次本地文档导航。真实上下文丢失后，单节两门与两节四门分别在 1502 与 1501 ms 到期。

### 复验方法

在具备 WebGL 2 的本地 Chrome 环境，用 Node 24.14.0、npm 11.21.1、Playwright 1.62.1 执行。使用任务独立的 npm 缓存，未更改系统策略或用户缓存所有权。

```sh
npm ci
npm run verify
git diff --check dd33461 HEAD
git ls-files -ci --exclude-standard
git status --short --branch --untracked-files=all
```

`verify` 分别运行 `npm test`、`npm run test:prototype`、`npm run package:offline`（含 `npm run build`、`npm run typecheck`）、`npm run verify:package`、`npm run test:package`、`npm run test:dev`、`npm run test:browser`。任何一步失败均退出。开发环境可能显示两个 macOS 可选依赖的 fsevents 脚本策略提示。不需要变更脚本策略。附带的说明与表单内容未变。首个包因两栏视图问题弃用，详见 [F15-R2](m1-feature-reviews.md)。

### 已知限制

- 设备与图形后端会影响 WebGL 支持和抗锯齿。3D 故障仍可使用 Side 和 Top。Top 为去顶、约 15° 倾斜的正交图，便于看清门叶。车辆、座椅和门位均为演示模型，不能替代工程图。
- 1366×768、1920×1080 是浏览器内容区宽高。工具栏或系统缩放会减少内容高度，较矮窗口和单、双栏可能需要纵向滚动。可按 F11。
- `Available` 只表示浏览器允许播放。1.5 秒为逻辑间隔，实际回调受事件循环影响。只使用浏览器异步计时器，外部同步重入调度器未获支持。图形库弃用提示及后续候选见 [Backlog](../backlog/next-version.md)。

### Windows 验收仍需完成

1. 将 ZIP 和外部校验文件放在同一普通用户目录。PowerShell 执行 `Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256`，核对上列值和外部摘要。若不同，停止使用该副本。
2. 选择“全部解压”，另存一份表单。断开网络后，分别以 Edge 和 Chrome 直接打开同一份 HTML。记录 Windows 版本、浏览器完整版本、日期、设备、缩放、演示人和核验过的 SHA-256。窗口较矮时建议 F11。
3. 两种浏览器各完成 12 行绑定的 18 个方向、四种车型的 Order C 轮椅流程、门控与镜头、键盘及两种复位、真实声音与重复演示。按表回答六问，记录阻断行为和反馈。3D 受限时记录原因与回退结果，无需更改公司安全策略。
4. 产品负责人在表尾三选一。不要改写已验证包里的空表。Git 后续动作和下一版本仍需单独授权。
