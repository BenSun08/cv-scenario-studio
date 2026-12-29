import { checkEngineering, type ResourceReference, type StudioProject } from './engineering';
import {
  matchesResource, profileCapability, templateAsset, templateCapability, templateSchema,
  type TemplatePin, type TemplateRole,
} from './profile-contract';
import { deviceProfile, configureProfile } from './profiles';
import { deviceCatalog } from './device-catalog';
import { overrides, syncRecords } from './order-records';

export const templateVersions = ['1.0.0','2.0.0'] as const;
const codes: Record<TemplateRole,string> = {
  button:'B', switch:'S', obstruction:'O', buzzer:'Z', indicator:'I', driver:'D',
};

// Synthetic hardware only. No function preset changes the device identity,
// binding, initial value, quantity, mount, input or response policy.
function preset(role: TemplateRole, version: string, available: ResourceReference[]): TemplatePin {
  if (!templateVersions.some(v => v === version)) throw Error('当前程序没有该模板版本');
  const revision = version === templateVersions[0] ? 1 : 2;
  const key = templateAsset(role);
  const asset = available.find(r => r.id === key);
  if (!asset) throw Error('未找到 ' + key + '，请安装包含精确资源版本的兼容程序包');
  return templateSchema.parse({
    catalog: 'cv-workshop-t1', code: 'T1-' + role, role, version,
    required: [profileCapability,templateCapability], resources: [asset],
    values: {
      material: 'DEMO-' + codes[role] + '-0' + revision, model: 'Aster ' + codes[role] + revision,
      face: role !== 'button' ? null : revision === 1
        ? { shape:'round', finish:'raised', pattern:'symbol', color:'#126797', asset:null }
        : { shape:'square', finish:'steel', pattern:'ring', color:'#095948', asset:null },
    },
  });
}

export function compareTemplate(p: StudioProject, owner: string, version: string, available: ResourceReference[]) {
  const role = deviceCatalog(p).find(r => r.id === owner)?.role;
  if (!role || role === 'door' || role === 'power') throw Error('请选择单个设备');
  const next = preset(role,version,available);
  const previous = p.studio.profiles?.find(r => r.owner === owner)?.template;
  const current = deviceProfile(p,owner);
  return structuredClone({ project:p.manifest.id, owner, previous, current, next });
}
export type TemplateComparison = ReturnType<typeof compareTemplate>;

export function applyTemplate(p: StudioProject, choice: TemplateComparison, available: ResourceReference[]) {
  const { owner } = choice;
  const live = compareTemplate(p,owner,choice.next.version,available);
  if (JSON.stringify(live) !== JSON.stringify(choice)) throw Error('设备或模板有变化，请重新比较');
  const { next, current } = live;
  const q = configureProfile(p,owner,{ ...next.values, note:current.note });
  const profile = q.studio.profiles!.find(r => r.owner === owner)!;
  profile.template = next;
  for (const c of next.required) if (!q.manifest.required.includes(c)) q.manifest.required.push(c);
  for (const value of next.resources) {
    const prior = q.assets.references.find(r => r.id === value.id);
    if (prior && !matchesResource(prior,value)) throw Error('工程已固定不同的资源版本 · ' + value.id);
    if (!prior) q.assets.references.push(structuredClone(value));
  }
  syncRecords(q);
  for (const r of q.sources.records) {
    const material = r.owner === owner && r.field === '/material';
    if (!(r.owner === profile.id && !r.field) && !material) continue;
    r.origin = 'template';
    r.version = next.version;
    r.locator = next.catalog + '/' + next.code;
    r.state = 'pending';
    r.note = '来自合成设备模板，请与订单资料核对';
    if (material) {
      r.reference = next.values.material;
      r.overridden = false;
    }
  }
  q.sources.overrides = overrides(q.sources.records);
  checkEngineering(q);
  return q;
}
