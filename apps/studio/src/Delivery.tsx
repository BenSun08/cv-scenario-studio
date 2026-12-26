import { useEffect, useRef, useState } from 'react';
import {
  allowed, digest, freeze, matchesReady, measure, sameBytes, type Candidate,
  type Project, type Reasons, type Receipt,
} from '@cv/project';
import { Icon } from './Icons';
import { desktop } from './native';
import { writeExport } from './workspace';
import './delivery.css';

declare const __CV_TEMPLATE__: string;
const template = () => new TextDecoder('utf-8', { fatal: true }).decode(
  Uint8Array.from(atob(__CV_TEMPLATE__), c => c.charCodeAt(0)));

type Props = { project: Project; dismiss: () => void };
export function Delivery({ project, dismiss }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [candidate, setCandidate] = useState<Candidate>();
  const [error, setError] = useState('');
  const [session, setSession] = useState(() => crypto.randomUUID());
  const [writing, setWriting] = useState(false);
  const [expand, setExpand] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    freeze(project, template()).then(value => { if (live) setCandidate(value); },
      e => { if (live) setError('无法生成候选文件。' + String(e).slice(0, 160)); });
    return () => { live = false; };
  }, [project]);

  return <dialog ref={dialog} aria-label="预览与导出" className={'delivery' + (expand ? ' expand' : '')}
    onClose={dismiss} onCancel={e => { if (writing) e.preventDefault(); }}>
    <div className="section-title">
      <h2><Icon name="view" /> 客户预览</h2>
      <small>{project.order.id}</small>
      <div className="row">
        <button disabled={writing || !candidate} onClick={() => setSession(crypto.randomUUID())}><Icon name="retry" /> 重新预览</button>
        <button onClick={() => setExpand(!expand)}>{expand ? '显示检查' : '放大预览'}</button>
        <button aria-label="关闭预览" disabled={writing} onClick={dismiss}><Icon name="close" /></button>
      </div>
    </div>
    {error ? <div className="error" role="alert">{error}</div> : candidate ?
      <Preview key={session} project={project} candidate={candidate} session={session}
        writing={writing} setWriting={setWriting} /> : <p className="inset" role="status">正在生成并核对客户文件…</p>}
  </dialog>;
}

type SessionProps = {
  project: Project; candidate: Candidate; session: string;
  writing: boolean; setWriting: (busy: boolean) => void;
};

function Preview({ project, candidate, session, writing, setWriting }: SessionProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useRef(true);
  const loads = useRef(0);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [reasons, setReasons] = useState<Reasons>({});
  const [accepted, setAccepted] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const [verified, setVerified] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const selection = useRef(0);
  const confirmed = Object.fromEntries(Object.entries(reasons).filter(([id]) => accepted[id]));
  const ready = allowed(candidate, receipt, session, confirmed);
  const { challenge, html } = candidate;

  function invalidate(message: string) {
    live.current = false;
    selection.current++;
    setVerified(false);
    setResult('');
    setReceipt(null);
    setError(message);
  }

  useEffect(() => {
    const target = frame.current!.contentWindow!;
    function send() {
      if (live.current && loads.current === 1) target.postMessage({ ...challenge, session, type: 'cv-load-v1' }, '*');
    }
    function receive(event: MessageEvent) {
      if (!live.current || loads.current !== 1 || !matchesReady(candidate, { id: session, source: target }, event)) return;
      clearInterval(interval);
      clearTimeout(timeout);
      setReceipt({ ...challenge, session });
    }
    const interval = window.setInterval(send, 125);
    const timeout = window.setTimeout(() => {
      clearInterval(interval);
      invalidate('未收到有效回执，请重新预览。');
    }, 15000);
    window.addEventListener('message', receive);
    send();
    return () => {
      live.current = false;
      window.removeEventListener('message', receive);
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [candidate, session, challenge]);

  async function save() {
    if (!receipt || !ready || !live.current || writing) return;
    selection.current++;
    setWriting(true);
    setError('');
    setVerified(false);
    setResult('');
    try {
      const status = await writeExport(project, candidate, receipt, session, confirmed, () => live.current);
      if (!live.current) return;
      setResult(status);
      setVerified(desktop);
    } catch (e) {
      setError('无法导出。' + String(e).slice(0, 200));
    } finally { setWriting(false); }
  }

  async function verify(input: File) {
    const attempt = ++selection.current;
    const current = () => live.current && selection.current === attempt;
    setError('');
    setVerified(false);
    try {
      const expected = new TextEncoder().encode(html);
      if (input.size === expected.length) {
        const data = new Uint8Array(await input.arrayBuffer());
        if (!current()) return;
        if (await digest(data) === challenge.digest && sameBytes(expected, data)) {
          if (current()) setVerified(true);
          return;
        }
      }
      if (current()) setError('文件与本次预览不一致，请核对所选下载件。');
    } catch {
      if (current()) setError('回读失败，请再次选择文件。');
    }
  }

  return <div className="delivery-layout">
    <iframe ref={frame} title="客户文件预览" sandbox="allow-scripts" referrerPolicy="no-referrer"
      srcDoc={html} onLoad={() => { if (++loads.current > 1) invalidate('预览页面已变更，请重新预览。'); }} />
    <aside>
      <div className="section-title">
        <h2>导出检查</h2>
        <span role="status" className={'chip' + (receipt ? ' okay' : '')}>
          {receipt ? '预览已就绪' : live.current ? '等待回执' : '预览失效'}</span>
      </div>
      <div className="checks">
        <p>仅包含选中流程和自由操作所需配置。内部记录单独保留。</p>
        {candidate.checks.map(({ kind, row, entry }) => {
          const { expected, actual } = measure(row, kind);
          const mismatch = row.result === 'difference';
          return <section key={entry}>
            <div className="check-title">
              <strong>{kind === 'delay' ? '车外关门延时' : '首次请求鸣响'}</strong>
              <span className={'chip ' + (mismatch ? 'warning' : 'okay')}>{mismatch ? '存在差异' : '通过'}</span>
            </div>
            <div className="compare-row">预期 {expected} <span>实际 {actual}</span></div>
            {mismatch && <>
              <label>保留原因
                <textarea rows={2} maxLength={200} value={reasons[entry] ?? ''} disabled={writing}
                  onChange={e => setReasons({ ...reasons, [entry]: e.target.value })} />
              </label>
              <label className="agreement">
                <input type="checkbox" checked={!!accepted[entry]} disabled={writing}
                  onChange={e => setAccepted({ ...accepted, [entry]: e.target.checked })} />确认保留差异
              </label>
            </>}
          </section>;
        })}
        <section>
          <strong>HTML · {(new Blob([html]).size / 1000000).toFixed(2)} MB · SHA-256</strong>
          <code>{challenge.digest}</code>
        </section>
        <button className="primary" disabled={!ready || writing} onClick={save}>
          <Icon name="download" />{writing ? '保存中…' : '导出独立 HTML'}
        </button>
        {result && <p role="status">{result}</p>}
        {result && !desktop && <>
          <button className="readback" onClick={() => file.current?.click()}>核对下载文件</button>
          <input ref={file} hidden type="file" accept=".html" onChange={e => {
            const selected = e.target.files?.[0];
            if (selected) void verify(selected);
            e.target.value = '';
          }} />
        </>}
        {verified && <strong className="match" role="status">回读一致</strong>}
        {error && <div role="alert" className="error">{error}</div>}
      </div>
    </aside>
  </div>;
}
