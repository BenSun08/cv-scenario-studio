import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Project } from '@cv/project';
import { desktop, probeWorkspace } from './native';
import { Workspace } from './workspace';
import { Editor } from './Editor';
import { Icon } from './Icons';
import './studio.css';
import { OrderApp } from './orders/OrderApp';

declare global { interface Window { readonly __CV_M2__?: boolean } }

declare const __CV_NOTICES__: string;

function Studio() {
  const notices = useRef<HTMLDialogElement>(null);
  const [workspace] = useState(() => new Workspace());
  const [current, setCurrent] = useState<Project | null>(null);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [probe, setProbe] = useState('');
  const [generation, setGeneration] = useState(0);
  const picker = useRef<HTMLInputElement>(null);

  async function run(title: string, action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await action();
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(title + '。' + message.slice(0, 200));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function open(file?: File) {
    return run('无法打开工程，原件已保留', async () => {
      const project = file ? await workspace.importFile(file) : await workspace.open();
      setCurrent(project);
      setGeneration(n => n + 1);
      setStatus(file ? '已打开工程副本' : '');
    });
  }
  function save(project: Project) {
    return run('保存失败，请先核对工作区和备份', async () => {
      await workspace.save(project);
      setStatus(desktop ? '保存成功 · 已回读验证' : '已生成工程副本 · 请在下载中确认文件');
    });
  }
  function close() {
    setCurrent(null);
    setStatus('');
    setError('');
  }
  function check() {
    return run('工作区检查失败', async () => {
      setProbe(await probeWorkspace());
      setStatus('工作区权限校验通过');
    });
  }
  useEffect(() => { void open(); }, []);

  return <div className="studio">
    <header className="mast">
      <div className="row">
        <svg width="29" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M16 2l13 7.5v13L16 30 3 22.5v-13zM3 9.5l13 7.4 13-7.4M16 17v13M9 6l13 7.5v5" />
        </svg>
        <strong>CV Scenario Studio</strong><span>配置工作台</span>
      </div>
      <div className="row">
        <button onClick={() => notices.current?.showModal()}>资源许可</button>
        {desktop && <button onClick={check} disabled={busy}>检查工作区</button>}
        <span className="connection">{desktop ? '本地工作区' : '离线浏览器版'}</span>
        <span className="edition">M2</span>
      </div>
    </header>
    <dialog ref={notices} className="notices panel" aria-label="资源许可">
      <div className="section-title">
        <h2>资源许可</h2>
        <button onClick={() => notices.current?.close()}>关闭</button>
      </div>
      <pre>{__CV_NOTICES__}</pre>
    </dialog>
    <main>
      <input hidden type="file" accept=".cvproj" ref={picker} onChange={e => {
        const file = e.currentTarget.files?.[0];
        if (file) void open(file);
        e.currentTarget.value = '';
      }} />
      {error && <div role="alert" className="error">{error}<button aria-label="关闭提示" onClick={() => setError('')}><Icon name="close" /></button></div>}
      {current ? <Editor key={generation} initial={current} save={save} close={close} busy={busy}
        open={() => picker.current?.click()} /> :
        <section className="empty panel">
          <Icon name="file" size={35} />
          <h1>{busy ? '正在校验工程…' : '工程已关闭'}</h1>
          {!busy && <>
            <p>DEMO-ARCH-001 · 单节三门合成样例</p>
            <button className="primary" onClick={() => void open()}>重新打开</button>
            {!desktop && <button onClick={() => picker.current?.click()}>打开副本</button>}
          </>}
        </section>}
    </main>
    <footer>
      <span>合成订单 · 仅供离线验证</span>
      <span role="status">{busy ? '校验中…' : status}</span>
      <span>{probe || (desktop ? 'DEMO-ARCH-001.cvproj' : '浏览器刷新后需重新打开下载件')}</span>
    </footer>
  </div>;
}

document.addEventListener('DOMContentLoaded', () => {
  const orders = desktop ? !window.__CV_M2__ : /^#m[456]$/.test(location.hash) || /\/Studio-M[456]\.html$/i.test(location.pathname);
  createRoot(document.querySelector('#root')!).render(orders ? <OrderApp /> : <Studio />);
});
