CV Scenario Studio — Offline Interactive Prototype v3
=====================================================

完整解压 ZIP 后，双击 CV-Scenario-Studio.html，用 Edge 或 Chrome 打开。
无需安装、启动服务器或连接互联网。所有图片、图标、样式和脚本均已内嵌。

本次修改
1. ACTIVE 时也可直接点击左侧其他场景。切换会清除旧场景输出和声音，
   保留三扇门状态，新场景进入 SELECTED，必须明确按下上下客按钮才激活。
   重复点击当前场景不会重置当前请求。Functional Reset 仍可单独清除输出。
2. 右上角有 1 门、2 门、3 门独立开关；侧视图状态标签、俯视图标签、
   Signal / I/O 和事件记录使用同一组门状态。Demo Reset 关闭全部门。
3. 普通乘客、轮椅、婴儿车、优先区有各自颜色、轮廓和图标的上下客按钮。
   上客采用虚线边框，下客采用实线填色，且有文字标签，不只依赖颜色。

演示边界
- 沿用 Order C 的 Door 2-reactive 输出逻辑：1 门和 3 门是独立环境输入，
  当前示例不把它们绑定到蜂鸣器/司机提醒。两种上下客请求采用同一套输出
  规则，但输入方向、激活提示和事件记录会区分。
- 车辆原有栅格图片只提供 2 门开关状态；1、3 门用同步文字状态标签表示，
  不声称具有对应车门动画。
- 声音是短提示音，不是车辆持续蜂鸣仿真；静音不会改变逻辑输出状态。
- 这是沟通演示原型，不连接车辆，不适用于真实车辆操作。

验证状态
本版已提供可重复的交互处理函数测试和离线包检查。
浏览器安全策略阻止了代理打开本地 HTML，尚未完成浏览器视觉验收、真实
点击及 Windows Edge 离线实机验收。请勿将函数测试理解为浏览器测试。

建议人工验收
1. 初始 Wheelchair ACTIVE，直接点 Normal：输出应全 OFF，2 门仍 OPEN。
2. 点击下客：Normal 激活；再直接点 Stroller，确认旧输出立即清除。
3. 分别打开/关闭三扇门，检查状态标签、信号表和事件记录一致。
4. 对四种场景分别试按上客/下客；检查外观、方向文字和激活提示。
5. 2 门关闭时激活请求；切换场景或静音，确认上一声提示音被取消。
6. Demo Reset 后三门 CLOSED、无选择、所有输出 OFF，上下客按钮不可用。
7. 用 Tab/Enter/Space 操作各按钮，并在常用笔记本分辨率检查布局。

Open: extract the ZIP completely, then open CV-Scenario-Studio.html in Edge/Chrome.
No installation, network, or server required. Browser/visual acceptance is pending.
