import { useMemo } from 'react';
import type { ObservationReply } from '@cv/core';
import { feedbackPaths, type StudioProject } from '@cv/project';
import { objectName } from './labels';

const state = { lamp:'灯光需求',sounding:'发声中',gap:'音间隔',queued:'排队中',retained:'断电保留' };
const onClosing = { finish:'开始关门后继续计时', release:'开始关门时清除', 'next-opening':'开始关门后等下一次开门' };
const reason = {
  opening:'开始开门', opened:'门已全开', closing:'开始关门', power:'断电', clear:'手动清除',
  elapsed:'计时结束', rule:'规则解除', manual:'手动接管', permission:'条件不满足',
  executed:'已执行', replaced:'新声音接管', quiet:'声音停止', withdraw:'需求撤回',
};
type Feedback = ReturnType<typeof feedbackPaths>[number];
type Props = {
  p: StudioProject; id:string; live:ObservationReply | undefined;
  locate:(id:string,device:boolean)=>void; request:(id:string)=>void;
};

function clearing(p:StudioProject, g:Feedback['group']) {
  const names = g.clear.map(key=> {
    const at = p.vehicle.doors.findIndex(d=>d.id === key);
    return at === -1 ? '门区待关联' : (at + 1) + ' 号门';
  });
  return names.length ? names.join('、') + (g.at === 'opening' ? ' · 开始开门清除' : ' · 完全打开清除') :
    g.operate ? '执行开门后结束' : '手动清除或规则解除';
}

export function TrialFeedback({ p, id, live, locate, request }:Props) {
  const paths = useMemo(()=>feedbackPaths(p,id),[p,id]);
  const data = live?.data;
  const sound = id === p.devices.buzzer.id;
  const label = (key:string) => p.rules.groups.find(g=>g.id === key)?.name.zh ?? objectName(p,key);
  const button = (key:string) => p.devices.buttons.find(b=>b.id === key)?.name.zh ?? objectName(p,key);
  return <>
    <section className="active-feedback">
      <div className="row"><h3 className="grow">试演 · 生效来源</h3>
        {data && <strong className={data.active ? 'chip okay' : 'chip'}>
          {sound ? data.active ? '逻辑发声' : '静音' : data.active ? '点亮' : '熄灭'}
        </strong>}</div>
      <div data-testid="current-demands">
        {!data ? <p>等待本次试演的回执</p> : !data.rows.length ? <p>当前无生效来源</p> :
          data.rows.map((row,i) => {
            const link = paths.find(path=>path.group.id === row.group);
            const title = `${label(row.group)} · #${row.instance}`;
            return <article key={i} aria-label={title}>
              <strong>{title}</strong>
              <span>{row.buttons.length ? '触发　' + row.buttons.map(button).join('、') : '无直接按键输入'}</span>
              {row.participants.some(id=>!row.buttons.includes(id)) &&
                <small>同组已按　{row.participants.map(button).join('、')}</small>}
              {!!row.rules.length && <small>生效规则　{row.rules.map(key => objectName(p,key)).join('、')}</small>}
              <small>{state[row.state]} · {row.remaining === null ? '无独立倒计时' :
                (sound ? '本段剩余 ' : '灯光剩余 ') + row.remaining + ' ms'}</small>
              {row.requestRemaining !== null && link && <small>门已开时的请求剩余 {row.requestRemaining} ms · {onClosing[link.group.onClosing]}</small>}
              {row.released ? <small>请求已结束 · {reason[row.released.reason]} · {row.released.at} ms。灯光独立延续，计时结束后撤回。</small> :
                link && <small>{link.lights.some(l => l.id === row.binding && l.residual) ?
                  '灯光独立计时。请求清除后仍可延续。' : clearing(p,link.group)}</small>}
            </article>;
          })}
      </div>
      {data?.last && <small data-testid="last-end">上次结束　{label(data.last.group)} · {reason[data.last.reason]} · {data.last.at} ms</small>}
    </section>
    <section data-testid="configured-paths">
      <h3>草稿 · 已配置 {paths.length} 组</h3>
      {!paths.length && <p className="muted">当前设备没有绑定请求。</p>}
      {paths.map(({group:g, buttons, rules, lights, triggers}) => <article key={g.id}>
        <button className="link" aria-label={'定位请求 ' + g.name.zh} onClick={()=>locate(g.id,false)}>{g.name.zh} ↗</button>
        <button className="link" onClick={()=>request(g.id)} aria-label={'配置请求 '+g.name.zh}>配置反馈 ↗</button>
        <small>{p.scenarios.scenes.filter(s=>s.buttons.some(k=>buttons.some(b=>b.id===k))).map(s=>s.id).join('、') || '无直接场景'}</small>
        {buttons.map(b=><button className="path-button" key={b.id} data-device-id={b.id} aria-label={'定位设备 ' + b.name.zh}
          onClick={()=>locate(b.id,true)}>{b.name.zh} ↗</button>)}
        {triggers.map(b=><button className="path-button" key={b.id} data-device-id={b.id} aria-label={'定位规则触发设备 ' + b.name.zh}
          onClick={()=>locate(b.id,true)}>经规则　{b.name.zh} ↗</button>)}
        {sound && g.sound && <small>{g.sound.count === 'continuous' ? '持续' : g.sound.count + ' 次，每次 ' + g.sound.ms + ' ms'}</small>}
        {lights.map(l=><small key={l.id}>{l.ms ? '点亮 ' + l.ms + ' ms' + (l.residual ? ' · 可独立延续' : '') : '跟随请求'}
          {g.repeat.retime && l.retime ? ' · 运行中可重计' : ' · 不重计'}
          {g.whenOpenMs && !l.ms ? ' · 门已开时 ' + g.whenOpenMs + ' ms' : ''}</small>)}
        <small>{clearing(p,g)}</small>
        {rules.map(r=><button className="link" key={r.id} onClick={()=>locate(r.id,false)}>关联{objectName(p,r.id)} ↗</button>)}
      </article>)}
    </section>
  </>;
}
