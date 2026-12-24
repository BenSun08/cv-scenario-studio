# M1 车辆图像来源

按 [ADR-002](../../../docs/decisions/002-m1-vehicle-views.md) 使用项目自有几何模型。车头朝左。原始车身与门叶来自 `dd33461`，车长、车轴、门位和铰接参数见 [vehicle-layout.ts](../vehicle-layout.ts)。俯视采用去顶正交投影，保留约 15° 倾角以显示门叶。座椅和车道仅为示意。客户侧平面视图无需 WebGL。

仅在修改模型或配准时重新生成。按[开发环境说明](../../../README.md#run-the-project)准备依赖后，在根目录运行 `npm run assets:vehicle`，会重写八个 PNG、SHA-256 清单和配准快照。只读审阅可查[已归档的浏览器记录](../../../docs/archive/m1/qa/browser-qa.md)，重新验证见 [M1 视觉验证](../../../docs/contributing.md#visual-verification)。

脚本用 Vite 在内存打包绘制函数，用 Playwright 在离线上下文中驱动带 WebGL 2 的 Chrome。此次图像由 macOS Chrome 158.0.8127.108 生成。各图上半部全关、下半部全开，纵向每米 120 像素，两端各留 0.5 米。两帧共用相机和门位，门框外像素固定。脚本检查每个变化像素均落在配准区内，检查每扇门均产生变化。构建时按文件名复核图像，构建与启动时按快照复核几何参数和门区。

不同图形后端的抗锯齿可能改变图像字节。复核所有门组合和视图，获准后将图像、配准与清单一并提交，再构建候选包。
