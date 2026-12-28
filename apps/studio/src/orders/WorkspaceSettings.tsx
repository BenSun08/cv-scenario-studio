import { useState } from 'react';
import { desktop } from '../native';
import { configure, folder, resources, type Folder } from './storage';
import { Icon } from '../Icons';

export function WorkspaceSettings({ current, changed, close }: {
  current: Folder | null; changed: (value: Folder) => void; close: () => void;
}) {
  const [exports, setExports] = useState(current?.settings.exports ?? 'exports');
  const [archive, setArchive] = useState(current?.settings.archive ?? 'archive');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function update(choose: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const selected = choose ? await folder(true) : await configure(current!.id, exports, archive);
      if (selected) changed(selected);
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  }
  return <section className="order-settings panel">
    <div className="section-title">
      <h1>工作空间与诊断</h1><button onClick={close} disabled={busy}>返回订单库</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {desktop ? <>
      <div className="section-title"><strong>{current?.root ?? '请选择可写目录'}</strong>
        <button disabled={busy} onClick={() => void update(true)}><Icon name="open" />切换工作区</button></div>
      <p>搬迁时先关闭程序，复制整个工作区，再选择新目录。程序与工程应分开存放。</p>
      <dl><dt>人工保存</dt><dd>orders</dd><dt>上版备份</dt><dd>backups</dd>
        <dt>自动恢复</dt><dd>recovery</dd><dt>交换副本</dt><dd>exchange</dd></dl>
      <label>默认导出子目录<input value={exports} onChange={e => setExports(e.target.value)} /></label>
      <label>默认归档子目录<input value={archive} onChange={e => setArchive(e.target.value)} /></label>
      <p>仅更改默认位置，原目录文件不会移动。目录名可使用中文、字母、数字、空格、横线和下划线。</p>
      <button className="primary" disabled={busy || !current} onClick={() => void update(false)}>保存目录设置</button>
    </> : <p>浏览器使用本次打开的文件。保存时下载工程副本。工作区、自动恢复和上版备份请使用桌面版。</p>}
    <h2>本机兼容性</h2>
    <p>工程读取 3、4 · 保存 4 · 车型与资源 fleet3.1 · 仿真 sim3.1 · 播放器 player3.1</p>
    <details><summary>检查标准资源 · {resources.length} 项</summary>
      {resources.map(r => <p key={r.id}>{r.id} · {r.version} · {r.bytes} B<br /><code>{r.sha256}</code></p>)}
    </details>
  </section>;
}
