import { byId, checkFlow, demoSchema, parseCustomer, type Caption, type Customer, type Words } from '@cv/core';
import { exchangeSchema, sampleCapabilities, type ExchangeSample, type ResourceReference } from './exchange-contract';
import { applyWording, wordCatalog, type WordRow } from './wording';
import { publicFace } from './profile-contract';
import { inventory, references, type EngineeringGraph, type Mapping } from './exchange-map';

export type { ExchangeSample, ResourceReference } from './exchange-contract';
export { sampleCapabilities } from './exchange-contract';

// This is an in-memory contract for the known handoff fixtures. It never
// opens, upgrades, repairs or writes a user's project.
function requireValue(ok: unknown, location: string): asserts ok {
  if (!ok) throw new Error('Engineering sample · ' + location);
}
function unique(values: string[], path: string) {
  requireValue(values.length === new Set(values).size, path + ' · duplicate');
}
function one<T>(values: T[], path: string) {
  requireValue(values.length === 1, path + ' · expected one');
  return values[0]!;
}

type Items = ReturnType<typeof inventory>;
function index(p: ExchangeSample, items: Items) {
  const { records, pending, overrides } = p.sources;
  unique(overrides, 'sources.overrides');
  requireValue(records.filter(r => r.overridden).length === overrides.length &&
    overrides.every(id => byId(records, id, 'sources.overrides').overridden), 'sources.overrides');
  unique([...items, ...records].map(x => x.id), 'identities');
  unique(records.map(r => r.owner + '#' + r.field), 'sources');
  const known = new Set(items.map(x => x.id));
  const gaps: string[] = [];
  const objects: Mapping[] = [];
  for (const { node, ...row } of items) {
    const entry = byId(items, node.id);
    const edges = references(items, entry);
    for (const edge of edges) {
      if (known.has(edge.target)) continue;
      const issue = pending.find(t => t.owner === row.id && row.path + t.field === edge.at && t.target === edge.target);
      requireValue(issue, edge.at + ' → ' + edge.target);
      const original = records.find(r => r.owner === row.id && r.field === issue.field);
      requireValue(original?.state === 'pending' && original.checkedValue === issue.target, edge.at);
      gaps.push(edge.at + ' → ' + edge.target);
    }
    const i = records.findIndex(r => r.owner === row.id && r.field === '');
    requireValue(i >= 0, 'sources · ' + row.id);
    objects.push({ ...row, source: 'sources.json#/records/' + i, references: edges });
  }
  requireValue(gaps.length === pending.length, 'sources.pending · orphan');
  for (const r of records) {
    const owner = byId(items, r.owner, 'sources.owner');
    requireValue(r.current === owner.path + r.field, 'sources.current · ' + r.id);
    if (r.field) {
      requireValue(/^([/][A-Za-z0-9_-]+)+$/.test(r.field), 'sources.field · ' + r.id);
      let value: unknown = owner.node;
      for (const part of r.field.slice(1).split('/')) {
        requireValue(value && typeof value === 'object' && Object.hasOwn(value, part), r.current);
        value = (value as Record<string, unknown>)[part];
      }
      requireValue(value === r.checkedValue, r.current + ' · review is stale');
    }
    if (r.state !== 'verified') requireValue(pending.some(t =>
      t.owner === r.owner && t.field === r.field), 'sources.state · ' + r.id);
    if (r.overridden) requireValue(r.reference !== null && r.reference !== r.checkedValue, 'reference · ' + r.id);
  }
  return { objects, gaps };
}

// Resolve the two reviewed strings on the parsed copy only. A changed
// upstream parameter, missing side or pending review invalidates a label.
function resolveText(p: EngineeringGraph, items: Items) {
  const labels = p.translations.entries;
  // A large order has tens of thousands of translated steps and
  // observations. Resolve each owner once, retaining uniqueness checks.
  const byOwner = new Map(labels.map(t=>[t.owner,t]));
  requireValue(byOwner.size===labels.length,'translations · duplicate owner');
  const sources = new Map<string,EngineeringGraph['sources']['records']>();
  for (const r of p.sources.records) {
    if (r.field!=='/override/en' && r.field!=='/override/zh') continue;
    const rows = sources.get(r.owner) ?? [];
    rows.push(r);
    sources.set(r.owner,rows);
  }
  const owners = items.filter(x => x.kind === 'Order' || 'name' in x.node);
  requireValue(owners.length === labels.length, 'translations · incomplete');
  const length = (p.vehicle.body.sections.reduce((n, s) => n + s.lengthMm, 0) + p.vehicle.body.jointMm) / 1000;
  for (const { node, id, kind } of owners) {
    const field = kind === 'Order' ? 'model' : 'name';
    const text = byOwner.get(id);
    requireValue(text && text.field===field, 'translations · ' + id);
    const owner = node as unknown as Record<typeof field, Words>;
    requireValue(text.verified, text.id);
    const base = text.override ?? owner[field];
    for (const lang of ['en', 'zh'] as const) {
      if (text.override) {
        const source = one((sources.get(text.id) ?? []).filter(r =>
          r.field === '/override/' + lang), text.id + ' · override source');
        requireValue(source.overridden && source.reference === owner[field][lang], text.id + ' · template changed');
      }
      let value = base[lang];
      if (text.parameter) {
        requireValue(text.parameter.owner === p.vehicle.id && value.includes('{length}'), text.id);
        value = value.replaceAll('{length}', String(length));
      }
      requireValue(!/\{[^}]+\}/.test(value) && value === text.reviewed[lang], text.id + ' · ' + lang);
    }
    owner[field] = text.reviewed;
  }
}

function compile(p: EngineeringGraph, only?: string) {
  const { manifest: m, order, vehicle, devices, rules, scenarios } = p;
  const role = (id: string, kind: string) => {
    const type = byId(devices.types, id, 'devices.types');
    requireValue(type.role === kind && type.version === m.resources, id);
  };
  role(devices.buzzer.type, 'buzzer');
  requireValue(byId(p.assets.references, devices.buzzer.sound).type === 'audio', 'buzzer.sound');
  requireValue(rules.policies.length === vehicle.doors.length, 'policies');
  requireValue(devices.sensors.length === rules.policies.filter(d => d.sensor).length, 'sensors');
  requireValue(rules.inputs.length === devices.buttons.length, 'input bindings');
  const doors = vehicle.doors.map(d => {
    const a = one(rules.policies.filter(x => x.door === d.id), d.id + ' policy');
    requireValue(d.leaves.length === Number(d.kind.at(-1)), d.id + ' leaves');
    if (a.sensor) {
      requireValue(a.sensorId, a.id + ' sensor');
      const device = byId(devices.sensors, a.sensorId);
      requireValue(device.door === d.id, device.id);
      role(device.type, 'obstruction');
    } else requireValue(a.sensorId === null, a.id);
    return { id: d.id, section: d.section, kind: d.kind, ...(d.direction ? { direction: d.direction } : {}), openingMs: a.openingMs, closingMs: a.closingMs,
      holds: a.holds, sensor: a.sensor, manual: a.manual, inside: a.inside, outside: a.outside, takeover: a.takeover };
  });
  const buttons = devices.buttons.map(b => {
    role(b.type, 'button');
    const input = one(rules.inputs.filter(x => x.button === b.id), b.id + ' input');
    const mount = byId(vehicle.mounts, b.mountId);
    const door = byId(vehicle.doors, mount.door);
    const leaf = mount.leaf === null ? null : door.leaves.findIndex(x => x.id === mount.leaf) + 1;
    requireValue(leaf !== 0, mount.id + ' · different parent');
    const face = publicFace(p.studio?.profiles?.find(r => r.owner === b.id)?.face ?? null, p.assets.icons);
    return { id: b.id, name: b.name, ...(face ? { face } : {}), group: input.group, service: b.service, quantity: b.quantity,
      symbol: b.symbol, backlight: b.backlight, door: mount.door, mount: mount.mount, u: mount.u, height: mount.height, leaf };
  });
  const groups = rules.groups.map(g => {
    const s = g.sound;
    if (s) requireValue(s.device === devices.buzzer.id, s.id);
    return { id: g.id, name: g.name, requires: g.requires, clear: g.clear, at: g.at, whenOpenMs: g.whenOpenMs,
      onClosing: g.onClosing, operate: g.operate, repeat: g.repeat, linked: g.linked, lights: g.lights,
      sound: s && { ms: s.ms, count: s.count, gapMs: s.gapMs, overlap: s.overlap } };
  });
  const vehicleData = {
    format: m.customer, engine: m.engine, player: m.player, resources: m.resources,
    id: order.id, model: order.model, language: order.language, initial: order.initial, layout: vehicle.layout,
    body: vehicle.body, doors, buttons, groups,
    switches: devices.switches.map(s => { role(s.type, 'switch'); return { id: s.id, name: s.name, kind: s.kind }; }),
    channels: devices.channels.map(c => { role(c.type, 'indicator'); return { id: c.id, icon: c.icon }; }),
    scenes: scenarios.scenes, rules: rules.logic, retention: rules.retention.map(x => x.value),
  };
  if (only !== undefined) {
    const flows = only ? [byId(scenarios.flows, only)] : [];
    return parseCustomer({ ...vehicleData, flows });
  }
  for (const f of scenarios.flows) {
    if (!f.steps.length || f.steps.some(s => !s.checks.length)) throw Error(f.name.zh + ' · 请补齐步骤与人工预期');
  }
  // Format 3 handoff fixtures require complete legacy rule branches.
  // Format 4 case drafts are verified separately against the projected vehicle.
  if (!p.studio) for (const c of p.verification.cases) {
    const rule = byId(rules.logic, c.rule, 'verification.rule');
    requireValue((c.branch==='hit'||c.branch==='miss') && rule[c.branch].length, c.id + ' · empty branch');
  }
  // Validate the engineering graph first, then build a distinct allowlisted
  // payload. Cases are checked against the identical vehicle dependencies.
  parseCustomer({ ...vehicleData, flows: [...scenarios.flows, ...(p.studio?[]:p.verification.cases.map(c => c.sequence))] });
  unique(scenarios.selected, 'scenarios.selected');
  return parseCustomer({ ...vehicleData, flows: scenarios.selected.map(id => byId(scenarios.flows, id)) });
}

// Resolve the same projection once per batch. Invalid individual drafts
// are reported separately and never injected as playable customer flows.
export function batchPrograms(data:EngineeringGraph, issues:Map<string,string>) {
  const p=structuredClone({...data,verification:{version:data.verification.version,cases:data.verification.cases}});
  const common:WordRow[]=[];
  const byFlow=new Map<string,WordRow[]>();
  if(p.studio?.wording?.length) for(const row of wordCatalog(p)) {
    if(!row.flow) common.push(row);
    else {
      const list=byFlow.get(row.flow)??[];
      list.push(row);
      byFlow.set(row.flow,list);
    }
  }
  resolveText(p,inventory(p));
  const vehicle=compile(p,'');
  if(common.length) applyWording(p,vehicle,common);
  const customer={...vehicle,flows:[] as Customer['flows']};
  const selected=new Set(p.scenarios.selected);
  const captions=new Map<string,Caption[]>();
  const programs=[
    ...p.scenarios.flows.map(f=>({owner:f.id,flow:f})),
    ...p.verification.cases.map(c=>({owner:c.id,flow:c.sequence})),
  ];
  for(const {owner,flow} of programs) {
    try {
      if(!flow.steps.length || flow.steps.some(s=>!s.checks.length)) throw Error('请补齐步骤与独立预期');
      demoSchema.parse(flow);
      checkFlow(vehicle,flow);
      const words=byFlow.get(flow.id);
      if(words) {
        const one={...vehicle,flows:[flow],captions:[] as Caption[]};
        applyWording(p,one,words);
        captions.set(flow.id,one.captions);
      }
    } catch(e){issues.set(owner,String(e).slice(0,320));}
  }
  for(const id of selected) {
    if(issues.has(id)) continue;
    const flow=byId(p.scenarios.flows,id);
    customer.flows.push(flow);
    const extra=captions.get(id);
    if(extra?.length) customer.captions=[...customer.captions??[],...extra];
  }
  return {vehicle,customer,programs,captions};
}

// Editing an observation needs valid business targets, even while unrelated
// translations and other recordings are waiting for review.
export function sequenceTargets(data: EngineeringGraph) {
  return compile(data, '');
}

// Used only after validation. Text resolution mutates a private copy.
export function compileGraph(data: EngineeringGraph, only?: string) {
  const p = structuredClone(data);
  const rows=p.studio?.wording?.length?wordCatalog(p):null;
  resolveText(p, inventory(p));
  const customer=compile(p, only);
  if (!rows) return customer;
  applyWording(p,customer,rows);
  return parseCustomer(customer);
}

export function inspectSample(data: unknown, available: ResourceReference[]) {
  const p = exchangeSchema.parse(data);
  const m = p.manifest;
  requireValue(m.orderId === p.order.id && m.parent.project === m.id &&
    m.snapshot !== m.parent.snapshot && m.parent.revision < m.revision, 'manifest · identity');
  unique(m.required, 'manifest.required');
  for (const name of sampleCapabilities) requireValue(m.required.includes(name), 'manifest.required · ' + name);
  const unsupported = m.required.filter(c => !sampleCapabilities.some(s => s === c));
  requireValue(available.length === p.assets.references.length, 'assets · missing resource');
  for (const a of p.assets.references) {
    const found = byId(available, a.id, 'assets');
    requireValue(a.sha256 === found.sha256 && a.bytes === found.bytes &&
      a.type === found.type && a.version === found.version, 'assets · ' + a.id);
  }
  const items = inventory(p);
  const { objects, gaps } = index(p, items);
  if (unsupported.length) return { state: 'unsupported', gaps: unsupported, objects } as const;
  if (gaps.length) return { state: 'pending', gaps, objects } as const;
  resolveText(p, items);
  return { state: 'ready', objects, gaps, customer: compile(p) } as const;
}

export function projectSample(data: unknown, available: ResourceReference[]): Customer {
  const result = inspectSample(data, available);
  if (result.state !== 'ready') throw new Error(result.gaps.join(', '));
  return result.customer;
}
