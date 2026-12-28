import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { byId, type DemoFlow, type Words } from '@cv/core';
import { sampleCapabilities, type ExchangeSample, type ResourceReference } from '../packages/project/src/exchange';
import { inventory } from '../packages/project/src/exchange-map';
import { independentOrder } from './independent-order';

export const variants = ['complete', 'pending', 'unsupported'] as const;
export type Variant = typeof variants[number];
const text = (en: string, zh: string) => ({ en, zh });
const project = 'orbit-project';
const vehicle = 'vehicle';
const version = 'fleet3.1';

// Digests describe pinned built-ins, including the actual PCM file. Only
// data references are put in a project. None of this code enters its ZIP.
export function sampleResources(): ResourceReference[] {
  const entry = (id: string, type: ResourceReference['type'], path: string): ResourceReference => {
    const data = type === 'audio' ? readFileSync(path) : Buffer.from(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'));
    return { id, type, version, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  };
  return [
    entry('tone-1', 'audio', 'src/assets/buzzer.wav'),
    ...['body', 'vehicle', 'shell', 'render'].map(name => entry('geometry-' + name, 'geometry', 'packages/visuals/src/' + name + '.ts')),
    entry('flat-views', 'geometry', 'packages/visuals/src/Flat.tsx'),
    entry('phrases', 'phrases', 'apps/player/src/customer/messages.ts'),
    entry('notices', 'notices', 'LICENSE'),
  ];
}

// Authored outcomes, independent of current vehicle rules or observed traces.
function branchCase(branch: 'hit' | 'miss'): ExchangeSample['verification']['cases'][number] {
  const enabled = branch === 'hit';
  const id = 'case-tail-' + branch;
  return {
    id, rule: 'tail-permission', branch,
    sequence: {
      id: id + '-sequence', name: text('Engineering check ' + branch, '工程用例 ' + branch),
      related: ['S10'], initial: { power: true, on: enabled ? ['release-key'] : [], open: [], obstructed: [] },
      intervalMs: 1000, steps: [{
        id: id + '-press', name: text('Press the rear door pad', '按下末门内侧开门键'),
        timing: { kind: 'delay', ms: 100 }, command: { kind: 'press', id: 'tail-pad' },
        checks: [
          { id: id + '-motion', name: enabled ? text('Starts opening once', '开始开门一次') : text('No opening', '不启动开门'),
            expect: { kind: 'count', scope: 'caused', within: 500, target: { event: 'opening', id: 'tail' },
              count: enabled ? 1 : 0 } },
          { id: id + '-answer', name: enabled ? text('Request accepted', '请求受理') : text('Request rejected', '请求拒绝'),
            expect: { kind: 'count', scope: 'caused', within: 0,
              target: { event: enabled ? 'accepted' : 'rejected', id: 'tail-pad-call' }, count: 1 } },
        ],
      }],
    },
  };
}

function draft(): DemoFlow {
  return { id: 'private-trip', name: text('internal-only', '草稿专用'), related: ['S01'], intervalMs: 500,
    initial: { power: true, on: [], open: [], obstructed: [] }, steps: [{
      id: 'private-stop', name: text('Internal setup', '工程师专用'), command: { kind: 'press', id: 'blue-rail' },
      timing: { kind: 'delay', ms: 500 },
      checks: [{ id: 'private-lamp', name: text('Test lamp', '内部试灯'),
        expect: { kind: 'state', test: { kind: 'light', id: 'chime', on: true }, within: 100 } }],
    }] };
}

export function makeSample(variant: Variant = 'complete'): ExchangeSample {
  const o = independentOrder();
  const p: ExchangeSample = {
    manifest: {
      id: project, orderId: o.id, snapshot: 'orbit-save-9-' + variant, format: 3, minimumReader: 3,
      application: '0.1.0', revision: 2, workingSave: 9, deliveryRevision: null,
      parent: { project, snapshot: 'orbit-source-1', revision: 1 },
      engine: o.engine, player: o.player, resources: o.resources, customer: o.format,
      required: [...sampleCapabilities, ...(variant === 'unsupported' ? ['split-service-v2'] : [])],
    },
    order: { id: o.id, initial: o.initial, language: o.language, note: 'INSIDE-ORBIT · approval not granted',
      model: text('Orbit {length} · Airport shuttle', '环线 {length} 米机场摆渡车') },
    vehicle: { id: vehicle, layout: o.layout, body: o.body!,
      doors: o.doors.map(({ id, section, kind }) => ({ id, section, kind,
        leaves: Array.from({ length: Number(kind.at(-1)) }, (_, n) => ({ id: id + '-leaf-' + (n + 1) })) })),
      mounts: o.buttons.map(({ id, door, mount, leaf, u, height }) => ({
        id: 'mount-' + id, door, mount, u, height, leaf: leaf === null ? null : door + '-leaf-' + leaf,
      })),
    },
    devices: {
      types: (['switch', 'button', 'indicator', 'buzzer', 'obstruction'] as const)
        .map(role => ({ id: 'type-' + role, role, version })),
      switches: o.switches.map(s => ({ ...s, type: 'type-switch' })),
      channels: o.channels.map(c => ({ ...c, type: 'type-indicator' })),
      buzzer: { id: 'cab-buzzer', type: 'type-buzzer', sound: 'tone-1' },
      sensors: o.doors.filter(d => d.sensor).map(d => ({ id: 'beam-' + d.id, door: d.id, type: 'type-obstruction' })),
      buttons: o.buttons.map(({ id, name, service, quantity, backlight, symbol }) => ({
        id, name, service, quantity, backlight, symbol, type: 'type-button', mountId: 'mount-' + id, material: 'MATERIAL-417-' + id,
      })),
    },
    rules: {
      inputs: o.buttons.map(b => ({ id: 'input-' + b.id, button: b.id, group: b.group })),
      policies: o.doors.map(({ id, section: _section, kind: _kind, ...settings }) => ({
        id: 'policy-' + id, door: id, ...settings, sensorId: settings.sensor ? 'beam-' + id : null,
      })),
      groups: o.groups.map(g => ({ ...g, sound: g.sound && { ...g.sound, id: 'sound-' + g.id, device: 'cab-buzzer' } })),
      retention: o.retention.map(value => ({ id: 'retain-' + value.kind + '-' + value.id, value })), logic: o.rules,
    },
    scenarios: { id: 'selection', free: true, scenes: o.scenes, flows: [...o.flows, draft()], selected: o.flows.map(f => f.id) },
    translations: { entries: [] },
    verification: { version: 'casebook-1', cases: [branchCase('hit'), branchCase('miss')] },
    assets: { references: sampleResources() }, sources: { records: [], pending: [], overrides: [] },
  };
  const fields = inventory(p);
  for (const { id, node } of fields) {
    if (id !== o.id && !('name' in node)) continue;
    const model = id === o.id;
    const label = model ? o.model : (node as { id: string; name: Words }).name;
    p.translations.entries.push({ id: 'text-' + id, owner: id, field: model ? 'model' : 'name',
      parameter: model ? { owner: vehicle, token: 'length', unit: 'm' } : null,
      override: id === 'commute' ? label : null, reviewed: label, verified: true });
  }
  byId(p.scenarios.flows, 'commute').name = text('LOCKED-TEMPLATE', '基础短语');
  const all = inventory(p);
  const records = p.sources.records;
  for (const { id, path, kind } of all) {
    const manual = ['Text', 'Flow', 'Step', 'Expectation', 'VerificationCase'].includes(kind);
    const template = ['DeviceType', 'Asset'].includes(kind);
    records.push({ id: 'source-' + id, owner: id, field: '', current: path, state: 'verified',
      origin: manual ? 'manual' : template ? 'template' : 'specification',
      locator: (manual ? 'synthetic-worksheet/' : template ? 'built-in/' : 'synthetic-bill/') + id,
      version: template ? version : 'orbit-worksheet-2', reference: null, checkedValue: null,
      overridden: false, note: manual ? 'Manually authored synthetic input' : 'Checked against synthetic equipment list' });
  }
  const policy = byId(all, 'policy-centre');
  records.push({
    id: 'source-centre-delay', owner: policy.id, field: '/outside/close/ms', current: policy.path + '/outside/close/ms',
    origin: 'reference', version: 'reference-1', locator: 'reference-order/centre/outside',
    reference: 5000, checkedValue: 4100, overridden: true, state: 'verified', note: 'Airport shuttle door timing',
  });
  const label = byId(p.translations.entries, 'text-commute');
  for (const lang of ['en', 'zh'] as const) {
    const field = '/override/' + lang;
    records.push({ id: 'source-commute-' + lang, owner: label.id, field, current: byId(all, label.id).path + field,
      origin: 'template', version, locator: 'phrasebook/commute/' + lang, overridden: true,
      reference: byId(p.scenarios.flows, 'commute').name[lang], checkedValue: label.override![lang],
      state: 'verified', note: 'Reviewed bilingual wording for this order' });
  }
  if (variant === 'pending') {
    const field = '/outside/requires/0/id';
    const target = 'former-enable';
    byId(p.rules.policies, policy.id).outside.requires[0]!.id = target;
    p.sources.pending.push({ owner: policy.id, field, target, expected: 'Switch', reason: 'Reference switch needs mapping' });
    records.push({ id: 'source-missing-switch', owner: policy.id, field, current: policy.path + field,
      origin: 'reference', locator: 'reference-order/centre/outside/enable', version: 'reference-1',
      reference: 'release-key', checkedValue: target, state: 'pending', overridden: true, note: 'Do not silently substitute' });
  }
  p.sources.overrides = records.filter(r => r.overridden).map(r => r.id);
  return p;
}
