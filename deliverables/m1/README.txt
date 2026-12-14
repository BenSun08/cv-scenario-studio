CV Scenario Studio  |  M1 Customer Demo
离线演示指南  /  Offline presenter guide

这是一套示例数据和可视化演示。它不读取、控制或连接真实车辆。
所有状态仅保留在当前页面。演练结果请另存于 REHEARSAL.md 的副本。

一、在 Windows 上打开
1. 将 CV-Scenario-Studio-M1.zip 和外部同名 .sha256 文件放在同一普通用户目录。
   在此目录的 PowerShell 中执行下方命令，将 Hash 与 .sha256 第一段逐字比对（忽略大小写）。
   如果不同，请停止并重新取得正确的文件。
   Get-FileHash .\CV-Scenario-Studio-M1.zip -Algorithm SHA256
2. 右键 ZIP，选择“全部解压”。请勿在压缩包内预览 HTML。断开网络。
3. 右键解压后的 CV-Scenario-Studio.html，选择“打开方式”中的 Edge 或 Chrome。
   可用 F11 全屏。无需安装程序、服务器、Node.js、管理员权限或更改安全策略。
   演练时两种浏览器各运行一次，并记录实际版本、声音和校验值。

二、一分钟演示
1. 初始为 Order A、单节三门、READY，所有车门关闭。
   可选单节两门、单节三门、两节三门（2+1）、两节四门（2+2）。车门从前到后编号。
   改变车型会保留订单并重新开始，重选同车型无变化。选择订单总会重启当前车型。
2. 选 Order C，点“轮椅 / Wheelchair”。SELECTED 只表示选中，尚无输出。
   按“下车”进入 ACTIVE。停车灯亮，蜂鸣器工作 1.5 秒，显示轮椅指示与司机提醒。
3. 按“2 门”开门。蜂鸣器停止且提醒消失，灯和指示保留。再次按下关门，提醒恢复，
   蜂鸣器重新计时。其他已安装的门独立操作，不改变这四项功能输出。
4. 拖动旋转、滚轮缩放，选“全车”或门号特写，可恢复镜头。图像点击不会开门。
   切换侧视 Side、俯视 Top 对照车辆。3D 不可用时会自动切到平面图，演示可以继续。
   展开信号 Signal / I/O、事件记录 Event Log 对照触发信号和时间顺序，最新事件在上。
5. “功能复位”保留选中类型、车门和历史，可再选方向。“演示复位”保留车型和订单，
   关闭全部车门、清除请求并重建记录。刷新回到未静音的初始默认演示。

三、切换与声音
普通乘客和优先区仅下车，轮椅和婴儿车可上车或下车。只能有一个活动请求。
切换乘客会停止原请求并保留车门，重选同类型不重复触发。可用 Tab、Enter、空格操作。
Order A 提供灯和蜂鸣器，B 增加乘客类型指示，C 还在 2 门关闭时显示司机提醒。
“静音”只影响播放。取消静音仅可恢复剩余时间内的蜂鸣。Blocked 表示播放受阻，
请按设备现有策略检查浏览器声音设置，可在蜂鸣器 ON 时静音再取消静音重试。
Available 只说明浏览器允许播放。请另行确认扬声器。遇到问题请记录浏览器、步骤及现象。

ENGLISH  |  Visualization only. The sample does not read, control or connect to a vehicle.
The page keeps no permanent history. Save results in a separate copy of REHEARSAL.md.

Open on Windows
1. Put the ZIP and its external .sha256 file together in an ordinary user folder.
   Run the PowerShell command above there. Compare the Hash with the first field in the
   checksum file, ignoring letter case. Stop and obtain a correct copy if they differ.
2. Use Extract All. Disconnect the network. Open the extracted CV-Scenario-Studio.html
   with Microsoft Edge or Google Chrome. Use F11 for full screen if useful. No installer,
   server, Node.js, administrator access or security policy change is needed.
   Rehearse in both browsers and record the actual versions, sound and SHA-256.

Present the example
1. Start in READY with Order A and three closed doors on the single-section bus.
   Choose a single-section bus (2 or 3 doors) or an articulated bus (2+1 or 2+2).
   Door numbers run from front to back. Changing layout restarts the same order.
   Selecting the same layout does nothing. Selecting any order restarts that layout.
2. Choose Order C and 轮椅 / Wheelchair. SELECTED has no output. Press 下车 (alight).
   ACTIVE turns on STOP, a 1.5-second buzzer, a wheelchair indication and a driver alert.
3. Press 2 门 to open Door 2. The buzzer and alert clear. STOP and the indication remain.
   Close it to restore the alert and start a fresh interval. Other doors are independent.
4. Drag to orbit, scroll to zoom, choose 全车 (whole bus), a door close-up or camera reset.
   Image clicks never operate a door. Side and Top work even if 3D automatically falls back.
   Expand Signal / I/O and Event Log to trace the inputs and changes, newest event first.
5. 功能复位 (Functional Reset) keeps the passenger, doors and history for another direction.
   演示复位 (Demo Reset) keeps the layout and order, closes every door and clears requests
   and prior history. Reload for the initial unmuted defaults.

Normal and Priority Area allow alighting only. Wheelchair and Stroller also allow 上车 (board).
Only one request can be active. Switching type cancels it and preserves doors. Reselecting
the same type does nothing. Use Tab, Enter and Space for keyboard operation.
A supplies STOP and buzzer. B adds the indication. C adds an alert while Door 2 is closed.
静音 (Mute) affects playback only. Unmute resumes only the remaining ON interval.
Blocked means playback failed. Check permitted browser audio settings. Mute and unmute
while ON to retry. Available reports browser playback. Confirm speaker sound separately.
Record the browser, steps and observations if anything fails.

Project and third-party license notices are embedded in the HTML under license-notices.
