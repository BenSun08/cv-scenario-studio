import { byId, type SceneCode, type Words } from '@cv/core';
import type { StudioProject } from './engineering';
import { installation } from './orders';
import { buttonScenes } from './vehicle';
import { reconcile } from './impact';
import { representativeKeys } from './representatives';
import { reindexLinks } from './order-records';

const labels: Record<SceneCode, [string,string]> = {
  S01: ['普通下车', 'Request a stop'], S02: ['轮椅下车', 'Wheelchair stop'], S03: ['婴儿车下车', 'Stroller stop'],
  S04: ['优先区下车', 'Priority stop'], S05: ['轮椅上车', 'Wheelchair boarding'],
  S06: ['2 号门车外', 'Door 2 · Outside'], S07: ['3 号门车外', 'Door 3 · Outside'],
  S08: ['2 号门车内', 'Door 2 · Inside'], S09: ['3 号门车内', 'Door 3 · Inside'], S10: ['4 号门车内', 'Door 4 · Inside'],
  S11: ['后厢普通下车', 'Rear · Stop'], S12: ['后厢婴儿车下车', 'Rear · Stroller'], S13: ['婴儿车上车', 'Stroller boarding'],
};

export function availableScenes(p: StudioProject) {
  const matches = new Map<string, string[]>();
  const unresolved = new Set(p.sources.pending.map(r => r.owner));
  for (const b of p.devices.buttons) {
    if (installation(p, b.id) !== 'present' || unresolved.has(b.mountId) || unresolved.has(b.id)) continue;
    for (const code of buttonScenes(p, b.id)) {
      const list = matches.get(code) ?? [];
      list.push(b.id);
      matches.set(code, list);
    }
  }
  return (Object.keys(labels) as SceneCode[]).map(id => {
    const current = p.scenarios.scenes.find(s => s.id === id);
    const previous = p.studio.inactiveScenes?.find(s => s.id === id);
    const [zh,en] = labels[id];
    const name: Words = current?.name ?? previous?.name ?? { zh, en };
    return { id, name, enabled: !!current, candidates: matches.get(id) ?? [], buttons: current?.buttons ?? [] };
  });
}

export function configureScene(p: StudioProject, id: SceneCode, representatives: string[]) {
  const row = byId(availableScenes(p), id);
  if (representatives.some(key => !row.candidates.includes(key))) throw Error('该代表设备不适用于所选场景或门区');
  const keys = representativeKeys(p);
  const groups = representatives.map(key => keys.get(key));
  if (groups.includes(undefined) || new Set(groups).size !== groups.length)
    throw Error('每种等效逻辑只能保留一个有效代表，请核对实装数量');
  if (JSON.stringify(row.buttons) === JSON.stringify(representatives)) return p;
  const copy = structuredClone(p);
  const active = copy.scenarios.scenes;
  const disabled = copy.studio.inactiveScenes ?? [];
  const scene = active.find(s => s.id === id) ?? disabled.find(s => s.id === id);
  if (representatives.length) {
    if (scene) reindexLinks(copy, id, '/buttons', scene.buttons, representatives);
    const next = { id, name: { ...row.name }, buttons: [...representatives] };
    if (row.enabled) active[active.findIndex(s => s.id === id)] = next;
    else active.push(next);
    if (copy.studio.inactiveScenes) copy.studio.inactiveScenes = disabled.filter(s => s.id !== id);
  } else if (scene) {
    copy.scenarios.scenes = active.filter(s => s.id !== id);
    copy.studio.inactiveScenes = [...disabled, scene];
  }
  return reconcile(p, copy, [id], '场景及代表位置有变，核对关联流程与期望');
}
