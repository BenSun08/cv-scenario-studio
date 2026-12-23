# 2026-12-24 整体架构评审与验证基线

[产品与草图](../product/studio/PRD.md) · [技术总纲](../superpowers/specs/2026-12-24-studio-design.md) · [客户 PRD](../product/customer-demo/PRD.md)

**评审结论**　保留离线 Tauri 工程师端、共享 TypeScript 核心、预编译播放器和单文件 HTML。架构调整和八项补充设计已获认可。下列三个直接影响判定可信度的问题均在历史原型复现。文档已纳入修正约束，历史程序未修改，正式实现和目标机验收仍待进行。

## 已复现的高优先级问题

| 证据 | 实际现象与影响 | 正式验收要求 |
| --- | --- | --- |
| R1 · [A1 flows.js](../../prototype/customer-demo-a/flows.js) 第 65–68、92–94、147 行 | 故意有差异的第九条流程，首步预期不响，2 秒实际响一次。重试沿用活动请求，4 秒变成重复按键，结果为 ok，原始差异消失 | AR-02 从首步之前重试，仍应得到一次鸣响和同一差异。旧尝试保留，结果不得变绿 |
| R2 · [PoC 样例](../../prototype/export-poc/runtime.test.mjs) 与 [flows.js](../../prototype/export-poc/flows.js) 第 82–96、110 行 | 2 号门实际延时 3 秒，预期 5 秒。第 5 步 11.4 秒时实测 3 秒，立即重试显示 0 秒。已关闭中的门被沿用，计时起点失真 | AR-02 恢复门位置、队列及计时基准。相同输入每次实际仍为 3 秒，预期仍为 5 秒 |
| R3 · [A1 flows.js](../../prototype/customer-demo-a/flows.js) 第 210–214 行 | 预先安排 2 号门自动关门，5 秒按普通下车，5.8 秒重复。6.4 秒旧任务开始关门，全局方向比较误报 extra。鸣响批次与有效触发均仍为 1 | AR-01 保留自动关门事实，重复按键在 6.8 秒通过无新增响应检查。由本次按键引发的新动作或重计时仍要报差异 |

R3 的对照组去掉第二次按键，门仍于 6.4 秒关闭。去掉背景开门操作，重复按键于 6.8 秒通过。差异来自跨操作归因。R1 和 R2 的首次差异本身符合样例意图，缺陷发生在重试。

## 调整和八项补充

| 编号 | 评审发现与采用的约束 | 最小反证检查 |
| --- | --- | --- |
| AR-01 | [事件因果](../architecture/studio/runtime.md#ar-01-操作与因果)。时间接近不足以判断因果，关联命令、实例、父事件和定时任务 | R3 及同刻多输入，区分局部预期和全局禁令 |
| AR-02 | [快照与失效](../architecture/studio/runtime.md#ar-02-完整快照与重试)。默认步前恢复，配置变更从头重验 | R1、R2、早期观察迟报错、恢复后无旧任务 |
| AR-03 | [唯一写入权](../architecture/studio/model.md#ar-03-唯一写入权)。规则提出意图，领域模块执行，视图读取状态 | 同刻开门与清除只发生一次，切换视图不改变结果 |
| AR-04 | [独立反馈](../architecture/studio/model.md#r3-请求与独立反馈)。同一请求多通道，共享输出按需求合并 | 甲清除但乙仍需 STOP，甲的旧计时不熄灭乙 |
| AR-05 | [冻结候选](../architecture/studio/engineering.md#ar-05-从候选到交付原件)。先确定范围与依赖，再校验、确认和预览 | 排除一条坏流程仍保留公共设备，改延时后旧确认及旧回执无效 |
| AR-06 | [可靠保存](../architecture/studio/engineering.md#ar-06-可靠保存与恢复)。分离恢复、保存、导出与归档状态 | 写满、被锁、替换前中断、归档失败及并发外部修改 |
| AR-07 | [来源与待核实](../architecture/studio/model.md#ar-07-来源与待核实)。保留未知、未安装、已装关闭及参考来源 | 没有依据的传感器配置不能按默认存在放行 |
| AR-08 | [边界隔离](../architecture/studio/engineering.md#ar-08-输入和预览隔离)。工程数据、预览和桌面权限分开 | 超限包拒绝，特殊文本安全显示，预览无权读工程文件 |

### 冲突处理和范围收敛

- 工程可留未决草稿，交付只检查选定客户内容及全部可达依赖。响应差异可以明确确认，超时、未执行和结构错误不能确认放行。A1 第九条流程展示异常，保留其超时就不能作为正式交付通过。
- 客户场景、按钮、请求、背光和仪表通道分别建模。用稳定身份处理换车，按时间和因果处理运行。业务规则不直接控制门动画。客户确认继续与工程师确认交付相互独立。
- 工作台保留多个视图，编辑同一份配置。L3 保留路径和有限参数编辑，先不做通用可编程图。先做步骤恢复，后续再评估任意时间拖动。录制不生成验收结论。
- 先用四个共享包容纳逻辑职责。文件可靠性先于 SQLite 和共享目录。先支持设备与功能模板，组合模板、独立流程库、在线协作、插件市场和常驻服务均无当前建设承诺。
- 保留原件与迁移副本，避免长期携带所有旧内核。先整包离线替换，支持兼容资源包，增量程序升级后置。真实订单、Windows 策略和交付渠道都需要单独证据。

### 独立复核后的决定

产品负责人补充确认两项边界。允许仅交付自由操作，仍须检查完整依赖并单独验证静态无法判定的关键规则。断电保持由订单明确指定保留对象、时钟处理和再上电动作，未配置时仍用默认行为。两项分别扩展 TEST-012 和 TEST-008，沿用原八项架构编号。

产品负责人在文档复核后确认了产品与技术设计文档及两项计时规则。重复计时只续计仍在运行且允许重计的反馈。跳过超时步骤后的下一段固定间隔从跳过时刻起算。见[复核清单](../product/studio/PRD.md#文档复核清单)与下方 TEST-013、TEST-014。两项均为正式实现的验收条件，仍待实测。

## 本机证据及复现

macOS、Node 24.14.0。在仓库根目录运行以下命令。实验文件须与[原型来源](../../prototype/export-poc/README.md)一起保留。命令读取原型模块，不写出客户文件。

~~~sh
node --test prototype/export-poc/config.test.mjs prototype/export-poc/runtime.test.mjs
~~~

本次 4 项通过。原有用例涵盖无效配置、预期独立与字段剔除、资源及文本组装、双门首次延时差异。以下补充实验分别检验九条 A1 自动流程、R1、R3 及对照、R2。每次 tick 推进 0.01 秒是历史原型复现条件，正式核心无需采用这个步长。

<details>
<summary>展开可直接运行的 Node 复现命令</summary>

~~~sh
node --input-type=module <<'JS'
import {newSession, command, tick, flows} from './prototype/customer-demo-a/flows.js'
const run = (a,n) => { for(let i=0; i<n; i++) tick(a,0.01) }
for (const [choice,f] of flows.entries()) {
  const a = Object.assign(newSession(),{choice})
  command(a,'auto')
  run(a,9000)
  console.log(f.name,a.mode,a.fault,a.w.t,a.results.length)
  if (f.name==='diffDemo') {
    command(a,'retry')
    run(a,200)
    console.log('retry',a.results[0],a.w.toneBatches)
  }
}
for (const [door,repeat] of [[true,true],[true,false],[false,true]]) {
  const a = Object.assign(newSession(),{choice:flows.findIndex(f=>f.name==='stopDemo')})
  command(a,'guide')
  if(door) for(const cmd of ['enable','select:6','press:0','select:1']) command(a,cmd)
  run(a,500)
  command(a,'press:0')
  run(a,80)
  if(repeat) command(a,'press:0')
  run(a,60)
  console.log(door,repeat,a.w.t,a.fault,a.notice,a.w.doors[2].dir,a.w.toneBatches,a.w.activations)
  run(a,40)
  console.log(a.results[1])
}
const order={id:'TEST',language:'en',multi:false,service:true,sensors:[2],delay:3,expected:5}
const vehicle={layout:{sections:[{doors:[{x:1.14},{x:6.55}]}]}}
globalThis.document={getElementById:()=>({textContent:JSON.stringify({order,vehicle})})}
const p=await import('./prototype/export-poc/flows.js')
const a=p.newSession()
a.choice=p.flows.findIndex(f=>f.name==='enableDemo')
for(const cmd of ['auto','retry']) {
  p.command(a,cmd)
  for(let i=0;i<2000;i++) p.tick(a,0.01)
  console.log(cmd,a.index+1,a.w.t,a.fault,a.notice)
}
JS
~~~

</details>

前八条 A1 自动流程到达 done，第九条按设计停在 diff。到达结束态不证明所有边界正确。R1、R2、R3 输出见首表。下列历史样例的本机 SHA-256 均与既有 PoC 检查记录一致，证明比对时的样例身份。

| 样例 | SHA-256 |
| --- | --- |
| DEMO-A02 | `c7c2129553bece2a2b1e99b7e4836a1bc629556d0bb4fb83d284fa6ca3207b9d` |
| DEMO-B04 | `dbedc2b250ac331ff5f6f7524edf3802aa51bfa578420948f3ffc833237b728d` |
| CUSTOM-03 | `f2f4bb2015d86d762443aa29591c4de23558617d2769bfd9eb341526c8ec3dbd` |

[导出实验](../../prototype/export-poc/README.md)覆盖两种布局、有限配置和特定流程。[A1](../../prototype/customer-demo-a/README.md)说明已确认的展示体验。两者都没有证明正式工程师端可在公司运行。比较草图用于操作讨论，选择项和实际代码能力以各自版本为界。

### 草图归档检查

在本机 macOS 上用离线 Chrome 从[目录](../product/studio/sketches/index.html)进入全部 10 页。切换各方案，添加与布置页打开清单。未发现外网请求、页面脚本异常或图片加载失败。交付页载入异常样例，补防夹和英文名称，确认保留 3 秒与 5 秒的差异。下载的 CV-2501.html 通过页面逐字节比对，单独复制后离线打开并切换中文。草图内嵌的原始播放器与上表 DEMO-B04 完全一致，生成的 CV-2501 已换入草图订单数据。

检查限于这些路径。原型页面彼此独立，不能据此认定可在十个页面间传递同一工程，或已经实现完整的 VAL3、归档与权限隔离。

## 技术风险与通过条件

编号沿用评审，01–08 为 P0，09 为 P1。均为**正式系统待验证**。任一高风险验证失败时先定位所属层和输入，保留失败证据，再决定是否调整相关技术选择。

| 风险 | 通过条件 | 未通过时优先复核 |
| --- | --- | --- |
| P0-01 Windows 绿色版 | 目标普通账户断网解压轻量或完整包，无安装与提权，冷启动、中文路径存取、预览、导出、升级回退均可用 | WebView2 前置、固定版加载和权限、公司执行策略。无法满足时重评桌面载体 |
| P0-02 同核一致 | 同一输入实时、倍速、快进、单步、批量及独立文件产生同序业务事实和判定 | 固定时钟、同刻优先级、帧依赖 |
| P0-03 共享反馈 | 并发、多通道、残余反馈、重复、蜂鸣排队与强制清除均符合独立预期 | 请求组、反馈实例和合并层 |
| P0-04 门控 | 三来源、记忆、接管、双保持、运动中反向与断电均可解释，未配防夹没有自动路径 | 权限条件、状态机与任务作废 |
| P0-05 快照和验证 | R1–R3 及交叠观察全部达到正式要求，重试无旧任务或多计分 | 完整快照、时间基准、因果和分支失效 |
| P0-06 真实导出 | 运行时离线组装含实际模型、图像、声音和双语的 HTML，单独复制可用，预览和原件一致，排除数据不可见且未内嵌 | 裁剪依赖、资源体积、隔离和预览身份 |
| P0-07 文件兼容 | 跨机换单、异常保存恢复、迁移失败与回退、原件找回、导入拒绝均保全原件 | 文件事务、版本链、索引依赖 |
| P0-08 布局 | 两门、两种三门、铰接四门在 3D、两种平面投影、特写及 WebGL 回退下选择同一设备 | 区段、局部锚点、遮挡和映射 |
| P1-09 规模 | 记录各档订单打开、编辑、批验、预览、写出、首屏、峰值内存和体积，再按目标机确定预算 | 分解资源解码、渲染、规则、事件记录和序列化成本 |

**规模建议起点**　小、中、大合成数据分别取设备 30 / 100 / 500，规则 50 / 300 / 2000，流程 10 / 50 / 200，每条步骤 10 / 50 / 200，资源 2 / 10 / 50 MB。分项增长和组合压力分别记录。没有现成性能测量或承诺上限。目标 Windows 版本、WebView2 现状、显卡、实际传输限制、音频设备和首批特殊车型均需另证。

## 回归场景目录

建议综合样例 DEMO-ARCH-001 使用单节三门，含上下客、组合键、同一请求多仪表、共享司机 STOP、2 号门记忆、婴儿车保持、防夹、三来源和双语。单项故障用可控变体，布局另建样例。预期由工程师独立填写，保留输入轨迹、前置状态、事件、逐项期望与实际、版本、环境及产物摘要。

| 编号 | 输入与独立判据 |
| --- | --- |
| TEST-001 | 单节两门，门关按普通下车再开门清除，门开重复不延长 1.3 秒 |
| TEST-002 | 单节三门，两个请求共用 STOP，清除其中一个仍亮 |
| TEST-003 | 铰接四门，前后厢独立请求，变为单节后提示引用失效 |
| TEST-004 | S05、S13 共用组合键，触发同一请求和两个仪表通道，切场景不重发 |
| TEST-005 | 不记忆和记忆 8 秒并列，分别在期限前、届满、手动开门后开启使能 |
| TEST-006 | 两门各计时 5 秒，一门同时有两项保持，最后解除后重新等待 5 秒 |
| TEST-007 | 手动全开再自助，比较保留原来源与允许接管，防夹重开保留正确策略 |
| TEST-008 | 运动及反馈中断电，检查默认停位和旧任务取消。对照[保留、冻结、到期及再上电动作](../architecture/studio/runtime.md#订单断电保持)，清除后不得复活 |
| TEST-009 | 0.8 秒重按与 1.3 秒灯光重叠，加入独立门动作、重计时、重试和暂停 |
| TEST-010 | 打开旧工程，比较迁移前后，模拟写入失败，核对旧 HTML 原件可取回 |
| TEST-011 | 空目录离线双语，切换期间历史和值保持，无 WebGL 仍可完成门控，实际试听另记 |
| TEST-012 | 十条流程选八条，剔除超时与未执行，确认两条差异，变更后旧确认失效。另测[零流程交付](../product/studio/delivery.md#仅交付自由操作)，关键规则缺证据时阻断，补齐后自由操作仍完整 |
| TEST-013 | [仅重新计时](../product/customer-demo/requests.md#验收示例)。同一请求仍有效，铃铛亮 1 秒、STOP 亮 3 秒。第 2 秒重复按键，铃铛保持灭，不再次鸣响，STOP 从首次按键起连续亮到第 5 秒。无重复时第 3 秒灭 |
| TEST-014 | [跳过等待超时的步骤](../product/customer-demo/demonstrations.md#验收示例)。演示第 8 秒超时，暂停讲解 10 秒后跳过。下一步间隔 0.8 秒，只在演示第 8.8 秒执行一次。原步骤仍为超时，未补发操作 |

三个原型反例是技术设计的输入。通过正式验收需对新实现重新运行并留证，不能把本页当作 Windows 演练记录、实施批准或放行单。
