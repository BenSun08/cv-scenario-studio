# Next Version Backlog

## 已确认的新版产品范围

已确认范围与验收条件见[新版 Customer Demo PRD](../product/customer-demo/PRD.md#按任务选读)。[A1 双语原型](../../prototype/customer-demo-a/README.md)是已确认的展示基准。工程师端另立阶段，[产品设计](../product/studio/PRD.md)与[技术设计](../superpowers/specs/2026-12-24-studio-design.md)已覆盖可视化配置、受约束的规则、工程持久化和单文件交付。正式开发另行安排。设备与响应仍须依据具体订单确认。[ADR-001](../decisions/001-vehicle-layouts-and-market-controls.md)保留 M1 的范围和订单取证依据。

## Studio 工程基础建设

文档自动化检查留到 Studio 工程基础建设阶段，尚未实现。编写实施计划时安排链接与锚点、访谈与场景覆盖、评审编号、草图资源和命令引用检查。当前按[文档维护指南](../contributing.md#documentation-changes)核对。阶段状态见 [Studio PRD](../product/studio/PRD.md#当前阶段)。

## 仍待单独安排的事项

以下为延后候选，均未启动。产品负责人作出 M1 决定后再确认优先级和权限。

- Excel/CSV 导入、任意脚本编排仍在当前设计范围外。共享目录、组合模板等扩展见[架构评审](../qa/2026-12-24-studio-review.md)。
- 按客户证据另立实车集成、CAN、账号、后端或云服务的安全和交付边界。
- F15-R1 仅在确需接入可同步回调的自定义调度器时，再评估控制器命令重入与剩余音频操作的归属。M1 只使用浏览器异步定时器。登记和取消期间同步调用复位、静音、重新激活或销毁不在适配器契约内。
- 跟踪 React Three Fiber 使用的 Three.Clock 弃用提示。验证升级后的镜头、回退和离线包，再决定是否升级依赖。当前不影响演示，故障注入产生的 WebGL 警告单独记录。
- 依据实机反馈评估低端显卡、更多车型、精确几何、材质与机械动作，避免把示意模型当成客户工程图。
