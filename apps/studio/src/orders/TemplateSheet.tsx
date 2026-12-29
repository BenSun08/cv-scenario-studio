import { useMemo, useState } from 'react';
import {
  applyTemplate, compareTemplate, impactOf, publicFace, templateVersions,
  type DeviceProfile, type StudioProject,
} from '@cv/project';
import { DeviceFace } from '@cv/visuals';
import { resources } from './storage';
import { Sheet } from './OrderControls';
import type { Proposal } from './ImpactSheet';

type Values = Pick<DeviceProfile,'model'|'material'|'face'>;
const shape = { round:'圆形', square:'圆角方形', wide:'横向长键' };
const pattern = { symbol:'功能标志', ring:'环线', stripe:'条纹', custom:'自定义图案' };
const finish = { matte:'哑光', steel:'拉丝金属', raised:'凸起' };
const fields: [string,(v: Values) => string][] = [
  ['型号', v => v.model || '未填写'], ['物料号', v => v.material],
  ['按键形状', v => v.face ? shape[v.face.shape] : '标准'],
  ['表面', v => v.face ? finish[v.face.finish] : '标准'],
  ['图案', v => v.face ? pattern[v.face.pattern] : '标准'],
  ['颜色', v => v.face?.color ?? '标准'],
];

export function TemplateSheet({ p, id, close, offer }: {
  p: StudioProject; id: string; close: () => void; offer: (v: Proposal) => void;
}) {
  const active = p.studio.profiles?.find(r=>r.owner === id)?.template;
  const [version, set] = useState<string>(templateVersions.find(v => v === active?.version) ?? templateVersions[0]);
  const [error, setError] = useState('');
  const data = useMemo(() => {
    try { return compareTemplate(p,id,version,resources); }
    catch (e) { return String(e).slice(0,210); }
  }, [p,id,version]);
  if (typeof data === 'string') return <Sheet title="单设备模板" onClose={close}><p role="alert">{data}</p></Sheet>;
  const { previous, current, next } = data;
  const button = p.devices.buttons.find(b=>b.id === id);
  const face = publicFace(next.values.face,p.assets.icons);
  const old = publicFace(current.face,p.assets.icons);
  const rows = fields.slice(0,button ? fields.length : 2);
  const changed = previous?.version !== next.version || rows.some(([,value]) => value(current) !== value(next.values));
  function submit() {
    if (typeof data === 'string') return;
    try {
      const candidate = applyTemplate(p,data,resources);
      offer({ title: '应用单设备模板 · ' + next.code + ' · ' + version, next:candidate, rows:impactOf(p,[id]) });
      close();
    } catch (e) { setError(String(e).slice(0,240)); }
  }
  return <Sheet title="单设备模板" onClose={close}>
    <div className="row">
      <div className="grow"><h2>{next.code}</h2><small>合成设备库 · {next.catalog}</small></div>
      <label>模板版本<select aria-label="模板版本" value={version} onChange={e=>{ setError(''); set(e.target.value); }}>
        {templateVersions.map(v=><option key={v}>{v}</option>)}
      </select></label>
    </div>
    <p>仅更新此设备的外观、型号与物料号。保留工程备注、安装点、数量、身份、规则和订单初态。</p>
    <table className="template-values">
      <thead><tr><th>属性</th><th>原模板 {previous?.version}</th><th>当前配置</th><th>拟应用 {next.version}</th></tr></thead>
      <tbody>
        {button && face && <tr><th>预览</th><td>—</td>
          <td>{old ? <DeviceFace face={old} symbol={button.symbol} /> : '标准'}</td>
          <td><DeviceFace face={face} symbol={button.symbol} /></td></tr>}
        {rows.map(([label,value]) => <tr key={label}>
          <th>{label}</th><td>{previous ? value(previous.values) : '—'}</td><td>{value(current)}</td>
          <td data-change={value(current) !== value(next.values)}>{value(next.values)}</td>
        </tr>)}
      </tbody>
    </table>
    <div className="template-requirements">
      <small>所需能力　{next.required.join(' · ')}</small>
      {next.resources.map(r => <small key={r.id}>固定资源　{r.id} · {r.version} · {r.bytes} B<br/>SHA-256　{r.sha256}</small>)}
    </div>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions">
      {!changed && <small>与已应用版本一致</small>}
      <button onClick={close}>取消</button>
      <button className="primary" disabled={!changed} onClick={submit}>核对模板变更</button>
    </div>
  </Sheet>;
}
