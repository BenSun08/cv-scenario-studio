# CV Scenario Studio

## v0.1.0 · M1 Customer Demo · 2026-12-15

首次发布离线客户演示版。使用示例数据，不连接真实车辆。页面刷新后重新开始。

### 下载和使用

1. 在 Release 的 Assets 中下载 `CV-Scenario-Studio-M1.zip` 和同名 `.sha256` 文件。GitHub 自动生成的 Source code 压缩包仅供开发。
2. 在 PowerShell 执行 `Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256`，与下方摘要核对。
3. 全部解压，使用 Edge 或 Chrome 打开 `CV-Scenario-Studio.html`。无需服务器、网络或安装程序。包内另附双语使用说明和演练表。

**ZIP SHA-256** · 1,880,390 字节

```text
c6eb72c547e9be74aa2bf68377a81954d60ba5d980023bf0ba5d8a5a4557d850
```

### 演示内容

- 四种车型与三种订单独立选择。普通乘客、轮椅、婴儿车和优先区共 18 种合法激活方式。
- 建议先选 Order C → 轮椅 → 下车，再打开和关闭 2 门，观察司机提醒与 1.5 秒蜂鸣。其余已安装车门独立操作。
- 3D 全车及车门特写、侧视、俯视共用同一会话。WebGL 不可用时自动切换平面视图。
- 可展开信号与事件记录，支持键盘、静音、功能复位和演示复位。

### 验证与限制

此包已在 macOS Chrome 通过离线演示验证。880 项 M1 测试包含 648 种运行时激活，另通过 38 项打包测试和 53 项浏览器测试。目标 Windows 电脑的 Edge、Chrome、实际扬声器演练和产品负责人验收仍待记录。

### English quick start

Download the named M1 ZIP and its SHA-256 file under Assets. Verify the digest, extract all files and open `CV-Scenario-Studio.html` in Edge or Chrome. The demo runs offline with simulated data. See the included bilingual guide and rehearsal form. Windows target rehearsal and product owner acceptance are pending.
