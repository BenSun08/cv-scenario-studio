import { byId, type Customer, type CustomerButton, type Observable, type Operation,
  type SceneCode, type Simulation, type VehicleEvent } from '@cv/core';

export type Language = 'en' | 'zh';
export type Area = 'vehicle' | 'passenger' | 'dashboard' | 'history';
export const seconds = (n: number) => Number((n / 1000).toFixed(3));
export const category = (code: SceneCode) =>
  ['S01', 'S02', 'S03', 'S04', 'S11', 'S12'].includes(code) ? 'alight' :
    ['S05', 'S13'].includes(code) ? 'board' : 'door';
export const doorOp = (engine: Simulation, id: string): Operation =>
  ({ kind: 'door', id, open: !['opening', 'open'].includes(engine.door(id).phase) });
export function labels(order: Customer, language: Language) {
  const t = (en: string, zh: string) => language === 'en' ? en : zh;
  const select = <T extends Record<string, [string, string]>>(table: T) =>
    (key: keyof T) => t(table[key]![0], table[key]![1]);
  const phase = select({ open: ['Open', '全开'], closed: ['Closed', '关闭'], opening: ['Opening', '开启中'],
    closing: ['Closing', '关闭中'], stopped: ['Stopped', '停位'] });
  const backlight = select({ red: ['Red backlight', '红色背光'], green: ['Green backlight', '绿色背光'],
    dark: ['Backlight off', '背光灭'] });
  const mount = select({ pole: ['Interior rail', '车内扶手'], wall: ['Interior wall', '车内侧墙'],
    leaf: ['Exterior door panel', '车外门板'], body: ['Exterior body', '车外车身'] });
  const indicator = select({ bell: ['Stop request', '下车请求'], chair: ['Wheelchair', '轮椅'],
    stroller: ['Stroller', '婴儿车'], cane: ['Priority', '优先区'], driver: ['Driver’s STOP light', '司机区 STOP 灯'] });
  const source = select({ manual: ['Manual', '手动'], outside: ['Outside', '车外自助'], inside: ['Inside', '车内自助'] });
  const area = select({ passenger: ['passenger buttons', '乘客按钮'], vehicle: ['vehicle', '车辆'],
    dashboard: ['indicators', '仪表'], history: ['activity log', '操作与响应'] });
  const color = (id: string) => indicator(byId(order.channels, id).icon);
  const door = (id: string) => {
    const n = order.doors.findIndex(d => d.id === id) + 1;
    return t('Door ' + n, n + ' 号门');
  };
  const toggle = (id: string) => byId(order.switches, id).name[language];
  const reason = (id: string) => {
    if (id.startsWith('switch:')) return toggle(id.slice(7));
    switch (id) {
      case 'power': return t('Ignition off', '车辆未上电');
      case 'sensor': return t('Obstruction', '防夹阻挡');
      case 'permission': return t('Permission required', '未获许可');
      case 'held': return t('Door held open', '车门保持开启');
      case 'rule': return t('Unavailable in these conditions', '当前条件下不可用');
      default: return order.switches.find(s => s.id === id)?.name[language] ?? t('Check conditions', '检查条件');
    }
  };
  const reasonList = (reasons: string[]) => reasons.map(reason).join(t(' + ', '、'));
  const duration = (ms: number) => seconds(ms) + t(' s', ' 秒');
  const remaining = (ms: number) => (Math.ceil(Math.max(0, ms) / 100) / 10).toFixed(1) + t(' s', ' 秒');
  const placement = (b: CustomerButton) => {
    const section = byId(order.doors, b.door).section;
    const where = order.layout.startsWith('artic') ?
      (section === 'rear' ? t('Rear', '后厢') : t('Front', '前厢')) + ' · ' : '';
    return where + door(b.door) + ' · ' + mount(b.mount);
  };
  const state = (on: boolean) => on ? t('On', '亮') : t('Off', '灭');
  const unit = (value: boolean) => value ? t('On', '开启') : t('Off', '关闭');
  const input = (id: string) => byId(order.buttons, id).name[language];
  const group = (id: string) => byId(order.groups, id).name[language];
  const timerRestart = (id: string) => order.groups.some(g => g.id === id)
    ? group(id) + t(' · Request timer restarted · ', ' · 请求重新计时 · ')
    : t('Feedback timer restarted · ', '反馈重新计时 · ');
  const text = { t, language, phase, backlight, indicator, color, source, door, toggle, reasonList,
    duration, remaining, placement, state, unit, input, group, area, timerRestart };
  return text;
}
export type Copy = ReturnType<typeof labels>;
const hidden = new Set<Observable>(['rule', 'intent', 'demand', 'withdraw']);
export function visibleEvent(e: VehicleEvent) { return !hidden.has(e.kind); }

// Format the semantic key and captured parameters only. The present engine
// state is intentionally unavailable here, including for historical holds.
export function describeEvent(e: VehicleEvent, copy: Copy) {
  const { t, door, color, group, toggle, input, duration, reasonList, unit, backlight } = copy;
  const { kind, subject: id, value } = e;
  const d = () => door(id) + ' · ';
  switch (kind) {
    case 'pressed': return t('Pressed · ', '按下 · ') + input(id);
    case 'manual': return d() + (value ? t('Open manually', '手动开门') : t('Close manually', '手动关门'));
    case 'sensor': return d() + (value ? t('Obstruction detected', '触发防夹') : t('Obstruction cleared', '解除防夹'));
    case 'power': return t('Ignition', 'ON 档电源') + ' · ' + unit(!!value);
    case 'switched': return toggle(id) + ' · ' + unit(!!value);
    case 'cleared': return t('Requests and feedback cleared', '已清除请求和反馈');
    case 'accepted': return group(id) + t(' · Accepted', ' · 已受理');
    case 'repeat': return group(id) + t(' · Repeat press', ' · 重复按键');
    case 'pending': return group(id) + t(' · Waiting for ', ' · 等待条件 · ') + reasonList(String(value).split(','));
    case 'rejected': return t('Not executed · ', '未执行 · ') + reasonList(String(value).split(','));
    case 'released': return group(id) + t(' · Ended', ' · 请求结束');
    case 'expired': return group(id) + t(' · Expired', ' · 已过期');
    case 'refresh': return group(id) + t(' · Memory renewed ', ' · 重新暂存 ') + duration(Number(value));
    case 'retime': return copy.timerRestart(id) + duration(Number(value));
    case 'on': case 'off': return color(id) + ' · ' + copy.state(kind === 'on');
    case 'ring': return t('Buzzer on · ', '鸣响 · ') + (value ? duration(Number(value)) : t('Continuous', '持续'));
    case 'quiet': return t('Buzzer stopped', '蜂鸣停止');
    case 'ignored': return t('Buzzer already active · No extra beep', '正在鸣响 · 忽略本次鸣响');
    case 'queued': return t('Beep queued', '鸣响已排队');
    case 'opening': return d() + t('Started opening', '开始开启');
    case 'closing': return d() + t('Started closing', '开始关闭');
    case 'opened': return d() + t('Fully open', '已全开');
    case 'closed': return d() + t('Fully closed', '已全关');
    case 'stopped': return d() + t('Stopped · ', '停位 · ') + Math.round(Number(value) * 100) + '%';
    case 'timer': return d() + t('Auto-close in ', '自动关闭倒计时 ') + duration(Number(value));
    case 'cancel': return d() + t('Countdown cancelled', '取消倒计时');
    case 'takeover': return d() + t('Control changed · ', '控制来源切换 · ') + copy.source(value as 'manual' | 'inside' | 'outside');
    case 'protection': return d() + t('Reopening after obstruction', '防夹重开');
    case 'backlight': return input(id) + ' · ' + backlight(value as 'dark' | 'green' | 'red');
    case 'held': return d() + (value ? reasonList(String(value).split(',')) : t('Hold released', '保持解除'));
    case 'resumed': return t('Power restored · Retained state reviewed', '重新上电 · 复查保留状态');
    default: return '';
  }
}

export function guidance(engine: Simulation, button: CustomerButton, copy: Copy) {
  const { t, remaining, phase, reasonList, door } = copy;
  const group = byId(engine.order.groups, button.group);
  const active = engine.requests.find(r => r.group === group.id);
  const recent = (test: (e: VehicleEvent) => boolean) => {
    for (let i = engine.events.length - 1; i >= 0; i--) if (test(engine.events[i]!)) return engine.events[i];
    return undefined;
  };
  const last = recent(e => e.kind === 'pressed' && e.subject === button.id);
  const response = last ? engine.events.slice(last.id).filter(e => e.command === last.command) : [];
  const latest = recent(e => e.subject === group.id && ['expired', 'accepted', 'repeat'].includes(e.kind));
  const missing = engine.missing(group.id);
  if (!engine.power) return t('Ignition off. Turn it on to operate the vehicle.', '车辆未上电。请打开 ON 档电源。');
  if (active?.pending) {
    const when = active.due === null ? '' : ' · ' + remaining(active.due - engine.now);
    return t('Request stored', '已暂存') + when + ' · ' + (active.paused ? t('Press again', '请重按') :
      t('Waiting for ', '等待条件 · ') + reasonList(missing) + t('. No need to press again.', '。满足后自动开门，无需重按。'));
  }
  if (active) {
    if (response.some(e => e.kind === 'repeat') && !response.some(e => ['ring', 'retime', 'queued'].includes(e.kind)))
      return t('Repeat press. The original request stays active with no new response.', '重复按键。原请求仍有效，无新增响应。');
    return t('Request accepted', '请求已受理') + (active.due ? ' · ' + remaining(active.due - engine.now) : '') +
      (response.some(e => e.kind === 'retime') ? t(' · Timer restarted', ' · 已重新计时') : '');
  }
  if (latest?.kind === 'expired') return t('Request expired. Check the conditions and press again.', '请求已过期。请检查条件后重按。');
  if (group.operate) {
    const d = engine.door(group.operate.door);
    const held = engine.holds(d.id);
    const prefix = door(d.id) + ' · ';
    if (d.phase === 'open') {
      if (held.length) return prefix + t('Held open · ', '保持开启 · ') + reasonList(held);
      if (d.due !== null) return prefix + t('Auto-close in ', '自动关门还剩 ') + remaining(d.due - engine.now);
      return prefix + t('Open. Use the manual door control to close.', '已全开，请用手动开关关门。');
    }
    if (d.phase === 'opening' && d.protected) return prefix + t('Reopening after obstruction', '防夹重开');
    if (d.phase !== 'closed') return prefix + phase(d.phase);
  }
  if (missing.length) {
    const remember = group.operate && byId(engine.order.doors, group.operate.door)[group.operate.source].memory;
    return reasonList(missing) + (remember ?
      t(' · Press to store the request', ' · 按键可暂存请求') :
      t(' · Not stored. Change the condition and press again.', ' · 不保留请求，请调整条件后重按。'));
  }
  if (response.some(e => e.kind === 'rejected' && e.value === 'rule')) return t('Last request blocked. Check conditions and press again.', '上次请求未获许可，请核对条件后重按。');
  return last ? t('Ready. Press again to request.', '条件已满足，可重新按键。') : t('Ready to press', '可以按键');
}
