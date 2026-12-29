import { useState } from 'react';
import { type StudioProject, type Impact } from '@cv/project';
import { Sheet } from './OrderControls';

export type Proposal = { title: string; next: StudioProject; rows: Impact[]; finish?: () => void };
const kinds: Record<string,string> = {
  MountZone: '安装点', Button: '按钮设备', Obstruction: '防夹设备', Switch: '开关设备', Channel: '仪表通道',
  Buzzer: '蜂鸣器', Step: '步骤', Rule: '规则', DoorPolicy: '门策略', InputBinding: '输入关联', Scene: '场景',
  PowerPolicy: '断电策略', Expectation: '预期', VerificationCase: '验证用例', Text: '文案', Flow: '流程',
  RequestGroup: '请求组', Vehicle: '车辆', Door: '门口', Leaf: '门扇', Project: '工程', Order: '订单',
  Section: '车厢', Selection: '选择范围', FeedbackBinding: '灯光关联', SoundBinding: '声音关联',
};

export function ImpactList({ rows }: { rows: Impact[] }) {
  const [filter, set] = useState('');
  const found = rows.filter(r => [r.label, r.id, r.via, r.path, kinds[r.kind] ?? r.kind].join(' ').includes(filter.trim()));
  return <>
    <label>筛选影响清单<input type="search" value={filter} onChange={e => set(e.target.value)} placeholder="类型、名称、身份或路径" /></label>
    <div className="impact-list">{found.map(r => <div key={r.id}>
      <strong>{kinds[r.kind] ?? r.kind}</strong>
      <span>{r.label}{r.label !== r.id && ' · ' + r.id}<small>经 {r.via} · {r.path}</small></span>
    </div>)}</div>
  </>;
}

export function ImpactSheet({ proposal: { title, next, rows }, accept, close }: {
  proposal: Proposal; accept: () => void; close: () => void;
}) {
  const gaps = next.sources.pending;
  return <Sheet title="变更影响" onClose={close}>
    <div className="reference-intro">
      <h2>{title}</h2>
      <p>涉及 {rows.length} 项关联对象。请逐项检查，受影响的配置需复核，原流程预期和独立用例保留。</p>
      <p>确认后可一次撤销。未决引用可随草稿保存，修复前不能试演。</p>
    </div>
    {!!gaps.length && <details className="order-issue" open>
      <summary>变更后仍有 {gaps.length} 项未决引用</summary>
      <div className="impact-issues">{gaps.map(g => <p key={g.owner + g.field}>{g.owner}{g.field} → {g.target}</p>)}</div>
    </details>}
    <ImpactList rows={rows} />
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" onClick={accept}>确认变更</button></div>
  </Sheet>;
}
