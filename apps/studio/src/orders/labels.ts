import { deviceCatalog, signalNames, type Identifier, type StudioProject } from '@cv/project';
import { gate, section } from './geometry';

// Human names can repeat. Keep the real id for selection, saving and linking.
export function channelName(p: StudioProject, id: string) {
  if (id === p.devices.buzzer.id) return '蜂鸣器';
  const channel = p.devices.channels.find(c => c.id === id);
  if (!channel) return '未关联的通道';
  const peers = p.devices.channels.filter(c => c.icon === channel.icon);
  const title = signalNames[channel.icon];
  return peers.length > 1 ? title + ' ' + (peers.indexOf(channel) + 1) : title;
}

export function deviceName(p: StudioProject, device: Identifier) {
  if (device.role === 'driver' || device.role === 'indicator') return channelName(p,device.id);
  if (device.role === 'obstruction') {
    const at = p.vehicle.doors.findIndex(d => d.id === device.doors[0]);
    if (at >= 0) return gate(at) + '防夹传感器';
    const index = p.devices.sensors.findIndex(s => s.id === device.id);
    return '防夹传感器 ' + (index+1) + ' · 门区待关联';
  }
  return device.label;
}

export function objectName(p: StudioProject, id: string) {
  if (id === p.order.id) return '订单';
  if (id === p.manifest.id) return '工程';
  if (id === p.vehicle.id) return '整车';
  return sourceLabels(p).get(id) ?? '工程配置';
}

// Each applied draft is a new object. Reuse its read-only names while the
// player reports live feedback. Labels never participate in reference matching.
const labels = new WeakMap<StudioProject, ReadonlyMap<string,string>>();
export function sourceLabels(p: StudioProject): ReadonlyMap<string,string> {
  const existing = labels.get(p);
  if (existing) return existing;
  const names = new Map(deviceCatalog(p).map(d => [d.id,deviceName(p,d)]));
  names.set(p.manifest.id,'工程');
  names.set(p.order.id,'订单');
  names.set(p.vehicle.id,'整车');
  names.set(p.scenarios.id,'场景与流程');
  for (const s of p.vehicle.body.sections) names.set(s.id,section(s.id));
  p.vehicle.doors.forEach((d,i) => d.leaves.forEach((l,j) => names.set(l.id, gate(i) + ' · 门扇 ' + (j+1))));
  for (const {door,positionMm} of p.studio.formerDoors ?? []) {
    const old = '原' + section(door.section) + '车门 · ' + positionMm + ' mm';
    names.set(door.id,old);
    door.leaves.forEach((l,i) => names.set(l.id,old + ' · 门扇 ' + (i+1)));
  }
  p.studio.removed?.forEach(({id,value},i) => {
    const label = 'name' in value ? value.name.zh : 'icon' in value ? signalNames[value.icon] : '防夹传感器';
    names.set(id,'已移除 · ' + label + ' ' + (i+1));
  });
  p.vehicle.mounts.forEach((m,i) => names.set(m.id,'安装点 ' + (i+1)));
  for (const b of p.devices.buttons) names.set(b.mountId,b.name.zh + ' · 安装点');
  p.devices.types.forEach((t,i) => names.set(t.id,'设备类型 ' + (i+1)));
  p.rules.inputs.forEach((r,i) => names.set(r.id,(names.get(r.button) ?? '按钮 ' + (i+1)) + ' · 输入关联'));
  p.rules.policies.forEach((r,i) => names.set(r.id,(names.get(r.door) ?? '车门 ' + (i+1)) + ' · 门策略'));
  const titles = new Map(p.studio.ruleInfo?.map(r=>[r.owner,r.title]));
  p.rules.logic.forEach((r,i) => names.set(r.id,titles.get(r.id) ?? '规则 ' + (i+1)));
  p.rules.retention.forEach((r,i) => names.set(r.id,'断电策略 ' + (i+1)));
  for (const g of p.rules.groups) {
    names.set(g.id,g.name.zh + ' · 请求组');
    g.lights.forEach((l,i) => names.set(l.id,g.name.zh + ' · 灯光 ' + (i+1)));
    if (g.sound) names.set(g.sound.id,g.name.zh + ' · 声音');
  }
  for (const s of [...p.scenarios.scenes,...(p.studio.inactiveScenes ?? [])]) names.set(s.id,s.id + ' · ' + s.name.zh);
  const flows = [...p.scenarios.flows,...p.verification.cases.map(c => c.sequence)];
  p.verification.cases.forEach((c,i) => names.set(c.id,'独立用例 ' + (i+1)));
  flows.forEach((f,i) => {
    const title = '流程 ' + (i+1) + ' · ' + f.name.zh;
    names.set(f.id,title);
    f.steps.forEach((s,j) => {
      const step = title + ' · 步骤 ' + (j+1);
      names.set(s.id,step);
      s.checks.forEach((c,k) => names.set(c.id,step + ' · 预期 ' + (k+1)));
    });
  });
  p.assets.references.forEach((a,i) => names.set(a.id,'标准资源 ' + (i+1)));
  p.assets.icons?.forEach((a,i) => names.set(a.id,'设备图标 ' + (i+1)));
  p.studio.profiles?.forEach(r => names.set(r.id,(names.get(r.owner) ?? '设备') + ' · 工程属性'));
  p.translations.entries.forEach((t,i) => names.set(t.id,(names.get(t.owner) ?? '对象 ' + (i+1)) + ' · 文案'));
  labels.set(p,names);
  return names;
}

const terms = new Map(Object.entries({
  door:'门区', leaf:'门扇', group:'请求组', button:'按钮', buttons:'代表按钮', channel:'仪表通道', mountId:'安装点',
  note:'工程备注', name:'名称', initial:'初态', power:'电源', on:'已开开关', open:'已开门', obstructed:'防夹输入',
  manual:'手动', close:'自动关闭', ms:'时长（毫秒）', backlight:'背光', inside:'车内', outside:'车外', requires:'使能条件', holds:'保持开关', clear:'清除条件', operate:'操作', sensorId:'防夹传感器',
  whenOpenMs:'门已开时长（毫秒）', onClosing:'开始关门时', at:'清除时点', repeat:'重复按键', refresh:'重按刷新',
  ring:'重新鸣响', retime:'重新计时', residual:'继续剩余时间', count:'次数', expect:'预期', gapMs:'间隔（毫秒）', overlap:'重叠处理',
  openingMs:'开门运动（毫秒）', closingMs:'关门运动（毫秒）', sensor:'防夹', before:'关门前检查', during:'关门中保护',
  memory:'请求记忆', renew:'全开后重复操作重新计时',
  related:'关联场景', quantity:'数量', model:'车型', language:'语言', service:'功能', zh:'中文', en:'英文',
}));

export function sourceName(names: ReadonlyMap<string,string>, {owner,field}: { owner:string; field:string }) {
  const name = names.get(owner) ?? '工程配置';
  if (!field) return name;
  // Only sound objects own a direct count. A check can also have /expect/count.
  if (field==='/count') return name + ' · 鸣响次数';
  const title = field.split('/').filter(f => f && f !== 'id').map(f =>
    /^\d+$/.test(f) ? String(Number(f) + 1) : terms.get(f) ?? f).join(' ');
  return name + ' · ' + (title || '关联对象');
}
