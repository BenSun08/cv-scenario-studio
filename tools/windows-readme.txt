CV Scenario Studio · M4 Lite · 内部合成验证版

Windows x64。须已有兼容的 Microsoft Edge WebView2 Runtime。
对照同目录 .sha256 核对 ZIP，完整解压到新的本地目录后断网运行 CV-Scenario-Studio.exe。
不需要 Node、开发工具或安装。缺少运行时或遇到公司策略限制时停止，保留提示并联系管理员。
默认工作区在个人文档下的 CV Scenario Studio。也可以在 PowerShell 运行
.\CV-Scenario-Studio.exe --workspace "D:\订单试验\样例"
点“工作空间与诊断”核对目录和标准资源。搬迁请关闭程序，复制整个工作区，重新指定新目录。
程序与工作区分开使用。导入合成 .cvproj 后从摘要打开，修改工程备注，点“应用备注”再保存。
工作副本在 orders，原件不变。已存副本再次保存时保留上版到 backups。
“恢复工程”区分临时文件、上版备份与自动恢复，选中后另存，不自动替换原件。
回退时关闭新程序，使用保留的旧程序目录与兼容的工程副本。不要用旧版覆盖新格式。
历史 M2 实验仍可用 --workspace "D:\订单试验\M2" --m2 单独启动，只能使用 M2 工程。
程序包、工程、日志、备份和诊断仅供内部试用，不用于车辆控制、生产安装、客户交付或公开分发。
