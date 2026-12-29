import { deviceRecord } from './orders';
import { newKey, manualValue } from './order-records';
import type { StudioProject } from './engineering';
import { iconSchema, profileCapability, profileSchema, type Profile, type IconData } from './profile-contract';
import { reconcile } from './impact';

export type DeviceProfile = Omit<Profile,'id' | 'owner' | 'template'>;
export function deviceProfile(p: StudioProject, owner: string): DeviceProfile {
  const row = p.studio.profiles?.find(x => x.owner === owner);
  if (row) return { model: row.model, material: row.material, note: row.note, face: row.face };
  if (!deviceRecord(p,owner)) throw Error('找不到设备 · ' + owner);
  const button = p.devices.buttons.find(b => b.id === owner);
  return { model: '', material: button?.material ?? '未填写', note: '', face: null };
}

export function configureProfile(p: StudioProject, owner: string, value: DeviceProfile, icon?: IconData) {
  if (!deviceRecord(p,owner)) throw Error('设备不存在');
  const q = structuredClone(p);
  const profiles = q.studio.profiles ?? [];
  const previous = profiles.find(r => r.owner === owner);
  const profile = profileSchema.parse({ ...value, owner, id: previous?.id ?? newKey('detail') });
  if (previous?.template) profile.template = previous.template;
  else delete profile.template;
  const b = q.devices.buttons.find(b => b.id === owner);
  if (!b && profile.face) throw Error('只有按钮设备支持按键外观');
  if (icon) {
    const data = iconSchema.parse(icon);
    if (profile.face?.asset !== data.id) throw Error('图案与所选外观不匹配');
    const icons = q.assets.icons ??= [];
    if (!icons.some(i => i.id === data.id)) icons.push(data);
  }
  if (profile.face?.asset && !q.assets.icons?.some(i => i.id === profile.face?.asset)) throw Error('缺失图案');
  if (!q.manifest.required.includes(profileCapability)) q.manifest.required.push(profileCapability);
  if (b && b.material !== profile.material) {
    manualValue(q, owner, '/material', b.material, profile.material);
    b.material = profile.material;
  }
  q.studio.profiles = previous ? profiles.map(r => r === previous ? profile : r) : [...profiles,profile];
  const appearanceChanged = JSON.stringify(previous?.face ?? null) !== JSON.stringify(profile.face);
  if (appearanceChanged) return reconcile(p, q, [owner], '外观或代表图案变更，请复核关联场景');
  // A confirmed detail describes the previous hardware record. Private
  // edits invalidate only that record, without changing scenario evidence.
  const changed = previous && (previous.model !== profile.model || previous.material !== profile.material ||
    previous.note !== profile.note);
  return reconcile(p, q, changed ? [profile.id] : [], '内部设备属性变更，请重新核实');
}
