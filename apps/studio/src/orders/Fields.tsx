import type { StudioProject, RequestSettings } from '@cv/project';
import { objectName } from './labels';

export function Toggle({label,checked,set,disabled=false}:{
  label:string;checked:boolean;set:(v:boolean)=>void;disabled?:boolean;
}) {
  return <label className="check-line"><input type="checkbox" aria-label={label} checked={checked} disabled={disabled}
    onChange={e=>set(e.target.checked)}/>{label}</label>;
}

export function Quantity({label,value,set,min=1,max=3600000}:{
  label:string;value:number;set:(v:number)=>void;min?:number;max?:number;
}) {
  return <label>{label}<input type="number" min={min} max={max} step={1} aria-label={label}
    value={Number.isFinite(value)?value:''} onChange={e=>set(e.target.valueAsNumber)}/></label>;
}

export function Choice<T extends string>({label,value,set,options,disabled=false}:{
  label:string;value:T;set:(v:T)=>void;options:Record<T,string>;disabled?:boolean;
}) {
  // A native picker can remember its last item index when the list changes.
  // Give each ordered set of targets its own select, keeping focus on edits.
  const keys=Object.keys(options);
  return <label>{label}<select key={JSON.stringify(keys)} value={value} aria-label={label} disabled={disabled}
    onChange={e=>set(e.target.value as T)}>
    {keys.map(k=><option key={k} value={k}>{options[k as T]}</option>)}
  </select></label>;
}

export const toggleKey = (rows:string[],key:string,on:boolean) =>
  on ? [...rows,key] : rows.filter(k=>k!==key);
type Required = RequestSettings['requires'];

export function Requirements({p,label,items,set}:{
  p:StudioProject; label:string; items:Required;set:(items:Required)=>void;
}) {
  const choices = [...new Set([...p.devices.switches.map(s=>s.id),...items.map(r=>r.id)])];
  return <div className="control-fields">{choices.map(key=>{
    const current = items.find(i=>i.id===key);
    return <Choice key={key} label={label+' · '+objectName(p,key)} value={current?current.on?'on':'off':'any'}
      options={{any:'不限',on:'开启',off:'关闭'}} set={v=>{
        const rest = items.filter(r=>r.id!==key);
        set(v==='any'?rest:[...rest,{id:key,on:v==='on'}]);
      }}/>;
  })}</div>;
}
