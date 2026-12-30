import { useCallback, useEffect, useRef, useState } from 'react';
import { CustomerPayloadSizeError, type ObservationReply } from '@cv/core';
import { orderNumber, type StudioProject } from '@cv/project';
import { Icon } from '../Icons';
import { makeTrial, TrialFrame, type Trial } from './TrialFrame';
import { TrialFeedback } from './TrialFeedback';
import { TrialNotice, type Locate } from './TrialNotice';
import { channelName } from './labels';
import { FlowReview } from './FlowReview';
import './trial.css';

type Props = {
  p:StudioProject; version:number; selected:string; pending:boolean; previous:number | undefined;
  remember:(v:number)=>void; select:(id:string)=>void; locate:Locate; request:(id:string)=>void;
};
const runState = {
  running:'流程运行',paused:'已暂停',free:'自由操作',timeout:'等待超时',difference:'有差异',
  interval:'轮次间隔',done:'流程结束',fault:'运行异常',
};

export function TrialPanel({ p, version, selected, select, previous, remember, pending, locate, request }:Props) {
  const [trial, setTrial] = useState<Trial>();
  const [problem, error] = useState<string | { version:number }>('');
  const failure = typeof problem === 'string' || problem.version === version ? problem : '';
  const [reading, receive] = useState<ObservationReply>();
  const [building, wait] = useState(false);
  const nonce = useRef(0);
  const buzzer = p.devices.buzzer.id;
  const channels = p.devices.channels;
  const id = selected === buzzer || channels.some(d=>d.id===selected) ? selected :
    channels.find(d=>d.icon==='driver')?.id ?? channels[0]?.id ?? buzzer;
  const output = id === buzzer ? null : id;
  const current = !!trial && trial.version === version;
  const live = current && reading?.session === trial.session && reading.output === output ? reading : undefined;
  const stale = previous !== undefined && previous !== version;
  const stop = useCallback((message:typeof failure) => {
    nonce.current++;
    setTrial(undefined); receive(undefined); error(message); wait(false);
  },[]);
  useEffect(() => () => { nonce.current++; },[]);
  async function start() {
    stop('');
    wait(true);
    const attempt = nonce.current;
    try {
      const next = await makeTrial(p,version);
      if (nonce.current !== attempt) return;
      setTrial(next);
      wait(false);
    } catch(e) {
      if (nonce.current === attempt) stop(e instanceof CustomerPayloadSizeError ?
        '播放器数据超过 64,000,000 个编码字符。请减少已用图案的大小后重试。草稿仍在。' : {version});
    }
  }
  const accept = useCallback((value:ObservationReply) => {
    receive(value); remember(version);
  },[remember,version]);
  const status = building ? '正在生成' : current ? live ? '试演中' : '正在连接' :
    failure ? '试演不可用' : stale ? '试演已过期' : previous !== undefined ? '试演已关闭' : '尚未试演';
  return <>
    <div className="panel section-title trial-toolbar">
      <div className="row">
        <span data-testid="trial-state" className={'chip ' + (live ? 'okay' : stale || failure ? 'warning' : '')}>{status}</span>
        <strong>{orderNumber(p)}</strong>
        {live && <small>{runState[live.status]} · {live.data.power ? '试演电源开' : '试演电源关'}</small>}
      </div>
      <div className="row">
        {current && <button onClick={()=>stop('')}>关闭试演</button>}
        <button className="primary" disabled={building || pending} onClick={() => void start()}>
          <Icon name="play" />{current ? '重新试演' : '开始试演'}</button>
      </div>
    </div>
    {pending && <p className="order-issue">请先处理未应用输入。</p>}
    {failure && (typeof failure === 'string' ? <p role="alert" className="order-issue">{failure}</p> :
      <TrialNotice p={p} locate={locate} />)}
    {!!p.scenarios.selected.length && <FlowReview key={version} p={p} pending={pending} />}
    <div className="trial-layout">
      <section className="trial-sheet panel">
        <div className="section-title"><h2>正式播放器</h2>
          <small>试演不写回工程 · 切换工作台后关闭</small></div>
        {current ? <TrialFrame key={trial.session} trial={trial} output={output} receive={accept} stop={stop}
          ready={reading?.session === trial.session} /> :
          <div className="trial-start">
            <Icon name="play" size={32} />
            <h2>{stale ? '草稿已修改，请重新试演' : '从订单初态开始'}</h2>
            <p>先选择要反查的仪表或蜂鸣器。开始后，在播放器选择场景并按下按键特写，查看生效来源。</p>
            <p>仅载入当前已应用并核实的客户配置。无独立用例、工程备注或内部物料。</p>
          </div>}
      </section>
      <aside className="trial-watch panel">
        <div className="section-title"><h2>反馈反查</h2><small>D3</small></div>
        <div className="pane-body">
          <label>反馈设备<select aria-label="反馈设备" value={id} onChange={e => {
            if (e.target.value !== id) { select(e.target.value); receive(undefined); }
          }}>
            {channels.map(c=><option key={c.id} value={c.id}>{channelName(p,c.id)}</option>)}
            <option value={buzzer}>蜂鸣器</option>
          </select></label>
          <button className="output-link" data-device-id={id} aria-label={'查看设备 · ' + channelName(p,id)} onClick={()=>locate(id,true)}>
            查看设备 · {channelName(p,id)} ↗
          </button>
          <details key={id}><summary>查看工程标识</summary><code>{id}</code></details>
          <TrialFeedback request={request} p={p} id={id} live={live} locate={locate} />
        </div>
      </aside>
    </div>
  </>;
}
