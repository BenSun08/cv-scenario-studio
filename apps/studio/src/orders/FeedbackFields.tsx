import {
  installation, lampDefaults, soundDefaults, type LampSettings, type RequestSettings, type StudioProject,
} from '@cv/project';
import { Choice, Quantity, Requirements, Toggle, toggleKey } from './Fields';
import { channelName, objectName } from './labels';

export const repeatMode = (v:RequestSettings['repeat']) => v.retime ? v.ring?'both':'retime' : v.ring?'ring':'none';
export const repeatNames = {none:'不重复触发',ring:'仅再次鸣响',retime:'仅重新计时',both:'再次鸣响并重新计时'};
const closing = {finish:'计完剩余时间',release:'立即熄灭','next-opening':'保持到下次开门'};
const overlaps = {restart:'重新鸣响',ignore:'忽略本次',queue:'排队等待'};
type Props = {p:StudioProject;v:RequestSettings;patch:(v:Partial<RequestSettings>)=>void};

export function ClearFields({p,v,patch}:Props) {
  return <>
    <div className="control-fields">
      <Choice label="重复按键" value={repeatMode(v.repeat)} options={repeatNames}
        set={k=>patch({repeat:{...v.repeat,ring:k==='ring'||k==='both',retime:k==='retime'||k==='both'}})}/>
      <Choice label="清除时点" value={v.at} options={{opening:'开始开门',opened:'完全打开'}} set={at=>patch({at})}/>
    </div>
    <div>
      <h3>门关闭时按下 · 保持到任一指定门实际打开</h3>
      <div className="row">{p.vehicle.doors.map(d=><Toggle key={d.id} label={'清除门 · '+objectName(p,d.id)}
        checked={v.clear.includes(d.id)} set={on=>patch({clear:toggleKey(v.clear,d.id,on)})}/>)}</div>
      {!v.clear.length && <small>{v.operate?'执行开门后请求立即结束，随请求的反馈也会撤回。':'未指定门，由规则或手动清除。'}</small>}
    </div>
    <div className="field-block">
      <Toggle label="门已开时限时受理" checked={v.whenOpenMs!==null} set={on=>patch({whenOpenMs:on?1300:null})}/>
      {v.whenOpenMs!==null && <div className="control-fields">
        <Quantity label="门已开时长（毫秒）" value={v.whenOpenMs} set={whenOpenMs=>patch({whenOpenMs})}/>
        <Choice label="开始关门时" value={v.onClosing} options={closing} set={onClosing=>patch({onClosing})}/>
      </div>}
      <small>默认灯光随请求结束。重计只延长未结束且获准的计时。蜂鸣是否重响另行判断。</small>
    </div>
  </>;
}

export function LampFields({p,v,patch}:Props) {
  const available = [...new Set([...p.devices.channels.map(c=>c.id),...v.lights.map(l=>l.channel)])];
  return <>
    <small>默认随请求 · {v.whenOpenMs?'门已开时 '+v.whenOpenMs+' ms':'无门开短时预设'}。定时灯有独立时限，可允许在请求结束后亮完余时。</small>
    <div>{available.map(channel=>{
      const title = channelName(p,channel);
      const item = v.lights.find(l=>l.channel===channel);
      const replace = (next:LampSettings) => patch({lights:v.lights.map(l=>l===item?next:l)});
      return <div key={channel} className="signal-row">
        <div className="row">
          <Toggle label={'启用'+title} checked={!!item} disabled={!item && installation(p,channel)!=='present'}
            set={on=>patch({lights:on?[...v.lights,lampDefaults(channel)]:v.lights.filter(l=>l!==item)})}/>
          <span className="grow"/>
          {item && <button aria-label={'恢复'+title+'默认'} onClick={()=>replace(lampDefaults(channel))}>恢复默认</button>}
        </div>
        {item && <>
          <div className="row">
            <Toggle label={title+' · 定时'} checked={item.ms!==null}
              set={on=>replace({...item,ms:on?3000:null,residual:false})}/>
            {item.ms!==null && <Quantity label={title+' · 毫秒'} value={item.ms} set={ms=>replace({...item,ms})}/>}
          </div>
          <div className="row">
            <Toggle label={title+' · 允许重计'} checked={item.retime} set={retime=>replace({...item,retime})}/>
            <Toggle label={title+' · 继续剩余时间'} checked={item.residual} disabled={item.ms===null}
              set={residual=>replace({...item,residual})}/>
          </div>
        </>}
      </div>;
    })}</div>
    <details><summary>联动背光 · {v.linked.length} 个</summary>
      <small>自身按键始终使用 P2 设定的状态颜色。可再选其他联动按键。</small>
      <div className="batch-list">{p.devices.buttons.map(b=><Toggle key={b.id} label={b.name.zh}
        checked={v.linked.includes(b.id)} set={on=>patch({linked:toggleKey(v.linked,b.id,on)})}/>)}</div>
    </details>
  </>;
}

export function SoundFields({p,v,patch}:Props) {
  const {sound,operate} = v;
  return <>
    <div className="field-block">
      <div className="row">
        <Toggle label="启用蜂鸣" checked={!!sound} set={on=>patch({sound:on?soundDefaults():null})}/>
        {sound && <>
          <Toggle label="持续到清除" checked={sound.count==='continuous'} set={on=>patch({sound:{...sound,count:on?'continuous':1}})}/>
          <button onClick={()=>patch({sound:soundDefaults()})}>恢复单声默认</button>
        </>}
      </div>
      {sound && <div className="control-fields">
        {sound.count!=='continuous' && <>
          <Quantity label="鸣响次数" value={sound.count} max={100} set={count=>patch({sound:{...sound,count}})}/>
          <Quantity label="单次时长（毫秒）" value={sound.ms} set={ms=>patch({sound:{...sound,ms}})}/>
          <Quantity label="间隔（毫秒）" min={0} value={sound.gapMs} set={gapMs=>patch({sound:{...sound,gapMs}})}/>
        </>}
        <Choice label="重叠处理" value={sound.overlap} options={overlaps} set={overlap=>patch({sound:{...sound,overlap}})}/>
      </div>}
    </div>
    <Requirements p={p} label="请求许可" items={v.requires} set={requires=>patch({requires})}/>
    <div className="control-fields">
      <Choice label="开门动作" value={operate?.door ?? ''} set={door=>patch({operate:door?{door,source:operate?.source??'inside'}:null})}
        options={{'':'不开门',...Object.fromEntries(p.vehicle.doors.map(d=>[d.id,objectName(p,d.id)]))}}/>
      {operate && <Choice label="开门来源" value={operate.source} options={{inside:'车内',outside:'车外'}}
        set={source=>patch({operate:{...operate,source}})}/>}
    </div>
    {operate && <>
      <Toggle label="等待许可时重复刷新记忆" checked={v.repeat.refresh}
        set={refresh=>patch({repeat:{...v.repeat,refresh}})}/>
      <small>还需满足该来源的门控许可。自助开门按钮的实际门区与来源必须相符。</small>
    </>}
  </>;
}
