import { byId, id } from '@cv/core';
import type { z } from 'zod';
import { invalidate, reviewField } from './authoring';
import { removeDevice } from './devices';
import { studioSchema, type StudioProject } from './engineering';
import { impactOf, reconcile } from './impact';
import { openSources } from './matrix';
import { getField, reindexLinks } from './order-records';
import { deviceRecord, initialChange } from './orders';
import { revisitRepresentatives } from './representatives';

const fields = studioSchema.shape.rules.shape.policies.element
  .omit({id:true,door:true,sensorId:true}).extend({refresh:id.array()});
export type DoorSettings = z.infer<typeof fields>;
type Policy = StudioProject['rules']['policies'][number];

function policyFor(p:StudioProject,door:string):Policy {
  byId(p.vehicle.doors,door);
  const rows = p.rules.policies.filter(r=>r.door===door);
  if (rows.length!==1) throw Error('请核对本门的策略关联');
  return rows[0]!;
}

export function doorSettings(p:StudioProject,door:string):DoorSettings {
  const {id,door:owner,sensorId,...values} = policyFor(p,door);
  const refresh = p.rules.groups.filter(g=>g.operate?.door===door && g.repeat.refresh).map(g=>g.id);
  return fields.parse({...values,refresh});
}

function unique(values:string[],label:string) {
  if (new Set(values).size!==values.length) throw Error(label+' 重复');
}

function checkSettings(p:StudioProject,r:Policy,v:DoorSettings) {
  const active = (id:string)=>deviceRecord(p,id)?.status==='present';
  const switches = new Set(p.devices.switches.filter(s=>active(s.id)).map(s=>s.id));
  const check = (ids:string[])=>{
    unique(ids,'开关条件');
    for (const key of ids) if (!switches.has(key)) throw Error('请核实关联开关 · '+key);
  };
  if (!!v.sensor!==!!r.sensor) throw Error('请单独添加或取消防夹传感器');
  if (v.sensor) {
    if (!v.sensor.before && !v.sensor.during) throw Error('请选择至少一个防夹时点');
    if (!p.devices.sensors.some(s=>s.id===r.sensorId && s.door===r.door && active(s.id)))
      throw Error('请核实防夹传感器的安装与关联');
  }
  // Older files can carry a distinct manual interlock. It is read-only
  // here and must survive edits to travel, closing and passenger access.
  if (v.manual.memory!==r.manual.memory || v.manual.requires.length!==r.manual.requires.length ||
    v.manual.requires.some((value,i)=>value.id!==r.manual.requires[i]!.id || value.on!==r.manual.requires[i]!.on))
    throw Error('请保留原单手动条件，不能在此增改乘客许可或记忆');
  check(v.holds);
  for (const source of openSources) {
    const {requires,close} = v[source];
    check(requires.map(s=>s.id));
    if (close) {
      if (!v.sensor) throw Error('自动关门需要防夹传感器');
      check(close.requires.map(s=>s.id));
    }
  }
  if (v.takeover.some(pair=>pair.from===pair.to)) throw Error('接管来源须不同');
  unique(v.takeover.map(t=>t.from+'/'+t.to),'接管组合');
  unique(v.refresh,'重按刷新');
  for (const id of v.refresh)
    if (byId(p.rules.groups,id).operate?.door!==r.door) throw Error('请选择本门的请求组');
  for (const {value} of p.rules.retention) if (value.kind==='waiting') {
    const op = p.rules.groups.find(g=>g.id===value.id)?.operate;
    if (op?.door===r.door && !v[op.source].memory) throw Error('先移除等待请求的断电保留 · '+value.id);
  }
}

// Match switch references by identity even when a row is deleted or moved.
function reindex(q:StudioProject,r:Policy,v:DoorSettings) {
  const rekey = (path:string,a:string[],b:string[])=>reindexLinks(q,r.id,path,a,b);
  rekey('/holds',r.holds,v.holds);
  const pairs = (o:DoorSettings|Policy)=>o.takeover.map(t=>t.from+'/'+t.to);
  rekey('/takeover',pairs(r),pairs(v));
  for (const source of openSources) {
    const prefix = '/'+source;
    const ids = (items:{id:string}[]=[])=>items.map(x=>x.id);
    rekey(prefix+'/requires',ids(r[source].requires),ids(v[source].requires));
    rekey(prefix+'/close/requires',ids(r[source].close?.requires),ids(v[source].close?.requires));
  }
}

export function configureDoor(p:StudioProject,door:string,raw:DoorSettings) {
  const prior = policyFor(p,door);
  const parsed = fields.safeParse(raw);
  if (!parsed.success) throw Error('核对门控字段与整数毫秒 · '+parsed.error.issues[0]?.path.join('/'));
  const v = parsed.data;
  checkSettings(p,prior,v);
  const old = doorSettings(p,door);
  if (JSON.stringify(v)===JSON.stringify(old)) return p;
  const q = structuredClone(p);
  const row = policyFor(q,door);
  const {refresh,...values} = v;
  reindex(q,prior,v);
  Object.assign(row,values);
  const roots = [row.id];
  for (const g of q.rules.groups) if (g.operate?.door===door && refresh.includes(g.id)!==g.repeat.refresh) {
    const before = g.repeat.refresh;
    g.repeat.refresh=!before;
    reviewField(q,g.id,'/repeat/refresh',g,before);
    roots.push(g.id);
  }
  for (const path of ['/openingMs','/closingMs','/sensor/before','/sensor/during',
    ...openSources.flatMap(s=>['/memory','/renew','/close/ms'].map(k=>'/'+s+k))]) {
    const before = getField(prior,path), value = getField(row,path);
    if (value!==undefined && before!==value)
      reviewField(q,row.id,path,row,(before??null) as string|number|boolean|null);
  }
  roots.push(...revisitRepresentatives(p,q));
  invalidate(q,roots,p);
  return reconcile(p,q,roots,'门控策略变更，核对许可、计时与关联预期');
}

// A hardware removal and the policy change share one undo entry. An
// installation inventory marked unknown remains a separate M4 operation.
export function sensorRemoval(p:StudioProject,door:string) {
  const current = policyFor(p,door);
  const id = current.sensorId;
  if (!id || !current.sensor || !p.devices.sensors.some(s=>s.id===id && s.door===door))
    throw Error('防夹设备不匹配，请先检查设备和关联');
  const sources = openSources.filter(s=>current[s].close!==null);
  const obstructed = p.order.initial.obstructed.includes(door);
  const q = structuredClone(obstructed ? initialChange(p,{...p.order.initial,
    obstructed:p.order.initial.obstructed.filter(k=>k!==door)}) : p);
  const r = policyFor(q,door);
  r.sensorId=null;
  r.sensor=null;
  for (const s of sources) r[s].close=null;
  const roots = [id,r.id,...(obstructed?[p.order.id]:[])];
  invalidate(q,roots,p);
  const prepared = reconcile(p,q,roots,'取消防夹，三种来源均改为手动关闭，复核相关流程');
  const next = removeDevice(prepared,id);
  return {sources,obstructed,next,rows:impactOf(p,[id,door])};
}

export function relatedDoors(p:StudioProject,key:string) {
  if (key===p.vehicle.id) return p.vehicle.doors.map(d=>d.id);
  const group = p.rules.inputs.find(i=>i.button===key)?.group;
  return p.rules.policies.filter(r=>r.door===key || r.sensorId===key || r.holds.includes(key) ||
    openSources.some(s=>r[s].requires.some(x=>x.id===key) || r[s].close?.requires.some(x=>x.id===key)) ||
    p.rules.groups.some(g=>g.operate?.door===r.door && (g.id===key || g.id===group || g.requires.some(x=>x.id===key))))
    .map(r=>r.door);
}
