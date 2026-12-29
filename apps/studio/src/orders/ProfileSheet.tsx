import { useState } from 'react';
import {
  configureProfile, deviceProfile, impactOf, publicFace, type DeviceProfile, type IconData, type StudioProject,
} from '@cv/project';
import { DeviceFace } from '@cv/visuals';
import { readGraphic } from './graphic';
import { Sheet } from './OrderControls';
import { objectName } from './labels';
import type { Proposal } from './ImpactSheet';

type Appearance = NonNullable<DeviceProfile['face']>;
const basic: Appearance = { shape: 'round', color: '#126797', finish: 'raised', pattern: 'symbol', asset: null };

export function ProfileSheet({ p, id, offer, close }: {
  p: StudioProject; id: string; close: () => void; offer: (v: Proposal) => void;
}) {
  const saved = deviceProfile(p,id);
  const [data, set] = useState(saved);
  const [error, setError] = useState('');
  const [busy, wait] = useState(false);
  const [custom, setImage] = useState<IconData>();
  const button = p.devices.buttons.find(b => b.id === id);
  const face = data.face ?? basic;
  const edit = (change: Partial<Appearance>) => set(old =>
    ({ ...old, face: { ...old.face ?? basic, ...change } }));
  const confirm = () => {
    try {
      const next = configureProfile(p,id,{ ...data, material: data.material.trim() || '未填写' },face.asset === custom?.id ? custom : undefined);
      offer({ title: '更新设备属性 · ' + objectName(p,id), next, rows: impactOf(p,[id]) });
      close();
    } catch (e) { setError(String(e).slice(0,200)); }
  };
  async function load(file: File) {
    wait(true); setError('');
    try {
      const result = await readGraphic(file);
      setImage(result);
      edit({ pattern: 'custom', asset: result.id });
    } catch (e) { setError('无法导入 PNG · ' + String(e).slice(0,160)); }
    finally { wait(false); }
  }
  const image = custom ?? p.assets.icons?.find(i => i.id === saved.face?.asset);
  return <Sheet title="外观与工程属性" onClose={close}>
    {button && <div className="profile-editor">
      <div className="physical-preview">
        <DeviceFace face={publicFace(face, image ? [image] : [])!} symbol={button.symbol} />
        <small>{data.face ? '自定义外观' : '沿用标准外观'}</small>
      </div>
      <div className="device-fields">
        <label>按键形状<select aria-label="按键形状" value={face.shape} onChange={e => edit({ shape: e.target.value as Appearance['shape'] })}>
          <option value="round">圆形</option><option value="square">圆角方形</option><option value="wide">横向长键</option>
        </select></label>
        <label>表面样式<select aria-label="表面样式" value={face.finish} onChange={e => edit({ finish: e.target.value as Appearance['finish'] })}>
          <option value="raised">凸起</option><option value="matte">哑光</option><option value="steel">拉丝金属</option>
        </select></label>
        <label>按键图案<select aria-label="按键图案" value={face.pattern} onChange={e =>
          edit({ pattern: e.target.value as Appearance['pattern'], asset: e.target.value === 'custom' ? image!.id : null })}>
          <option value="symbol">功能标志</option><option value="ring">环线</option><option value="stripe">条纹</option>
          {image && <option value="custom">自定义图案</option>}
        </select></label>
        <label>按键颜色<input aria-label="按键颜色" type="color" value={face.color} onChange={e => edit({ color: e.target.value })} /></label>
        <label className="full">导入 PNG 图案<input type="file" accept="image/png" aria-label="导入 PNG 图案" disabled={busy}
          onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ''; }} />
          <small>仅限有权使用的图案。最大 2 MiB、2048 × 2048，保存最长边 256 像素。</small></label>
        <button disabled={busy} onClick={() => { set({ ...data, face: null }); setImage(undefined); setError(''); }}>恢复标准外观</button>
      </div>
    </div>}
    <div className="device-fields">
      <h2 className="full">仅供工程内部使用</h2>
      <label>设备型号<input aria-label="设备型号" maxLength={256} value={data.model} onChange={e => set({ ...data, model: e.target.value })} /></label>
      <label>物料号<input aria-label="物料号" placeholder="未填写" maxLength={1024} value={data.material === '未填写' ? '' : data.material} onChange={e =>
        set({ ...data, material: e.target.value })} /></label>
      <label className="full">设备工程备注<textarea aria-label="设备工程备注" maxLength={1024} rows={2} value={data.note}
        onChange={e => set({ ...data, note: e.target.value })} /></label>
    </div>
    {error && <p className="order-issue" role="alert">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" onClick={confirm} disabled={busy}>核对属性</button></div>
  </Sheet>;
}
