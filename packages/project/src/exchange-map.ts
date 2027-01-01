import { type DemoFlow, type ServiceDoor } from '@cv/core';
import type { Profile, IconData } from './profile-contract';
import type { CheckCase } from './verification-contract';
import type { Wording } from './wording-contract';
import type { ExchangeSample } from './exchange-contract';

export type EngineeringGraph = Omit<ExchangeSample, 'manifest' | 'vehicle' | 'verification'> & {
  verification: { version:string; cases:CheckCase[] };
  vehicle: Omit<ExchangeSample['vehicle'], 'doors'> & {
    doors: (ExchangeSample['vehicle']['doors'][number] & Pick<ServiceDoor,'direction'>)[];
  };
  assets: ExchangeSample['assets'] & { icons?: IconData[] | undefined };
  studio?: { wording?: Wording[] | undefined; profiles?: Profile[] | undefined; inactiveScenes?: ExchangeSample['scenarios']['scenes'] | undefined };
  manifest: Pick<ExchangeSample['manifest'], 'id' | 'player' | 'resources' | 'engine' | 'customer'>;
};
type ObjectRecord = { id: string };
export type Location = {
  id: string; kind: string; task: string; path: string; customer: string[]; excluded: string | null;
};
type Located = Location & { node: ObjectRecord };
export type Reference = { at: string; target: string };
export type Mapping = Location & { source: string; references: Reference[] };

// Pointers are into the named JSON members and the decoded customer object.
// No generated index is embedded in the customer file.
export function inventory(p: EngineeringGraph) {
  const items: Located[] = [];
  const ids = new Set<string>();
  const add = (node: ObjectRecord, kind: string, task: string, path: string, customer: string[],
    why = 'engineering metadata') => {
    if (ids.has(node.id)) throw new Error('Duplicate engineering identity ' + node.id);
    ids.add(node.id);
    items.push({ node, id: node.id, kind, task, path, customer, excluded: customer.length ? null : why });
  };
  const { vehicle, devices, rules, scenarios } = p;
  add(p.manifest, 'Project', 'M4-06', 'manifest.json#', ['/format', '/engine', '/player', '/resources']);
  add(p.order, 'Order', 'M4-04', 'order.json#', ['/id', '/model', '/language', '/initial']);
  add(vehicle, 'Vehicle', 'M4-10', 'vehicle.json#', ['/layout', '/body']);
  vehicle.body.sections.forEach((s, i) =>
    add(s, 'Section', 'M4-10', 'vehicle.json#/body/sections/' + i, ['/body/sections/' + i]));
  vehicle.doors.forEach((d, i) => {
    const at = 'vehicle.json#/doors/' + i;
    add(d, 'Door', 'M4-11', at, ['/doors/' + i]);
    d.leaves.forEach((leaf, k) => add(leaf, 'Leaf', 'M4-11', at + '/leaves/' + k, ['/doors/' + i + '/kind']));
  });
  vehicle.mounts.forEach((m, i) => {
    const paths = devices.buttons.flatMap((b, k) => b.mountId === m.id ?
      ['door', 'mount', 'height', 'u', 'leaf'].map(f => '/buttons/' + k + '/' + f) : []);
    add(m, 'MountZone', 'M4-12', 'vehicle.json#/mounts/' + i, paths, 'unused mount');
  });
  devices.types.forEach((o, i) => add(o, 'DeviceType', 'M4-13', 'devices.json#/types/' + i, []));
  devices.buttons.forEach((o, i) =>
    add(o, 'Button', 'M5-02', 'devices.json#/buttons/' + i, ['/buttons/' + i]));
  devices.switches.forEach((o, i) =>
    add(o, 'Switch', 'M4-14', 'devices.json#/switches/' + i, ['/switches/' + i]));
  devices.channels.forEach((o, i) =>
    add(o, 'Channel', 'M5-06', 'devices.json#/channels/' + i, ['/channels/' + i]));
  const station = (door: string) => '/doors/' + vehicle.doors.findIndex(d => d.id === door);
  devices.sensors.forEach((o, i) =>
    add(o, 'Obstruction', 'M5-12', 'devices.json#/sensors/' + i, [station(o.door) + '/sensor']));
  add(devices.buzzer, 'Buzzer', 'M5-05', 'devices.json#/buzzer', ['/resources']);
  rules.inputs.forEach((x, i) => add(x, 'InputBinding', 'M5-03', 'rules.json#/inputs/' + i,
    ['/buttons/' + devices.buttons.findIndex(b => b.id === x.button) + '/group']));
  rules.policies.forEach((o, i) => add(o, 'DoorPolicy', 'M5-10–12', 'rules.json#/policies/' + i,
    ['manual', 'outside', 'inside', 'openingMs', 'closingMs', 'sensor', 'holds', 'takeover']
      .map(f => station(o.door) + '/' + f)));
  rules.groups.forEach((g, i) => {
    const at = 'rules.json#/groups/' + i;
    const dest = '/groups/' + i;
    add(g, 'RequestGroup', 'M5-04', at, [dest]);
    g.lights.forEach((lamp, k) =>
      add(lamp, 'FeedbackBinding', 'M5-05', at + '/lights/' + k, [dest + '/lights/' + k]));
    if (g.sound) add(g.sound, 'SoundBinding', 'M5-05', at + '/sound', [dest + '/sound']);
  });
  rules.logic.forEach((o, i) => add(o, 'Rule', 'M5-07–09', 'rules.json#/logic/' + i, ['/rules/' + i]));
  rules.retention.forEach((o, i) =>
    add(o, 'PowerPolicy', 'M5-13', 'rules.json#/retention/' + i, ['/retention/' + i]));
  add(scenarios, 'Selection', 'M6-01', 'scenarios.json#', ['/flows', '/scenes']);
  scenarios.scenes.forEach((o, i) => add(o, 'Scene', 'M5-03', 'scenarios.json#/scenes/' + i, ['/scenes/' + i]));
  p.studio?.inactiveScenes?.forEach((o, i) =>
    add(o, 'Scene', 'M4-15', 'studio.json#/inactiveScenes/' + i, [], 'inactive scene'));
  function flow(o: DemoFlow, at: string, selected: number, reason: string) {
    const dest = (suffix: string) => selected < 0 ? [] : ['/flows/' + selected + suffix];
    add(o, 'Flow', 'M6-01', at, dest(''), reason);
    o.steps.forEach((s, i) => {
      const path = '/steps/' + i;
      add(s, 'Step', 'M6-02', at + path, dest(path), reason);
      s.checks.forEach((c, k) => {
        const field = path + '/checks/' + k;
        add(c, 'Expectation', 'M6-03', at + field, dest(field), reason);
      });
    });
  }
  scenarios.flows.forEach((o, i) =>
    flow(o, 'scenarios.json#/flows/' + i, scenarios.selected.indexOf(o.id), 'unselected flow'));
  p.verification.cases.forEach((c, i) => {
    const at = 'verification.json#/cases/' + i;
    add(c, 'VerificationCase', 'M6-12', at, [], 'independent engineering case');
    flow(c.sequence, at + '/sequence', -1, 'independent engineering case');
  });
  p.assets.references.forEach((o, i) =>
    add(o, 'Asset', 'M5-05', 'assets/references.json#/references/' + i, ['/resources']));
  p.assets.icons?.forEach((o, i) => add(o, 'Asset', 'M4-14', 'assets/references.json#/icons/' + i, [], 'source bitmap'));
  p.studio?.profiles?.forEach((o, i) => add(o, 'DeviceProfile', 'M4-14', 'studio.json#/profiles/' + i,
    o.face ? ['/buttons/' + devices.buttons.findIndex(b => b.id === o.owner) + '/face'] : [], 'internal device details'));
  const named = new Map(items.map(item => [item.id, item]));
  p.translations.entries.forEach((o, i) => {
    const owner = named.get(o.owner);
    if (!owner) throw Error('text owner · ' + o.owner);
    const paths = o.field === 'model' ? ['/model'] : owner.customer.map(path => path + '/name');
    add(o, 'Text', 'M6-07–08', 'translations.json#/entries/' + i, paths, owner.excluded ?? 'engineering text');
  });
  return items;
}

// Only declared reference fields and containment are edges. Names, material
// numbers, arbitrary text and provenance labels are never guessed as IDs.
const links = new Set(['id', 'orderId', 'project', 'door', 'section', 'leaf', 'mountId', 'sensorId', 'sound', 'device', 'asset',
  'channel', 'button', 'group', 'owner', 'rule', 'fromStep', 'scope', 'clear', 'linked', 'holds', 'related',
  'selected', 'buttons', 'obstructed', 'open', 'on']);

export function references(items: Located[], entry: Located, nodes = new Set(items.map(i => i.node as object))) {
  const refs: Reference[] = [];
  function walk(value: unknown, key: string, at: string) {
    if (Array.isArray(value)) {
      value.forEach((v, k) => walk(v, key, at + '/' + k));
    } else if (value !== null && typeof value === 'object') {
      if (value !== entry.node && nodes.has(value)) {
        refs.push({ at: at + '/id', target: (value as ObjectRecord).id });
        return;
      }
      for (const [field, child] of Object.entries(value)) {
        if (field === 'id' && value === entry.node) continue;
        // A scope on an observation is an enum, a rule scope is an ID list.
        if (field === 'scope' && typeof child === 'string') continue;
        walk(child, field, at + '/' + field);
      }
    } else if (typeof value === 'string' && (links.has(key) || key === 'type' && at.startsWith('devices.json#'))) {
      refs.push({ at, target: value });
    }
  }
  walk(entry.node, '', entry.path);
  return refs;
}
