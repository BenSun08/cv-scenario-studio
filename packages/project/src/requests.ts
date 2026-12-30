import { byId, customerSchema, type Words } from '@cv/core';
import { z } from 'zod';
import { invalidate, reviewField } from './authoring';
import type { StudioProject } from './engineering';
import { reconcile } from './impact';
import { newKey, reindexLinks } from './order-records';
import { deviceRecord, installation } from './orders';
import { revisitRepresentatives } from './representatives';

const group = customerSchema.shape.groups.element;
const lamp = group.shape.lights.element.omit({id:true});
const settings = group.omit({id:true,name:true}).extend({lights:z.array(lamp).max(4096)});
export type RequestSettings = z.infer<typeof settings>;
export type LampSettings = z.infer<typeof lamp>;
type Request = StudioProject['rules']['groups'][number];

export const lampDefaults = (channel:string):LampSettings => ({channel,ms:null,retime:true,residual:false});
export const soundDefaults = ():NonNullable<RequestSettings['sound']> =>
  ({count:1,ms:300,gapMs:200,overlap:'restart'});

export function requestSettings(p:StudioProject,id:string):RequestSettings {
  const g = byId(p.rules.groups,id);
  return settings.parse({
    requires:g.requires,clear:g.clear,at:g.at,whenOpenMs:g.whenOpenMs,onClosing:g.onClosing,
    operate:g.operate,repeat:g.repeat,linked:g.linked,
    lights:g.lights.map(({channel,ms,retime,residual})=>({channel,ms,retime,residual})),
    sound:g.sound && {ms:g.sound.ms,count:g.sound.count,gapMs:g.sound.gapMs,overlap:g.sound.overlap},
  });
}

function checkDevice(p:StudioProject,d:{id:string;type:string},role:string) {
  const type = byId(p.devices.types,d.type);
  if (deviceRecord(p,d.id)?.status!=='present' || type.role!==role || type.version!==p.manifest.resources)
    throw Error('请先核对设备实装与能力 · '+d.id);
}

export function ordinaryPreset(p:StudioProject,id:string):RequestSettings {
  const lights = (['bell','driver'] as const).map(icon=>{
    const candidates = p.devices.channels.filter(c=>c.icon===icon && installation(p,c.id)==='present');
    if (candidates.length!==1) throw Error('下车提示与司机 STOP 各需唯一实装通道，请手动选择');
    return lampDefaults(candidates[0]!.id);
  });
  return {...requestSettings(p,id),clear:p.vehicle.doors.map(d=>d.id),at:'opening',whenOpenMs:1300,
    onClosing:'finish',repeat:{retime:false,ring:false,refresh:false},lights,sound:soundDefaults()};
}

export function addRequest(p:StudioProject,name:Words) {
  const title = group.shape.name.parse(name);
  if (p.rules.groups.some(g=>g.name.zh===title.zh || g.name.en===title.en)) throw Error('已存在同名请求');
  const q = structuredClone(p), id = newKey('request');
  q.rules.groups.push({id,name:title,at:'opening',clear:[],whenOpenMs:null,onClosing:'finish',
    operate:null,repeat:{ring:false,retime:false,refresh:false},linked:[],requires:[],lights:[],sound:null});
  const project = reconcile(p,q,[id],'新增请求组');
  project.sources.records.find(r=>r.owner===id && !r.field)!.state='pending';
  return {project,id};
}

function unique(keys:string[],label:string) {
  if (new Set(keys).size!==keys.length) throw Error(label+'重复，请逐项核对');
}

function validateRequest(p:StudioProject,id:string,v:RequestSettings) {
  unique(v.clear,'清除门'); unique(v.linked,'背光');
  unique(v.requires.map(x=>x.id),'许可开关'); unique(v.lights.map(x=>x.channel),'反馈通道');
  for (const key of v.clear) byId(p.vehicle.doors,key);
  if (v.operate) byId(p.vehicle.doors,v.operate.door);
  for (const input of p.rules.inputs) if (input.group===id) {
    const b = byId(p.devices.buttons,input.button);
    if (b.service!=='door') continue;
    const mount = byId(p.vehicle.mounts,b.mountId);
    if (v.operate?.door!==mount.door || v.operate.source!==(['leaf','body'].includes(mount.mount)?'outside':'inside'))
      throw Error('自助开门的门区和来源须与按键安装位置一致');
  }
  for (const {id:key} of v.requires) checkDevice(p,byId(p.devices.switches,key),'switch');
  for (const key of v.linked) checkDevice(p,byId(p.devices.buttons,key),'button');
  for (const light of v.lights) {
    checkDevice(p,byId(p.devices.channels,light.channel),'indicator');
    if (light.residual && !light.ms) throw Error('清除后延续必须指定有限时长');
  }
  if (v.sound) checkDevice(p,p.devices.buzzer,'buzzer');
}

function reviewRequestFields(q:StudioProject,g:Request,old:Request) {
  for (const key of ['whenOpenMs','at','onClosing'] as const) {
    if (old[key]!==g[key]) reviewField(q,g.id,'/'+key,g,old[key]);
  }
  for (const key of ['retime','refresh','ring'] as const) {
    if (old.repeat[key]!==g.repeat[key]) reviewField(q,g.id,'/repeat/'+key,g,old.repeat[key]);
  }
  for (const l of g.lights) {
    const prior = old.lights.find(row=>row.id===l.id);
    if (prior) for (const key of ['ms','retime','residual'] as const) {
      if (prior[key]!==l[key]) reviewField(q,l.id,'/'+key,l,prior[key]);
    }
  }
  if (g.sound && old.sound) for (const key of ['ms','count','gapMs','overlap'] as const) {
    if (old.sound[key]!==g.sound[key]) reviewField(q,g.sound.id,'/'+key,g.sound,old.sound[key]);
  }
}

// Binding identities belong to the order. A UI may propose device choices,
// never a new identity for an existing link or a different source locator.
export function configureRequest(p:StudioProject,id:string,raw:RequestSettings) {
  const old = byId(p.rules.groups,id);
  const v = settings.parse(raw);
  validateRequest(p,id,v);
  unique(old.lights.map(l=>l.channel),'原有反馈通道');
  const current = requestSettings(p,id);
  if (JSON.stringify(v)===JSON.stringify(current)) return p;
  const q = structuredClone(p);
  const prior = new Map(old.lights.map(l=>[l.channel,l]));
  const lights = v.lights.map(l=>({id:prior.get(l.channel)?.id ?? newKey('lamp'),...l}));
  const sound = v.sound && {...v.sound,id:old.sound?.id ?? newKey('sound'),device:p.devices.buzzer.id};
  const g = byId(q.rules.groups,id);
  reindexLinks(q,id,'/linked',old.linked,v.linked);
  reindexLinks(q,id,'/clear',old.clear,v.clear);
  reindexLinks(q,id,'/requires',old.requires.map(r=>r.id),v.requires.map(r=>r.id));
  Object.assign(g,v,{lights,sound});
  reviewRequestFields(q,g,old);
  const changed = new Set([id]);
  for (const l of lights) {
    const a = prior.get(l.channel);
    if (!a || a.ms!==l.ms || a.retime!==l.retime || a.residual!==l.residual) changed.add(l.id);
    prior.delete(l.channel);
  }
  for (const removed of prior.values()) changed.add(removed.id);
  if (JSON.stringify(current.sound)!==JSON.stringify(v.sound)) changed.add((old.sound ?? sound)!.id);
  const roots = [...changed,...revisitRepresentatives(p,q)];
  invalidate(q,roots,p);
  const result = reconcile(p,q,roots,'请求或反馈变化，核对通道、触发与清除');
  for (const row of result.sources.records) if (changed.has(row.owner) && !row.field) row.state = 'pending';
  return result;
}
