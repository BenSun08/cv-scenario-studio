import { customerSchema, id, validateBody } from '@cv/core';
import { z } from 'zod';
import { exchangeSchema, sampleCapabilities, type ResourceReference } from './exchange-contract';
import {
  iconSchema, profileCapability, profileSchema, verifyIcons, matchesResource, templateAsset, templateCapability,
  type Profile, type TemplateRole,
} from './profile-contract';
import { caseSchema, draftSequence, recordSchema, verificationCapability } from './verification-contract';
export { draftSequence } from './verification-contract';
import { wordingCapability, wordingSchema } from './wording-contract';
import { ruleInfo, ruleCapability } from './rule-contract';
import { inventory, references } from './exchange-map';
import { readMembers, writeMembers } from './engineering-zip';

export { maxEngineeringBytes } from './engineering-zip';
export type { ResourceReference } from './exchange-contract';
export { sampleCapabilities } from './exchange-contract';

const summary = z.object({ id, orderId: id, snapshot: id, workingSave: z.int().nonnegative(), revision: z.int().positive(),
  format: z.int().positive(), minimumReader: z.int().positive() });
const manifest = exchangeSchema.shape.manifest.extend({
  format: z.literal(4), minimumReader: z.literal(4), workingSave: z.int().nonnegative(),
  parent: exchangeSchema.shape.manifest.shape.parent.nullable(),
});
const { vehicle, devices, rules, translations } = exchangeSchema.shape;
const removed = z.strictObject({
  id,
  value: z.union([devices.shape.buttons.element, devices.shape.switches.element,
    devices.shape.channels.element, devices.shape.sensors.element]),
  mount: vehicle.shape.mounts.element.optional(),
  input: rules.shape.inputs.element.optional(),
  texts: translations.shape.entries, profile: profileSchema.optional(),
});
const door = vehicle.shape.doors.element.extend({ direction: customerSchema.shape.doors.element.shape.direction });
export const studioSchema = exchangeSchema.extend({
  manifest,
  verification: exchangeSchema.shape.verification.extend({
    cases:z.array(caseSchema).max(4096), records:z.array(recordSchema).max(8192).optional(),
  }),
  scenarios: exchangeSchema.shape.scenarios.extend({ flows: z.array(draftSequence).max(4096) }),
  assets: exchangeSchema.shape.assets.extend({ icons: z.array(iconSchema).max(4096).optional() }),
  vehicle: vehicle.extend({ doors: z.array(door).min(2).max(4) }),
  studio: z.strictObject({
    history: z.array(id), savedAt: z.iso.datetime().nullable(),
    inactiveScenes: exchangeSchema.shape.scenarios.shape.scenes.optional(),
    profiles: z.array(profileSchema).max(4096).optional(),
    removed: z.array(removed).optional(),
    formerDoors: z.array(z.strictObject({ door, positionMm: z.int().positive(), layout: vehicle.shape.layout })).optional(),
    previousFields: exchangeSchema.shape.sources.shape.records.optional(),
    number: z.string().trim().min(1).max(100).optional(),
    reference: exchangeSchema.shape.manifest.shape.parent.optional(),
    referenceDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    recheck: z.array(id).optional(),
    wording: z.array(wordingSchema).max(200000).optional(),
    ruleInfo: z.array(ruleInfo).max(4096).optional(),
    mapping: z.array(z.strictObject({ from: id, to: id })).optional(),
    installations: z.array(z.strictObject({
      owner: id, status: z.enum(['present', 'absent', 'unknown']), quantity: z.int().positive().nullable(),
    })).optional(),
    initialSource: z.strictObject({ before: exchangeSchema.shape.order.shape.initial,
      after: exchangeSchema.shape.order.shape.initial, origin: z.literal('manual') }).optional(),
  }),
});
export type StudioProject = z.infer<typeof studioSchema>;
export type OpenProject = {
  status: 'ready' | 'pending'; sourceFormat: 3 | 4; project: StudioProject; issues: string[];
};
export type EngineeringFile = OpenProject | {
  status: 'protected'; summary: z.infer<typeof summary>; issues: string[];
};

function check(ok: unknown, path: string): asserts ok {
  if (!ok) throw Error('工程结构错误 · ' + path);
}
function unique(ids: string[], path: string) {
  const set = new Set(ids);
  check(set.size === ids.length, path);
  return set;
}

function resourceGaps(p: StudioProject, available: ResourceReference[]) {
  const required = unique(p.manifest.required, 'manifest.required');
  for (const c of sampleCapabilities) check(required.has(c), 'manifest.required · ' + c);
  const issues = [...required].filter(c => c !== profileCapability && c !== templateCapability && c !== ruleCapability && c !== wordingCapability && c !== verificationCapability && !sampleCapabilities.some(known => c === known)).map(c => '需要能力 ' + c);
  const assets = p.assets.references;
  unique(assets.map(a => a.id), 'assets/references');
  for (const a of assets) {
    check(a.bytes <= 16 * 1024 ** 2, 'assets · ' + a.id);
    if (!available.some(r => matchesResource(r,a)))
      issues.push('请使用含标准资源 ' + a.id + ' · ' + a.version + ' · ' + a.sha256 + ' 的兼容程序包');
  }
  if (p.vehicle.doors.some(d => d.direction) && !assets.some(r => r.id === 'extension-panels-4'))
    issues.push('清单缺少明确门运动方向的资源 · extension-panels-4');
  for (const a of available) if (!a.id.startsWith('extension-') && !assets.some(r => r.id === a.id)) issues.push('清单缺少 ' + a.id + ' · ' + a.version);
  return issues;
}

function checkTemplate(p: StudioProject, profile: Profile, role: TemplateRole) {
  const t = profile.template;
  if (!t) return;
  const at = '单设备模板 · ' + profile.owner;
  check(t.role === role && t.code === 'T1-' + role && (role === 'button') === !!t.values.face, at);
  check(!t.values.face?.asset, at);
  const dependencies = unique(t.required, at);
  check(dependencies.has(profileCapability) && dependencies.has(templateCapability) &&
    t.required.every(id => p.manifest.required.includes(id)), at + ' · 能力');
  check(unique(t.resources.map(r => r.id),at).has(templateAsset(role)), at + ' · 资源');
  for (const asset of t.resources)
    check(p.assets.references.some(r => matchesResource(r,asset)), at + ' · ' + asset.id);
}

// Invalid structure cannot be saved. Unresolved objects explicitly retained
// in an editable draft are a separate, visible preview blocker.
export function checkEngineering(p: StudioProject) {
  const m = p.manifest;
  check(m.orderId === p.order.id && m.snapshot !== m.parent?.snapshot, 'manifest.orderId / snapshot');
  const {cases,records:results}=p.verification;
  if (results || cases.some(c=>c.branch!=='hit' && c.branch!=='miss' ||
    !c.sequence.steps.length || c.sequence.steps.some(s=>!s.checks.length)))
    check(m.required.includes(verificationCapability),'manifest.required · '+verificationCapability);
  if(results) {
    const owners=new Set([...cases,...p.scenarios.flows].map(r=>r.id));
    unique(results.map(r=>r.owner),'verification.records');
    check(results.every(r=>owners.has(r.owner)),'verification.records · owner');
  }
  if (p.studio.wording) {
    check(m.required.includes(wordingCapability),'manifest.required · '+wordingCapability);
    unique(p.studio.wording.map(r=>r.owner+'#'+r.field),'studio.wording');
  }
  const history = unique(p.studio.history, 'studio.history');
  check(!history.has(m.snapshot), 'studio.history · snapshot');
  validateBody(p.vehicle);
  const leaves = new Map<string, string>();
  for (const door of p.vehicle.doors) {
    check(door.leaves.length === Number(door.kind.at(-1)), '门扇数量 · ' + door.id);
    for (const leaf of door.leaves) leaves.set(leaf.id, door.id);
  }
  const items = inventory(p);
  const objects = new Map(items.map(item => [item.id, item]));
  for (const mount of p.vehicle.mounts) {
    check((mount.mount === 'leaf') === (mount.leaf !== null), '安装区域 · ' + mount.id);
    // An absent target must pass the pending-link and source checks below.
    // A present target must be of the right kind and agree with its parent.
    const parent = objects.get(mount.door);
    check(!parent || parent.kind === 'Door', '安装门区 · ' + mount.id);
    if (mount.leaf && objects.has(mount.leaf)) {
      check(leaves.has(mount.leaf), '安装门扇 · ' + mount.id);
      if (parent) check(leaves.get(mount.leaf) === parent.id, '门扇父级 · ' + mount.id);
    }
  }
  const nodes = new Set(items.map(i => i.node as object));
  const { records, pending, overrides } = p.sources;
  if (p.studio.mapping) {
    check(p.studio.reference && p.studio.reference.project !== m.id, 'studio.mapping · parent');
    unique(p.studio.mapping.map(m => m.from), 'studio.mapping · from');
    unique(p.studio.mapping.map(m => m.to), 'studio.mapping · to');
  }
  const info = p.studio.ruleInfo ?? [];
  unique(info.map(i=>i.owner),'studio.ruleInfo');
  for (const {owner,preset} of info) {
    check(objects.get(owner)?.kind==='Rule' && m.required.includes(ruleCapability),'规则版本与编辑能力 · '+owner);
    if (preset) {
      const needs = unique(preset.required,'功能预设 · '+owner);
      check(preset.values.id===owner && needs.has(ruleCapability) && needs.has('rule-branches') && needs.has('request-bindings')
        && preset.required.every(c=>m.required.includes(c)),'功能预设依赖 · '+owner);
    }
  }
  const profiles = p.studio.profiles ?? [];
  if (profiles.length || p.assets.icons?.length) check(m.required.includes(profileCapability), 'manifest.required · ' + profileCapability);
  unique(profiles.map(r => r.owner), 'studio.profiles');
  for (const row of profiles) {
    const node = objects.get(row.owner);
    check(node && ['Button','Switch','Channel','Obstruction','Buzzer'].includes(node.kind), '设备属性 · ' + row.owner);
    if (row.template) {
      const role = node.kind === 'Channel' ? ('icon' in node.node && node.node.icon === 'driver' ? 'driver' : 'indicator')
        : node.kind === 'Button' ? 'button' : node.kind === 'Switch' ? 'switch' :
          node.kind === 'Obstruction' ? 'obstruction' : 'buzzer';
      checkTemplate(p,row,role);
    }
    if (node.kind === 'Button') check('material' in node.node && node.node.material === row.material, '设备物料 · ' + row.owner);
    if (row.face) check(node.kind === 'Button' && (!row.face.asset ||
      p.assets.icons?.some(i => i.id === row.face?.asset)), '设备图案 · ' + row.owner);
  }
  const removed = p.studio.removed ?? [];
  unique(removed.map(r => r.id), 'studio.removed');
  for (const row of removed) check(row.id === row.value.id && !objects.has(row.id), 'studio.removed · ' + row.id);
  const installed = p.studio.installations ?? [];
  unique(installed.map(r => r.owner), 'studio.installations');
  for (const r of installed) {
    const device = objects.get(r.owner);
    check(device && ['Button','Switch','Channel','Obstruction','Buzzer'].includes(device.kind), 'studio.installations · ' + r.owner);
    if ('quantity' in device.node) check(r.quantity === device.node.quantity, 'studio.installations · quantity');
  }
  if (p.studio.initialSource) {
    const after = p.studio.initialSource.after;
    for (const field of ['on', 'open', 'obstructed', 'power'] as const)
      check(JSON.stringify(after[field]) === JSON.stringify(p.order.initial[field]), 'studio.initialSource · ' + field);
  }
  unique([...objects.keys(), ...records.map(r => r.id)], 'sources.id');
  const fields = unique(records.map(r => r.owner + '#' + r.field), 'sources.field');
  const changed = unique(overrides, 'sources.overrides');
  check(records.filter(r => r.overridden).length === changed.size, 'sources.overrides');
  const reviewed = new Map(records.map(r => [r.owner + '#' + r.field, r]));
  const gaps = new Map(pending.map(t => [t.owner + '#' + t.field, t]));
  check(gaps.size === pending.length, 'sources.pending');
  const issues = installed.filter(r => r.status !== 'present').map(r =>
    r.owner + (r.status === 'unknown' ? ' · 实装待核实' : ' · 未装，请核对依赖'));
  const inactive = new Set<string>(p.studio.inactiveScenes?.map(s => s.id) ?? []);
  for (const r of records) {
    const owner = objects.get(r.owner);
    check(owner && r.current === owner.path + r.field, 'sources.current · ' + r.id);
    check(r.overridden === changed.has(r.id), 'sources.overrides · ' + r.id);
    if (r.field) {
      check(/^([/][A-Za-z0-9_-]+)+$/.test(r.field), r.current);
      let value: unknown = owner.node;
      for (const part of r.field.slice(1).split('/')) {
        check(value && typeof value === 'object' && Object.hasOwn(value, part), r.current);
        value = Reflect.get(value, part);
      }
      check(value === r.checkedValue, r.current);
    }
    if (r.state === 'pending') issues.push(r.current + ' · 待核实');
  }
  for (const item of items) {
    check(fields.has(item.id + '#'), 'sources · ' + item.id);
    for (const edge of references(items, item, nodes)) {
      if (edge.at === 'manifest.json#/parent/project') continue; // external ancestor
      if (inactive.has(edge.target) && item.kind === 'Flow') issues.push(edge.at + ' · 场景已停用 ' + edge.target);
      if (objects.has(edge.target)) continue;
      const key = item.id + '#' + edge.at.slice(item.path.length);
      const source = reviewed.get(key);
      check(gaps.get(key)?.target === edge.target && source?.state === 'pending' && source.checkedValue === edge.target,
        edge.at + ' → ' + edge.target);
      gaps.delete(key);
      issues.push(edge.at + ' → ' + edge.target);
    }
  }
  check(!gaps.size, 'sources.pending · 失效定位');
  return issues;
}

// A field that a runtime decoder can default or trim still belongs to the
// original engineer. Reject a lossy parse instead of editing that value.
function lossless<T>(raw: unknown, data: T, path = ''): T {
  if (raw === data) return data;
  check(data !== null && typeof data === 'object' && raw !== null && typeof raw === 'object', path);
  for (const key of Object.keys(data)) {
    const at = path ? path + '.' + key : key;
    check(Object.hasOwn(raw, key), at);
    lossless(Reflect.get(raw, key), Reflect.get(data, key), at);
  }
  return data;
}

// Reader and storage metadata change without an engineer editing a business
// field. Preserve the original reference and review state, including pending.
// Verify the old values before changing any field so stale inputs stay invalid.
type Generated = Pick<StudioProject['manifest'], 'workingSave' | 'snapshot'> |
  { format: number; minimumReader: number };
function generatedFields(p: StudioProject, before: Generated): StudioProject {
  const changes = new Set(p.sources.overrides);
  check(changes.size === p.sources.overrides.length, 'sources.overrides');
  let changed = false;
  const records = p.sources.records.map(row => {
    if (row.owner !== p.manifest.id || !row.field.startsWith('/')) return row;
    const key = row.field.slice(1);
    if (!Object.hasOwn(before, key)) return row;
    const old: number | string = Reflect.get(before, key);
    const checkedValue: number | string = Reflect.get(p.manifest, key);
    check(row.checkedValue === old && changes.has(row.id) === row.overridden, row.current);
    if (old === checkedValue) return row;
    changed = true;
    const reference = row.overridden ? row.reference : old;
    const overridden = checkedValue !== reference;
    if (overridden) changes.add(row.id);
    else changes.delete(row.id);
    return { ...row, reference, checkedValue, overridden };
  });
  return changed ? { ...p, sources: { ...p.sources, records, overrides: [...changes] } } : p;
}

function asProject(parts: Record<string, unknown>, format: number): StudioProject {
  if (format === 4) return lossless(parts, studioSchema.parse(parts));
  const p = lossless(parts, exchangeSchema.parse(parts));
  const m = p.manifest;
  check(m.parent.project === m.id && m.parent.revision < m.revision, 'manifest.parent');
  return generatedFields({ ...p, manifest: { ...m, format: 4, minimumReader: 4 }, studio: { history: [], savedAt: null } },
    { format: m.format, minimumReader: m.minimumReader });
}

export async function openEngineering(bytes: Uint8Array, available: ResourceReference[]): Promise<EngineeringFile> {
  const parts = await readMembers(bytes);
  const head = summary.parse(parts.manifest);
  const format = head.format;
  if ((format !== 3 && format !== 4) || head.minimumReader > 4)
    return { status: 'protected', summary: head, issues: ['需要兼容版本 · 格式 ' + format + ' / 读取器 ' + head.minimumReader] };
  const p = asProject(parts, format);
  await verifyIcons(p.assets.icons);
  const issues = checkEngineering(p);
  const missing = resourceGaps(p, available);
  if (missing.length) return { status: 'protected', summary: head, issues: missing };
  return { status: issues.length ? 'pending' : 'ready', issues, sourceFormat: format, project: p };
}

// Only advance the saved identity. The editor may hold later changes.
export function rebaseSaved(p: StudioProject, written: StudioProject): StudioProject {
  const { workingSave, snapshot } = p.manifest;
  const { history, savedAt } = written.studio;
  const manifest = { ...p.manifest, workingSave: written.manifest.workingSave, snapshot: written.manifest.snapshot };
  return generatedFields({ ...p, manifest, studio: { ...p.studio, history, savedAt } }, { workingSave, snapshot });
}

export function saveRevision(p: StudioProject, snapshot: string, savedAt: string): StudioProject {
  return rebaseSaved(p, { ...p, manifest: { ...p.manifest, snapshot, workingSave: p.manifest.workingSave + 1 },
    studio: { ...p.studio, savedAt, history: [...p.studio.history, p.manifest.snapshot] } });
}

export async function encodeEngineering(input: StudioProject, available: ResourceReference[]) {
  const p = lossless(input, studioSchema.parse(input));
  await verifyIcons(p.assets.icons);
  checkEngineering(p);
  const issues = resourceGaps(p, available);
  if (issues.length) throw Error(issues.join(' · '));
  return writeMembers(p);
}
