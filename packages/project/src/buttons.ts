import { byId, customerSchema, id } from '@cv/core';
import { z } from 'zod';
import { invalidate, mappedOrigin, reviewField } from './authoring';
import { availablePoint } from './device-catalog';
import { removeDevice } from './devices';
import { type StudioProject } from './engineering';
import { changedName } from './wording-contract';
import { reconcile } from './impact';
import { newKey, reindexLinks } from './order-records';
import { installation } from './orders';
import { equivalentButtons, revisitRepresentatives } from './representatives';
import { buttonScenes, suspendUnavailable } from './vehicle';

const fields = customerSchema.shape.buttons.element.pick({ name:true, service:true, symbol:true, quantity:true, backlight:true })
  .extend({ group:id, linked:customerSchema.shape.groups.element.shape.linked });
export type ButtonSettings = z.infer<typeof fields>;
type Button = StudioProject['devices']['buttons'][number];
export const lightStates = ['off','standby','ready','waiting','active'] as const;
export type ButtonField = 'zh' | 'en' | 'service' | 'symbol' | 'quantity' | 'group' | 'linked' | typeof lightStates[number];

function binding(p:StudioProject, key:string) {
  const rows = p.rules.inputs.filter(i=>i.button === key);
  if (rows.length !== 1) throw Error('请核对按钮输入绑定');
  return rows[0]!;
}

export function canEditButton(p:StudioProject,key:string) {
  const b = p.devices.buttons.find(row=>row.id===key);
  const inputs = p.rules.inputs.filter(i=>i.button===key);
  return !!b && installation(p,key)==='present' && p.vehicle.mounts.some(m=>m.id===b.mountId) &&
    inputs.length === 1 && p.rules.groups.some(g=>g.id===inputs[0]!.group) &&
    p.devices.types.some(t=>t.id===b.type && t.role==='button' && t.version===p.manifest.resources);
}

export function buttonSettings(p:StudioProject,key:string):ButtonSettings {
  const { name, service, symbol, quantity, backlight } = byId(p.devices.buttons,key);
  const group = binding(p,key).group;
  const { linked } = byId(p.rules.groups,group);
  return structuredClone({ name, service, symbol, quantity, backlight, group, linked });
}

function installed(p:StudioProject,key:string) {
  const button = byId(p.devices.buttons,key);
  const type = byId(p.devices.types,button.type);
  if (installation(p,key) !== 'present' || type.role !== 'button' || type.version !== p.manifest.resources)
    throw Error('请先核对实装与按键能力');
  return button;
}

function count(p:StudioProject,button:Button,value:number|null) {
  if (button.quantity === value) return;
  const before = button.quantity;
  button.quantity = value;
  const row = p.studio.installations?.find(i=>i.owner === button.id);
  if (row) row.quantity = value;
  reviewField(p,button.id,'/quantity',button,before);
}

export function configureButton(p:StudioProject,key:string,raw:ButtonSettings) {
  const before = installed(p,key);
  const v = fields.parse(raw);
  const q = structuredClone(p);
  const b = byId(q.devices.buttons,key);
  const group = byId(q.rules.groups,v.group);
  if (new Set(v.linked).size !== v.linked.length) throw Error('背光联动重复');
  for (const other of v.linked) installed(q,other);
  const mount = byId(q.vehicle.mounts,b.mountId);
  const outside = ['body','leaf'].includes(mount.mount);
  if (v.service === 'board' && !outside || v.service === 'alight' && outside) throw Error('功能与安装侧不符');
  if (v.service === 'door' && (group.operate?.door !== mount.door ||
    group.operate.source !== (outside ? 'outside' : 'inside'))) throw Error('自助开门请求和安装门区或来源不符');
  const i = binding(q,key);
  const roots = new Set<string>();
  changedName(q,key,before.name,v.name);
  b.name = { ...b.name };
  for (const lang of ['zh','en'] as const) if (v.name[lang] !== b.name[lang]) {
    if (q.devices.buttons.some(other=>other.id !== key && other.name[lang] === v.name[lang])) throw Error('已存在同名按钮');
    const text = q.translations.entries.find(t=>t.owner===key && t.field==='name');
    if (!text || text.override || text.parameter) throw Error('该名称有独立译文或参数，请保留并核对');
    b.name[lang] = v.name[lang];
    text.reviewed[lang] = v.name[lang];
    reviewField(q,key,'/name/'+lang,b,before.name[lang]);
    roots.add(key);
  }
  if (v.quantity !== b.quantity) { count(q,b,v.quantity); roots.add(key); }
  if (v.service !== b.service || v.symbol !== b.symbol) {
    b.service = v.service; b.symbol = v.symbol;
    if (!buttonScenes(q,key).length) throw Error('当前图案、功能与安装位置没有匹配场景');
    for (const f of ['service','symbol'] as const) if (before[f] !== b[f]) reviewField(q,key,'/'+f,b,before[f]);
    roots.add(key);
  }
  for (const s of lightStates) if (v.backlight[s] !== b.backlight[s]) {
    b.backlight[s] = v.backlight[s];
    reviewField(q,key,'/backlight/'+s,b,before.backlight[s]);
    roots.add(key);
  }
  if (i.group !== group.id) {
    const old = i.group;
    i.group = group.id;
    reviewField(q,i.id,'/group',i,old);
    for (const id of [key,i.id,old,i.group]) roots.add(id);
  }
  if (group.linked.join('/') !== v.linked.join('/')) {
    reindexLinks(q,group.id,'/linked',group.linked,v.linked);
    for (const id of [...group.linked,...v.linked,group.id]) roots.add(id);
    group.linked = v.linked;
  }
  if (!roots.size) return p;
  const affected = [...roots,...suspendUnavailable(q),...revisitRepresentatives(p,q)];
  invalidate(q,affected,p);
  return reconcile(p,q,affected,'按键、输入或背光变化，请核对代表与引用');
}

export function referenceButton(p:StudioProject,key:string,ref:StudioProject) {
  const from = mappedOrigin(p,key,ref);
  if (!from) throw Error('没有匹配的参考订单或按钮映射');
  const values = buttonSettings(ref,from);
  const map = new Map(p.studio.mapping!.map(r=>[r.from,r.to]));
  const group = map.get(values.group);
  const linked = values.linked.map(k=>map.get(k)).filter((k): k is string=>!!k);
  return { values, group, linked:linked.length === values.linked.length ? linked : undefined };
}

export function restoreButtonField(p:StudioProject,key:string,field:ButtonField,ref:StudioProject) {
  const old = referenceButton(p,key,ref);
  const v = buttonSettings(p,key);
  const original = old.values;
  switch (field) {
    case 'zh': case 'en': v.name[field] = original.name[field]; break;
    case 'quantity': v.quantity = original.quantity; break;
    case 'symbol': v.symbol = original.symbol; break;
    case 'service': v.service = original.service; break;
    case 'group': {
      if (!old.group) throw Error('参考请求未映射');
      v.group = old.group;
      v.linked = byId(p.rules.groups,old.group).linked;
      break;
    }
    case 'linked':
      if (!old.linked || old.group !== v.group) throw Error('请先核对参考请求组和联动按钮映射');
      v.linked = old.linked;
      break;
    default: v.backlight[field] = original.backlight[field];
  }
  return configureButton(p,key,v);
}

export function splitButton(p:StudioProject,key:string,units:number) {
  const b = installed(p,key);
  if (!b.quantity || !Number.isSafeInteger(units) || units <= 0 || units >= b.quantity) throw Error('拆分后两端实装数量都应为正整数');
  const q = structuredClone(p);
  const current = byId(q.devices.buttons,key);
  count(q,current,b.quantity - units);
  const m = byId(p.vehicle.mounts,b.mountId);
  const point = availablePoint(p,m.door,m.mount);
  if (!point) throw Error('请先为新的代表按钮预留安装位置');
  const id = newKey('button'), mountId = newKey('mount');
  let label = q.devices.buttons.length + 1;
  const unit = (n:number) => ({ zh:b.name.zh.slice(0,480) + ' · 分件 ' + n, en:b.name.en.slice(0,480) + ' · Unit ' + n });
  let name = unit(label);
  while (q.devices.buttons.some(other=>other.name.zh===name.zh || other.name.en===name.en)) name = unit(++label);
  q.devices.buttons.push({ ...structuredClone(b),id,mountId,quantity:units,name });
  q.vehicle.mounts.push({ ...point,id:mountId });
  q.rules.inputs.push({ id:newKey('input'),button:id,group:binding(q,key).group });
  const profile = q.studio.profiles?.find(row=>row.owner === key);
  if (profile) q.studio.profiles!.push({ ...structuredClone(profile),id:newKey('detail'),owner:id });
  for (const g of q.rules.groups) if (g.linked.includes(key)) g.linked.push(id);
  for (const rule of q.rules.logic) if (rule.trigger === 'press' && rule.scope.includes(key)) rule.scope.push(id);
  invalidate(q,[key],p);
  return {id, project:reconcile(p,q,[key,id],'拆分实装数量，核对新位置和共用请求')};
}

export function mergeButtons(p:StudioProject,keep:string,retire:string) {
  const a = installed(p,keep), b = installed(p,retire);
  if (keep === retire || !equivalentButtons(p,keep,retire)) throw Error('仅可合并功能、请求、规则与背光等效的按钮');
  const allowed = buttonScenes(p,keep);
  if (!allowed.length || buttonScenes(p,retire).some(s=>!allowed.includes(s))) throw Error('保留位置不能代表原场景');
  if (!a.quantity || !b.quantity || !Number.isSafeInteger(a.quantity + b.quantity)) throw Error('先核对两个代表的实装数量');
  const copy = structuredClone(p);
  count(copy,byId(copy.devices.buttons,keep),a.quantity+b.quantity);
  for (const scene of [...copy.scenarios.scenes,...copy.studio.inactiveScenes ?? []]) if (scene.buttons.includes(retire)) {
    if (!buttonScenes(copy,keep).includes(scene.id)) throw Error('保留位置不能代表原场景');
    const next = [...new Set(scene.buttons.map(id=>id===retire ? keep : id))];
    reindexLinks(copy,scene.id,'/buttons',scene.buttons,next);
    scene.buttons = next;
  }
  for (const g of copy.rules.groups) if (g.linked.includes(retire)) {
    const next = g.linked.filter(id=>id!==retire);
    reindexLinks(copy,g.id,'/linked',g.linked,next);
    g.linked = next;
  }
  for (const rule of copy.rules.logic) if (rule.trigger==='press' && rule.scope.includes(retire)) {
    if (!rule.scope.includes(keep)) throw Error('请先统一两个代表的触发范围');
    const next = rule.scope.filter(id=>id!==retire);
    reindexLinks(copy,rule.id,'/scope',rule.scope,next);
    rule.scope = next;
  }
  // The existing removal path retains the retired hardware and every
  // unresolved flow command or expectation under its original identity.
  const q = removeDevice(copy,retire);
  invalidate(q,[keep,retire],p);
  return reconcile(p,q,[keep,retire],'合并等效按钮，核对总数与原引用');
}
