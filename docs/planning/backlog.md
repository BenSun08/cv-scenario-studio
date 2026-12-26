# Next Version Backlog

## 已确认的新版产品范围

Studio M2～M8 已纳入[正式执行基线](plan.md#依据与边界)。查进度与前置条件用[任务清单](todo.md#当前状态)。本页保留已转入计划的事项和[延后候选](#仍待单独安排的事项)。

[客户 PRD](../product/customer-demo/PRD.md#按任务选读)定义播放器行为，[A1 双语原型](../../prototype/customer-demo-a/README.md)是展示基准。[Studio PRD](../product/studio/PRD.md#文档边界)定义工程师端工作流。具体设备与响应仍须按订单确认。[ADR-001 的 M2 调研](../decisions/001-vehicle-layouts-and-market-controls.md#m2-调研记录要求)指 M1 之后的需求调研，现行 M2 指工程基础与高风险验证。

## Studio 工程基础建设

文档自动化检查见 [M2-06](todo.md#目标机先行)，覆盖链接与锚点、访谈与场景、评审编号、草图资源和命令引用。运行 `npm run check:docs` 后按[文档维护指南](../contributing.md#documentation-changes)逐项核对。

## 仍待单独安排的事项

以下事项尚未纳入正式执行基线，优先级与实施范围另行确认。

- Excel/CSV 导入、任意脚本编排仍在当前设计范围外。共享目录、组合模板等扩展见[架构评审](../qa/2026-12-24-studio-review.md)。
- 按客户证据另立实车集成、CAN、账号、后端或云服务的安全和交付边界。
- F15-R1 仅在确需接入可同步回调的自定义调度器时，再评估控制器命令重入与剩余音频操作的归属。M1 只使用浏览器异步定时器。登记和取消期间同步调用复位、静音、重新激活或销毁不在适配器契约内。
- 跟踪 React Three Fiber 使用的 Three.Clock 弃用提示。验证升级后的镜头、回退和离线包，再决定是否升级依赖。当前不影响演示，故障注入产生的 WebGL 警告单独记录。
- 依据实机反馈评估低端显卡、更多车型、精确几何、材质与机械动作，避免把示意模型当成客户工程图。
