import { supportedScenes } from '@cv/core';
import type { StudioProject } from './engineering';
import { reindexLinks } from './order-records';

// Scene selection never affects this signature. Two buttons may feed the same
// request while differing in press rules or which linked lamps follow them.
export function representativeKeys(p:StudioProject) {
  const groups = new Map(p.rules.inputs.map(r=>[r.button,r.group]));
  const linked = new Map<string,string[]>();
  const press = new Map<string,string[]>();
  const append = (map:Map<string,string[]>,id:string,value:string) => {
    const values = map.get(id) ?? [];
    values.push(value);
    map.set(id,values);
  };
  for (const group of p.rules.groups) for (const id of group.linked) append(linked,id,group.id);
  for (const rule of p.rules.logic) {
    if (rule.trigger !== 'press') continue;
    const { when, mode, priority, hit, miss } = rule;
    const signature = JSON.stringify([when,mode,priority,hit,miss]);
    for (const id of rule.scope) append(press,id,signature);
  }
  const keys = new Map<string,string>();
  for (const b of p.devices.buttons) {
    const group = groups.get(b.id);
    if (!group) continue;
    const {off,standby,ready,waiting,active} = b.backlight;
    keys.set(b.id,JSON.stringify([group,b.service,b.symbol,off,standby,ready,waiting,active,
      linked.get(b.id) ?? [],press.get(b.id) ?? []]));
  }
  return keys;
}

export function equivalentButtons(p: StudioProject,a:string,b:string) {
  const map = representativeKeys(p);
  return map.has(a) && map.get(a) === map.get(b);
}

// Revisit only classes already represented in an enabled scene. An unrelated
// or intentionally excluded device must not appear after a configuration edit.
export function revisitRepresentatives(p:StudioProject,q:StudioProject) {
  const before = representativeKeys(p), after = representativeKeys(q);
  const affected = new Set<string>();
  for (const [id,key] of before) {
    const next = after.get(id);
    if (next && next !== key) { affected.add(key); affected.add(next); }
  }
  if (!affected.size) return [];
  const changed:string[] = [];
  const unavailable = new Set(q.studio.installations?.filter(i=>i.status!=='present').map(i=>i.owner));
  const mounts = new Map(q.vehicle.mounts.map(m=>[m.id,m]));
  const doors = new Set(q.vehicle.doors.map(d=>d.id));
  for (const scene of q.scenarios.scenes) {
    const prior = new Set(scene.buttons.map(id=>before.get(id)).filter(k=>k && affected.has(k)));
    const members = [...scene.buttons];
    for (const b of q.devices.buttons) {
      if (unavailable.has(b.id) || !prior.has(before.get(b.id)) || members.includes(b.id)) continue;
      const m = mounts.get(b.mountId);
      if (!m || !doors.has(m.door)) continue;
      if (supportedScenes(q.vehicle.doors,{...b,door:m.door,mount:m.mount}).includes(scene.id)) members.push(b.id);
    }
    const seen = new Set<string>();
    const next = members.filter(id => {
      const key = after.get(id);
      if (!key || !affected.has(key)) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (next.join('/') !== scene.buttons.join('/')) {
      reindexLinks(q,scene.id,'/buttons',scene.buttons,next);
      scene.buttons = next;
      changed.push(scene.id);
    }
  }
  return changed;
}

export function representativeChanges(p:StudioProject,q:StudioProject) {
  return p.scenarios.scenes.flatMap(s => {
    const next = q.scenarios.scenes.find(x=>x.id===s.id)?.buttons ?? [];
    if (s.buttons.join('/') === next.join('/')) return [];
    return [{scene:s.id, before:s.buttons.map(id=>p.devices.buttons.find(b=>b.id===id)?.name.zh ?? '待关联'),
      after:next.map(id=>q.devices.buttons.find(b=>b.id===id)?.name.zh ?? '待关联')}];
  });
}
