import { supportedScenes } from '@cv/core';
import type { StudioProject } from './engineering';
import { inventory } from './exchange-map';
import { getField } from './order-records';

export type Gap = StudioProject['sources']['pending'][number];
type Button = StudioProject['devices']['buttons'][number];
type Mount = StudioProject['vehicle']['mounts'][number];

const roles: ReadonlyMap<string, string> = new Map([
  ['Button','button'], ['Switch','switch'], ['Channel','indicator'], ['Buzzer','buzzer'], ['Obstruction','obstruction'],
]);

// Missing neighbors may require a separate repair. Never accept a known
// contradiction just because both ends have the declared object kind.
function binding(p: StudioProject, button: Button, groupId: string, mount?: Mount) {
  if (!mount || !p.vehicle.doors.some(d=>d.id===mount.door)) return true;
  const outside = mount.mount === 'leaf' || mount.mount === 'body';
  if (button.service !== 'door') return outside === (button.service === 'board');
  const group = p.rules.groups.find(g=>g.id===groupId);
  return !group || !!group.operate && group.operate.source === (outside ? 'outside' : 'inside') &&
    (group.operate.door === mount.door || !p.vehicle.doors.some(d=>d.id===group.operate!.door));
}

export function replacements(p: StudioProject, gap: Gap) {
  const objects = inventory(p);
  const item = objects.find(x => x.id === gap.owner);
  if (!item) return [];
  const { kind, id: owner, node } = item;
  const { expected, field } = gap;
  const parentField = field.slice(0, field.lastIndexOf('/'));
  const parent = parentField && getField(node, parentField);
  const { devices, vehicle, rules } = p;
  const policy = rules.policies.find(r=>r.id===owner);
  const anchor = vehicle.mounts.find(m=>m.id===owner);
  const input = rules.inputs.find(r=>r.id===owner);
  const mountOf = (b: Button) => vehicle.mounts.find(m=>m.id===b.mountId);
  const groupOf = (b: Button) => rules.inputs.find(r=>r.button===b.id)?.group;
  function accepts(id: string) {
    if (Array.isArray(parent) && parent.includes(id)) return false;
    if (p.studio.installations?.some(r=>r.owner===id && r.status!=='present')) return false;
    if (field === '/type' || expected === 'DeviceType')
      return field === '/type' && expected === 'DeviceType' && devices.types.some(t=>
        t.id===id && t.role===roles.get(kind) && t.version===p.manifest.resources);
    if (kind==='Buzzer' && field==='/sound')
      return p.assets.references.some(a=>a.id===id && a.type==='audio');
    if (field==='/leaf') return !!anchor && vehicle.doors.find(d=>d.id===anchor.door)?.leaves.some(l=>l.id===id);
    if (policy && field==='/sensorId') {
      const sensor = devices.sensors.find(s=>s.id===id);
      return !!policy.sensor && sensor?.door===policy.door && !rules.policies.some(r=>r.sensorId===id);
    }
    if (field==='/door') {
      if (expected!=='Door') return false;
      if (policy) {
        const sensor = devices.sensors.find(s=>s.id===policy.sensorId);
        return !rules.policies.some(r=>r.door===id) && (!sensor || sensor.door===id);
      }
      if (kind==='Obstruction') {
        const template = rules.policies.find(r=>r.sensorId===owner);
        return !devices.sensors.some(s=>s.door===id) && (!template || template.door===id);
      }
      if (anchor) {
        if (anchor.leaf && !vehicle.doors.find(d=>d.id===id)?.leaves.some(l=>l.id===anchor.leaf)) return false;
        return devices.buttons.filter(b=>b.mountId===owner).every(b=>binding(p,b,groupOf(b)??'',{...anchor,door:id}));
      }
    }
    if (kind==='Button' && field==='/mountId') {
      const b = devices.buttons.find(b=>b.id===owner)!;
      const m = vehicle.mounts.find(m=>m.id===id);
      return !!m && binding(p,b,groupOf(b)??'',m);
    }
    if (input && field==='/button') {
      const b = devices.buttons.find(b=>b.id===id);
      return !!b && !rules.inputs.some(r=>r.button===id) && binding(p,b,input.group,mountOf(b));
    }
    if (input && field==='/group') {
      const b = devices.buttons.find(b=>b.id===input.button);
      return expected==='RequestGroup' && (!b || binding(p,b,id,mountOf(b)));
    }
    if (kind==='Scene' && field.startsWith('/buttons/')) {
      const b = devices.buttons.find(b=>b.id===id);
      const m = b && mountOf(b);
      return !!b && !!m && vehicle.doors.some(d=>d.id===m.door) &&
        supportedScenes(vehicle.doors,{...b,door:m.door,mount:m.mount}).some(code=>code===owner);
    }
    if (kind==='VerificationCase' && field==='/rule') {
      const c = p.verification.cases.find(c=>c.id===owner)!;
      return !!rules.logic.find(r=>r.id===id)?.[c.branch].length;
    }
    if (field.includes('/obstructed/') || field.startsWith('/scope/') && rules.logic.some(r=>r.id===owner && r.trigger==='sensor'))
      return devices.sensors.some(s=>s.door===id);
    if (field.includes('/requires/') && field.endsWith('/id')) {
      const requires = getField(node,field.slice(0,field.lastIndexOf('/requires/')+'/requires'.length));
      return expected==='Switch' && Array.isArray(requires) && !requires.some(r=>r.id===id);
    }
    return true;
  }
  return objects.filter(item => item.kind === expected && item.id !== owner && accepts(item.id))
    .map(({ id, kind, node }) => ({ id, kind, name: 'name' in node ? (node.name as { zh: string }).zh : id }));
}
