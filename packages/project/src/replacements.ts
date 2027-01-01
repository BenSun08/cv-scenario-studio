import { supportedScenes } from '@cv/core';
import type { StudioProject } from './engineering';
import { inventory } from './exchange-map';
import { getField } from './order-records';
import { validationTargets } from './targets';
import type { Hold } from './verification-contract';

export type Gap = StudioProject['sources']['pending'][number];
type Button = StudioProject['devices']['buttons'][number];
type Mount = StudioProject['vehicle']['mounts'][number];

const roles: ReadonlyMap<string, string> = new Map([
  ['Button','button'], ['Switch','switch'], ['Channel','indicator'], ['Buzzer','buzzer'], ['Obstruction','obstruction'],
]);

// Missing neighbors may require a separate repair. Never accept a known
// contradiction just because both ends have the declared object kind.
function binding(p: StudioProject, button: Button, groupId: string, mount?: Mount, operatingDoor?: string) {
  if (!mount) return true;
  const outside = mount.mount === 'leaf' || mount.mount === 'body';
  const knownDoor = p.vehicle.doors.some(d=>d.id===mount.door);
  if (knownDoor) {
    const allowed = supportedScenes(p.vehicle.doors,{...button,door:mount.door,mount:mount.mount});
    if (p.scenarios.scenes.some(s=>s.buttons.includes(button.id) && !allowed.includes(s.id))) return false;
  }
  if (button.service !== 'door') return outside === (button.service === 'board');
  const group = p.rules.groups.find(g=>g.id===groupId);
  if (!group) return true;
  if (group.operate?.source !== (outside ? 'outside' : 'inside')) return false;
  const target = operatingDoor ?? group.operate.door;
  return !knownDoor || target === mount.door || !p.vehicle.doors.some(d=>d.id===target);
}

// A duration can refer only to an earlier commanded step in the same
// sequence. Independent verification sequences are never delivery flows.
function priorActions(p: StudioProject, observation: string) {
  for (const flow of [...p.scenarios.flows,...p.verification.cases.map(c=>c.sequence)]) {
    const index = flow.steps.findIndex(s=>s.checks.some(c=>c.id===observation));
    if (index>=0) return new Set(flow.steps.slice(0,index).filter(s=>s.command).map(s=>s.id));
  }
  return new Set<string>();
}

function supportsRetention(p: StudioProject, owner: string, target: string, expected: string) {
  const { retention, groups, policies } = p.rules;
  const value = retention.find(r=>r.id===owner)!.value;
  if (retention.some(r=>r.value.kind===value.kind && r.value.id===target)) return false;
  if (value.kind==='switch') return expected==='Switch';
  if (value.kind==='door') return expected==='Door';
  if (expected!=='RequestGroup') return false;
  if (value.kind==='feedback') return retention.some(r=>r.value.kind==='active' && r.value.id===target);
  if (value.kind==='waiting') {
    const key = groups.find(g=>g.id===target)?.operate;
    return !!key && !!policies.find(rule=>rule.door===key.door)?.[key.source].memory;
  }
  return true;
}

// Match the configured branch, including the release or takeover order.
// Other broken references can be repaired in either order. A valid edge
// constrains every remaining choice once it has been reconnected.
function caseTargets(p: StudioProject, gap: Gap) {
  const c=p.verification.cases.find(c=>c.id===gap.owner)!;
  const missing=new Set(p.sources.pending.filter(g=>g.owner===c.id).map(g=>g.field));
  const matches=(a:Hold,b:Hold,field:string)=>a.kind===b.kind &&
    (a.kind==='sensor' || b.kind==='switch' && (missing.has(field) || a.id===b.id));
  const choices=new Set<string>();
  for (const {goal} of validationTargets(p)) {
    if (c.branch!==goal.branch || !missing.has('/rule') && c.rule!==goal.rule) continue;
    if (c.branch==='holds' && goal.branch==='holds' &&
        (!matches(c.first,goal.first,'/first/id') || !matches(c.last,goal.last,'/last/id'))) continue;
    if (c.branch==='takeover' && goal.branch==='takeover' && (c.from!==goal.from || c.to!==goal.to)) continue;
    const value=getField(goal,gap.field);
    if (typeof value==='string') choices.add(value);
  }
  return choices;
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
  const doorKnown = (id:string) => vehicle.doors.some(d=>d.id===id);
  const compatible=kind==='VerificationCase' && caseTargets(p,gap);
  const preceding = kind==='Expectation' && field==='/expect/fromStep' && priorActions(p,owner);
  const needsSensor = field.includes('/obstructed/') ||
    field.startsWith('/scope/') && rules.logic.some(r=>r.id===owner && r.trigger==='sensor') ||
    field.endsWith('/id') && !!parent && typeof parent==='object' &&
      ('kind' in parent && parent.kind==='sensor' || 'event' in parent && parent.event==='sensor');
  function accepts(id: string) {
    if (Array.isArray(parent) && parent.includes(id)) return false;
    if (p.studio.installations?.some(r=>r.owner===id && r.status!=='present')) return false;
    if (preceding) return preceding.has(id);
    if (needsSensor) return devices.sensors.some(s=>s.door===id);
    if (kind==='PowerPolicy' && field==='/value/id') return supportsRetention(p,owner,id,expected);
    if (kind==='Selection' && field.startsWith('/selected/')) return p.scenarios.flows.some(f=>f.id===id);
    if (kind==='Flow' && field.startsWith('/related/')) return p.scenarios.scenes.some(s=>s.id===id);
    if (kind==='Step' && field==='/command/id' && parent && typeof parent==='object' && 'kind' in parent && parent.kind==='press')
      return p.scenarios.scenes.some(s=>s.buttons.includes(id));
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
    if (kind==='RequestGroup' && field==='/operate/door') {
      return expected==='Door' && rules.inputs.filter(r=>r.group===owner).every(r=>{
        const button = devices.buttons.find(b=>b.id===r.button);
        return !button || binding(p,button,owner,mountOf(button),id);
      });
    }
    if (field==='/door') {
      if (expected!=='Door') return false;
      if (policy) {
        const sensor = devices.sensors.find(s=>s.id===policy.sensorId);
        return !rules.policies.some(r=>r.door===id) &&
          (!sensor || !doorKnown(sensor.door) || sensor.door===id) &&
          !devices.sensors.some(s=>s.door===id && s.id!==sensor?.id && (!policy.sensor || !!sensor));
      }
      if (kind==='Obstruction') {
        const template = rules.policies.find(r=>r.sensorId===owner);
        return !devices.sensors.some(s=>s.door===id) && (!template || !doorKnown(template.door) || template.door===id) &&
          !rules.policies.some(r=>r.door===id && (!r.sensor || !!template && r!==template));
      }
      if (anchor) {
        // When both links are lost, choose the parent first. An existing
        // leaf still pins its parent even if the incoming order is damaged.
        const parent = vehicle.doors.find(d=>d.leaves.some(l=>l.id===anchor.leaf));
        if (parent && parent.id!==id) return false;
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
    if (compatible) return compatible.has(id);
    if (field.includes('/requires/') && field.endsWith('/id')) {
      const requires = getField(node,field.slice(0,field.lastIndexOf('/requires/')+'/requires'.length));
      return expected==='Switch' && Array.isArray(requires) && !requires.some(r=>r.id===id);
    }
    return true;
  }
  return objects.filter(item => item.kind === expected && item.id !== owner && accepts(item.id))
    .map(({ id, kind, node }) => ({ id, kind, name: 'name' in node ? (node.name as { zh: string }).zh : id }));
}
