import { customerSchema, doorClearance, type Customer, type SceneCode, type Operation, type Condition, type EventMatch,
  type CustomerButton, type DemoFlow, type Initial } from './customer';
import { eventPolicies } from './condition-samples';
import { eventMatches, mapEventValue } from './event-values';
import { priorityIssues } from './priority';
import { byId } from './order';

export function supportedScenes(doors: Pick<Customer['doors'][number], 'id' | 'section'>[],
  b: Pick<CustomerButton, 'id' | 'door' | 'mount' | 'service' | 'symbol'>): SceneCode[] {
  const d = byId(doors, b.door, 'buttons.' + b.id + '.door');
  const rear = d.section === 'rear';
  if (b.service === 'alight') {
    if (b.symbol === 'stop') return [rear ? 'S11' : 'S01'];
    if (b.symbol === 'stroller') return [rear ? 'S12' : 'S03'];
    if (b.symbol === 'cane') return ['S04'];
    return ['S02'];
  }
  if (b.service === 'board') {
    if (b.symbol === 'combo') return ['S05', 'S13'];
    if (b.symbol === 'chair') return ['S05'];
    if (b.symbol === 'stroller') return ['S13'];
    return [];
  }
  if (b.symbol !== 'stop') return [];
  const place = doors.indexOf(d);
  const outside = ['leaf', 'body'].includes(b.mount);
  const code = (outside ? [null, 'S06', 'S07'] as const : [null, 'S08', 'S09', 'S10'] as const)[place];
  return code ? [code] : [];
}

export function applicableScenes(o: Customer) {
  const result: Partial<Record<SceneCode, string[]>> = {};
  for (const b of o.buttons) for (const code of supportedScenes(o.doors, b)) (result[code] ??= []).push(b.id);
  return result;
}

function fail(path: string, reason: string): never { throw new Error(path + ' · ' + reason); }
function unique(items: string[], path: string) {
  if (new Set(items).size !== items.length) fail(path, 'duplicate reference');
}
function requireSensor(o: Customer, door: string, path: string) {
  if (!byId(o.doors, door, path).sensor) fail(path, door + ' needs sensor');
}
export function validateInitial(o: Customer, initial: Initial, path: string) {
  for (const [key, items] of Object.entries(initial)) if (Array.isArray(items)) unique(items, path + '.' + key);
  for (const id of initial.open) byId(o.doors, id, path + '.open');
  for (const id of initial.on) byId(o.switches, id, path + '.on');
  for (const id of initial.obstructed) requireSensor(o, id, path + '.obstructed');
}

export function validateOperation(o: Customer, command: Operation, path = 'command') {
  if (command.kind === 'press') byId(o.buttons, command.id, path);
  if (command.kind === 'switch') byId(o.switches, command.id, path);
  if (command.kind === 'sensor') requireSensor(o, command.id, path);
  if (command.kind === 'door') byId(o.doors, command.id, path);
}

function validateCondition(o: Customer, c: Condition, path: string) {
  switch (c.kind) {
    case 'all': case 'any': {
      const keys = new Map<string, string>();
      for (const child of c.tests) {
        if (c.kind === 'all' && ('on' in child || 'phase' in child)) {
          const key = child.kind + ('id' in child ? ':' + child.id : '');
          const value = 'phase' in child ? child.phase : String(child.on);
          if (keys.has(key) && keys.get(key) !== value) fail(path, 'contradictory ' + key);
          keys.set(key, value);
        }
        validateCondition(o, child, path);
      }
      break;
    }
    case 'not': validateCondition(o, c.test, path); break;
    case 'sensor': requireSensor(o, c.id, path); break;
    case 'door': byId(o.doors, c.id, path); break;
    case 'light': byId(o.channels, c.id, path); break;
    case 'switch': byId(o.switches, c.id, path); break;
    case 'waiting': case 'request': byId(o.groups, c.id, path); break;
    case 'power': break;
  }
}

function checkTarget(o: Customer, match: EventMatch, path: string) {
  const { event, id } = match;
  // An unresolved value must never make a forbidden event appear absent.
  if (typeof match.value === 'string') mapEventValue(event, match.value, (key, collection) =>
    byId<{ id: string }>(o[collection], key, path + '.value').id);
  switch (event) {
    case 'pressed': case 'backlight': byId(o.buttons, id, path); break;
    case 'switched': byId(o.switches, id, path); break;
    case 'power': case 'cleared': if (id !== 'vehicle') fail(path, id); break;
    case 'sensor': requireSensor(o, id, path); break;
    case 'on': case 'off': byId(o.channels, id, path); break;
    case 'manual': case 'opening': case 'opened': case 'closing': case 'closed':
    case 'stopped': case 'timer': case 'cancel': case 'takeover': case 'protection': case 'held':
      byId(o.doors, id, path); break;
    case 'rule': case 'intent': byId(o.rules, id, path); break;
    case 'retime':
      if (!o.groups.some(g => g.id === id)) byId(o.groups.flatMap(g => g.lights), id, path);
      break;
    case 'demand': case 'withdraw': byId(o.groups.flatMap(g => g.lights), id, path); break;
    case 'rejected': case 'resumed':
      if (![...o.doors, ...o.groups, ...o.buttons].some(x => x.id === id)) fail(path, id);
      break;
    default: byId(o.groups, id, path);
  }
}

export function checkFlow(o: Customer, f: DemoFlow) {
  const prefix = 'flows.' + f.id;
  validateInitial(o, f.initial, prefix + '.initial');
  for (const id of f.related) byId(o.scenes, id, prefix + '.related');
  const targets = new Set(o.scenes.flatMap(scene => scene.buttons));
  const executed = new Set<string>();
  for (const s of f.steps) {
    const path = prefix + '.steps.' + s.id;
    if (s.command) validateOperation(o, s.command, path + '.command');
    if (s.command?.kind === 'press' && !targets.has(s.command.id))
      fail(path + '.command', s.command.id + ' has no selected scene');
    if (s.timing.kind === 'wait') {
      validateCondition(o, s.timing.test, path);
      if (s.timing.stableMs > s.timing.limitMs) fail(path, 'wait shorter than stable time');
    }
    for (const { id, expect } of s.checks) {
      const target = path + '.checks.' + id;
      if (!s.command && expect.kind !== 'state' && !(expect.kind === 'duration' && expect.fromStep)) fail(target, 'operation required');
      if (expect.kind === 'state') validateCondition(o, expect.test, target);
      for (const match of eventMatches(expect)) checkTarget(o, match, target);
      if (expect.kind === 'duration') {
        if (expect.fromStep && !executed.has(expect.fromStep)) fail(target, 'missing preceding action ' + expect.fromStep);
        if (expect.ms > expect.within + expect.tolerance) fail(target, 'observation too short');
      }
    }
    if (s.command) executed.add(s.id);
  }
}

export function validateBody(o: Pick<Customer, 'body' | 'layout'> & {
  doors: Pick<Customer['doors'][number], 'kind' | 'direction' | 'section'>[];
}) {
  if (o.doors.length !== Number(o.layout.at(-1))) fail('doors', o.layout);
  for (const [i, d] of o.doors.entries()) {
    if (d.section !== (o.layout.startsWith('artic') && i >= 2 ? 'rear' : 'front')) fail('doors.' + i, 'section');
    if (d.direction && (!o.body || d.kind.endsWith('2'))) fail('doors.' + i, 'invalid direction');
  }
  if (!o.body) return;
  const { sections, jointMm } = o.body;
  const articulated = o.layout.startsWith('artic');
  if (sections.length !== (articulated ? 2 : 1)) fail('body.sections', o.layout);
  if (articulated ? jointMm < 400 : jointMm !== 0) fail('body.jointMm', o.layout);
  sections.forEach(({ id, lengthMm, stationsMm, axlesMm }, n) => {
    const path = 'body.sections.' + n;
    const doors = o.doors.filter(d => d.section === id);
    if (id !== (n ? 'rear' : 'front') || stationsMm.length !== doors.length) fail(path, 'door count');
    let occupied = 0;
    for (const [i, x] of stationsMm.entries()) {
      if (x < 720 || lengthMm - x < 720 || i > 0 && x - stationsMm[i - 1]! < 1500)
        fail(path + '.stationsMm.' + i, 'overlap or boundary');
      const span = doorClearance(doors[i]!.kind, lengthMm - x, doors[i]!.direction);
      if (x - span.front < occupied || x + span.rear > lengthMm)
        fail(path + '.stationsMm.' + i, 'no sliding clearance');
      occupied = x + span.rear;
    }
    for (const [i, x] of axlesMm.entries()) {
      if (x < 560 || lengthMm - x < 560 || i > 0 && x - axlesMm[i - 1]! < 1140 ||
        stationsMm.some(at => Math.abs(at - x) < 1240)) fail(path + '.axlesMm.' + i, 'overlap or boundary');
    }
  });
}

function validateDevices(o: Customer) {
  const requirements = (items: { id: string }[], path: string) => {
    unique(items.map(x => x.id), path);
    for (const item of items) byId(o.switches, item.id, path);
  };
  // All bindings for the single physical STOP light share a channel.
  const duplicate = o.channels.filter(c => c.icon === 'driver')[1];
  if (duplicate) fail('channels.' + duplicate.id, 'duplicate driver output');
  for (const d of o.doors) {
    const path = 'doors.' + d.id;
    if (d.manual.memory) fail(path, 'manual.memory');
    unique(d.holds, path + '.holds');
    for (const key of d.holds) byId(o.switches, key, path + '.holds');
    for (const source of ['manual', 'inside', 'outside'] as const) {
      const p = d[source];
      requirements(p.requires, path + '.' + source);
      if (p.close) {
        if (!d.sensor) fail(path + '.' + source, 'automatic close requires a sensor');
        requirements(p.close.requires, path + '.' + source + '.close');
      }
    }
    for (const pair of d.takeover) if (pair.from === pair.to) fail(path, 'takeover');
  }
  for (const b of o.buttons) {
    const path = 'buttons.' + b.id;
    const door = byId(o.doors, b.door, path + '.door');
    if (b.mount === 'leaf' ? !b.leaf || b.leaf > Number(door.kind.at(-1)) : b.leaf !== null) fail(path, 'leaf');
    const group = byId(o.groups, b.group, path + '.group');
    if (b.service === 'door' && (group.operate?.door !== b.door ||
      group.operate.source !== (['leaf', 'body'].includes(b.mount) ? 'outside' : 'inside'))) fail(path, 'door binding');
  }
  for (const g of o.groups) {
    const path = 'groups.' + g.id;
    requirements(g.requires, path + '.requires');
    for (const id of g.clear) byId(o.doors, id, path + '.clear');
    if (g.operate) byId(o.doors, g.operate.door, path + '.operate');
    for (const id of g.linked) byId(o.buttons, id, path + '.linked');
    for (const lamp of g.lights) {
      byId(o.channels, lamp.channel, path + '.' + lamp.id + '.channel');
      if (lamp.residual && !lamp.ms) fail(path, 'unbounded residual');
    }
  }
  const allowed = applicableScenes(o);
  for (const scene of o.scenes) {
    unique(scene.buttons, scene.id);
    for (const id of scene.buttons) if (!allowed[scene.id]?.includes(id)) fail(scene.id, id);
  }
}

function validateLogic(o: Customer) {
  // Identical predicates can be checked at load time. Different predicates
  // can still coincide, so K3 resolves actual hits again at the input edge.
  for (const rule of o.rules) {
    const path = 'rules.' + rule.id;
    validateCondition(o, rule.when, path);
    for (const id of rule.scope) {
      if (rule.trigger === 'power') {
        if (id !== 'vehicle') fail(path, 'power scope');
      } else if (rule.trigger === 'press') byId(o.buttons, id, path);
      else if (rule.trigger === 'switch') byId(o.switches, id, path);
      else if (rule.trigger === 'sensor') requireSensor(o, id, path);
      else byId(o.doors, id, path);
    }
    for (const actions of [rule.hit, rule.miss]) {
      const seen = new Map<string, string>();
      for (const action of actions) {
        if (['open', 'close'].includes(action.kind)) byId(o.doors, action.id, path);
        else byId(o.groups, action.id, path);
        if (seen.has(action.id) && seen.get(action.id) !== action.kind) fail(path, 'conflicting intents');
        seen.set(action.id, action.kind);
      }
    }
  }
  const conflict = priorityIssues(o.rules, undefined, true, eventPolicies(o.groups,o.retention,o.doors)).find(issue => !issue.partial);
  if (conflict) fail('rules.' + conflict.rules[0], 'conflicting intents for ' + conflict.target);
  unique(o.retention.map(p => p.kind + '.' + p.id), 'retention');
  for (const p of o.retention) {
    const path = 'retention.' + p.kind + '.' + p.id;
    if (p.kind === 'door') byId(o.doors, p.id, path);
    else if (p.kind === 'switch') byId(o.switches, p.id, path);
    else {
      const g = byId(o.groups, p.id, path);
      if (p.kind === 'waiting' && (!g.operate || !byId(o.doors, g.operate.door)[g.operate.source].memory))
        fail(path, 'memory unavailable');
      if (p.kind === 'feedback' && !o.retention.some(x => x.kind === 'active' && x.id === p.id))
        fail(path, 'missing active dependency');
    }
    if (p.kind === 'waiting' || p.kind === 'door') {
      if (p.resume === 'restore') fail(path, 'requires permission check or new input');
    } else if (p.resume !== 'restore') fail(path, 'invalid restoration');
  }
}

export function parseCustomer(input: unknown): Customer {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    fail(issue.path.join('.') || 'order', issue.message);
  }
  const o = parsed.data;
  const seen = new Set([o.id, 'vehicle']);
  for (const objects of [o.doors, o.buttons, o.groups, o.switches, o.channels, o.scenes, o.rules,
    ...o.groups.map(g => g.lights), o.flows, ...o.flows.map(f => f.steps),
    ...o.flows.flatMap(f => f.steps.map(s => s.checks))]) {
    for (const item of objects) {
      if (seen.has(item.id)) fail('duplicate id', item.id);
      seen.add(item.id);
    }
  }
  if (o.captions) {
    const keys = new Set<string>();
    for (const b of o.buttons) keys.add(b.id+'#location');
    for (const s of o.switches) keys.add(s.id+'#permission');
    keys.add(o.id+'#permission');
    for (const c of o.channels) keys.add(c.id+'#feedback');
    for (const f of o.flows) {
      keys.add(f.id+'#initial');
      for (const s of f.steps) {
        if (s.timing.kind==='wait') keys.add(s.id+'#timeout');
        for (const c of s.checks) keys.add(c.id+'#difference');
      }
    }
    for (const c of o.captions) {
      if (!keys.delete(c.owner+'#'+c.field)) fail('captions',c.owner+' · duplicate or unsupported field');
    }
  }
  validateBody(o);
  validateDevices(o);
  validateInitial(o, o.initial, 'initial');
  validateLogic(o);
  for (const f of o.flows) checkFlow(o, f);
  return o;
}

export class CustomerPayloadSizeError extends Error {}

export function parseCustomerPayload(value: string | null) {
  if (!value) fail('order', 'invalid length');
  if (value.length > 64_000_000) throw new CustomerPayloadSizeError('order · invalid length · limit 64,000,000');
  return parseCustomer(JSON.parse(decodeURIComponent(value)));
}
