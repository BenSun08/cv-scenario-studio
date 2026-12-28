import type { Customer, DemoFlow, DemoStep, Observation, Operation, Words } from '@cv/core';
import { fleet, words } from './fleet';

type Check = [Words, Observation];
const on = (id: string, lit: boolean): Observation =>
  ({ kind: 'state', test: { kind: 'light', id, on: lit }, within: 0 });
const press = (id: string): Operation => ({ kind: 'press', id });
const open = (id: string): Operation => ({ kind: 'door', id, open: true });
const rings = (id: string, count: number): Observation =>
  ({ kind: 'count', target: { event: 'ring', id }, count, within: 400, scope: 'caused' });
const sensor = (value: boolean): Operation => ({ kind: 'sensor', id: 'D2', on: value });

function action(id: string, name: Words, command: Operation, time: number | DemoStep['timing'], ...checks: Check[]): DemoStep {
  return { id, name, command, timing: typeof time === 'number' ? { kind: 'delay', ms: time } : time,
    checks: checks.map(([title, expect], i) => ({ id: id + '-goal-' + i, name: title, expect })) };
}

// These are independent, authored expectations. None read the matching
// device policies or copy a measured delay into an expected value.
function demonstrations(threeDoors: boolean): DemoFlow[] {
  const initial = { power: true, on: [], open: [], obstructed: [] };
  const shared: DemoFlow = {
    id: 'shared', name: words('Two requests, one STOP light', '两项请求共用 STOP 灯'),
    initial, related: ['S01', 'S02'], intervalMs: 2200,
    steps: [
      action('regular', words('Press the passenger STOP button', '按下普通下车按钮'), press('stop'), 1200,
        [words('Bell indicator on', '铃铛亮'), on('bell', true)],
        [words('Driver’s STOP light on', '司机区 STOP 亮'), on('driver', true)],
        [words('One beep', '鸣响一次'), rings('ordinary', 1)]),
      action('wheelchair', words('Request a wheelchair stop', '按下残疾人下车按钮'), press('access'), 2000,
        [words('Wheelchair indicator on', '轮椅灯亮'), on('chair', true)]),
      action('open-front', words('Open Door 1', '开启 1 号门'), open('D1'), 2000,
        [words('Bell off', '铃铛灭'), on('bell', false)],
        [words('STOP stays on for the wheelchair request', '轮椅请求仍需要 STOP，保持亮灯'), on('driver', true)]),
      action('open-middle', words('Open Door 2', '开启 2 号门'), open('D2'), 2400,
        [words('Wheelchair indicator off', '轮椅灯灭'), on('chair', false)],
        [words('Last request cleared, STOP off', '最后一项请求解除，STOP 灭'), on('driver', false)]),
    ],
  };
  const memory: DemoFlow = {
    id: 'permission', name: words('Enable passenger door buttons', '乘客自助开门使能'),
    initial, related: ['S06', ...(threeDoors ? ['S07'] : [])], intervalMs: 2000,
    steps: [
      action('not-enabled', words('Press outside Door 2', '按下 2 号门车外按钮'), press('out2'), 1000,
        [words('Not enabled. Press again after enabling.', '使能未开，开启后须重按。'),
          { kind: 'count', target: { event: 'rejected', id: 'open-out2' }, count: 1, within: 0, scope: 'caused' }]),
      ...(threeDoors ? [action('store-request', words('Press outside Door 3', '按下 3 号门车外按钮'), press('out3'), 1600,
        [words('Request stored for 8 s', '请求暂存 8 秒'),
          { kind: 'state', test: { kind: 'waiting', id: 'open-out3', on: true }, within: 0 }])] : []),
      action('enable-doors', words('Enable passenger door buttons', '开启乘客自助开门使能'),
        { kind: 'switch', id: 'enable', on: true }, 2100, threeDoors
          ? [words('Door 3 opens from memory', '暂存生效，3 号门开始开启'),
            { kind: 'state', test: { kind: 'door', id: 'D3', phase: 'opening' }, within: 0 }]
          : [words('Buttons enabled', '使能已开启'), { kind: 'state', test: { kind: 'switch', id: 'enable', on: true }, within: 0 }]),
      action('start-outside', words('Press outside Door 2 again', '重按 2 号门车外按钮'), press('out2'), 1800,
        [words('Door 2 starts opening', '2 号门开始开启'),
          { kind: 'count', target: { event: 'opening', id: 'D2' }, count: 1, within: 0, scope: 'caused' }],
        [words('Closes 5 s after fully opening', '全开 5 秒后开始关闭'),
          { kind: 'duration', start: { event: 'opened', id: 'D2' }, end: { event: 'closing', id: 'D2' },
            ms: 5000, tolerance: 100, within: 8500, scope: 'caused' }]),
    ],
  };
  const repeat: DemoFlow = {
    id: 'repeat', name: words('Repeat a stop request', '重复按键与短时亮灯'),
    initial: { ...initial, open: ['D1'] }, related: ['S01'], intervalMs: 1800,
    steps: [
      action('brief-stop', words('Press STOP with Door 1 open', '1 号门全开时按下 STOP'), press('stop'), 1200,
        ...['bell', 'driver'].map((id, i): Check => [
          i ? words('STOP on for 1.3 s', 'STOP 亮 1.3 秒') : words('Bell on for 1.3 s', '铃铛亮 1.3 秒'),
          { kind: 'duration', start: { event: 'on', id }, end: { event: 'off', id },
            ms: 1300, tolerance: 50, within: 2000, scope: 'caused' }])),
      action('repeat-stop', words('Press the same button while lit', '亮灯时重按同一个按钮'), press('stop'), 800,
        [words('No new response for 1 s', '观察 1 秒，无新增响应'), { kind: 'silent', scope: 'caused', within: 1000 }]),
    ],
  };
  const protection: DemoFlow = {
    id: 'protection', name: words('Reopen a closing door', '关门途中防夹重开'),
    initial: { ...initial, on: ['enable'] }, related: ['S06'], intervalMs: 2200,
    steps: [
      action('begin-open', words('Press outside Door 2', '按下 2 号门车外按钮'), press('out2'), 800,
        [words('Door 2 opens fully', '2 号门完全打开'),
          { kind: 'state', test: { kind: 'door', id: 'D2', phase: 'open' }, within: 2000 }]),
      action('obstruction', words('Simulate an obstruction while closing', '关门时触发防夹'), sensor(true),
        { kind: 'wait', test: { kind: 'door', id: 'D2', phase: 'closing' }, stableMs: 500, limitMs: 10000 },
        [words('Door 2 reverses and reopens', '2 号门反向重开'),
          { kind: 'count', target: { event: 'protection', id: 'D2' }, count: 1, within: 200, scope: 'caused' }]),
      action('hold-door', words('Turn on stroller mode', '开启婴儿车模式'), { kind: 'switch', id: 'stroller', on: true }, 1500,
        [words('Door held open', '车门保持开启'), { kind: 'state', test: { kind: 'door', id: 'D2', phase: 'open' }, within: 0 }]),
      action('unblock', words('Clear the obstruction', '解除防夹'), sensor(false), 1600,
        [words('Stroller mode still holds the door', '婴儿车模式仍保持开启'),
          { kind: 'state', test: { kind: 'door', id: 'D2', phase: 'open' }, within: 0 }]),
      action('release-door', words('Turn off stroller mode', '关闭婴儿车模式'),
        { kind: 'switch', id: 'stroller', on: false }, 1600,
        [words('A fresh countdown begins', '重新开始完整倒计时'),
          { kind: 'count', target: { event: 'timer', id: 'D2' }, count: 1, within: 0, scope: 'caused' }]),
    ],
  };
  return [shared, memory, repeat, protection];
}

export function customerOrder(layout: Customer['layout'] = 'artic-4'): Customer {
  const o = fleet(layout);
  o.id = { 'solo-2': 'LARK-1202', 'solo-3': 'DEMO-ARCH-001', 'artic-3': 'CIRRUS-1803', 'artic-4': 'NOVA-1842' }[layout];
  o.language = layout === 'solo-2' ? 'zh' : 'en';
  o.flows = layout === 'solo-2' ? [] : demonstrations(true);
  if (layout === 'solo-3') o.doors[1]!.outside.close!.ms = 3000;
  if (layout === 'artic-4') {
    o.model = words('Nova 18 · Articulated bus', '星河 18 米铰接客车');
    o.body = { jointMm: 1100, sections: [
      { id: 'front', lengthMm: 9500, stationsMm: [1140, 6400], axlesMm: [2850, 8200] },
      { id: 'rear', lengthMm: 7400, stationsMm: [1850, 6300], axlesMm: [4400] },
    ] };
    o.rules = [{
      id: 'release-on-disable', trigger: 'switch', scope: ['enable'], mode: 'enter', priority: 1,
      when: { kind: 'switch', id: 'enable', on: false }, hit: [{ kind: 'release', id: 'open-out3' }], miss: [],
    }];
    o.doors[2]!.takeover.push({ from: 'manual', to: 'outside' });
    o.retention = [{ kind: 'waiting', id: 'open-out3', clock: 'freeze', resume: 'check' }];
  }
  return o;
}
