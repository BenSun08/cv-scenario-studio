import type { Customer, CustomerButton, DemoFlow, DemoStep, Initial, Observation, Operation, PassengerGroup,
  SceneCode, ServiceDoor, Words } from '@cv/core';

// This operator's input deliberately does not depend on the development
// fleet, the editor, a previous replay or a validator's inferred scene set.
const text = (en: string, zh: string): Words => ({ en, zh });
const initial = (): Initial => ({ power: true, on: [], open: [], obstructed: [] });
const manual = (): ServiceDoor['manual'] => ({ requires: [], memory: 0, close: null, renew: false });
function service(id: string, section: ServiceDoor['section'], kind: ServiceDoor['kind'], openingMs: number,
  closingMs: number, delay: number | null, memory = 0): ServiceDoor {
  function passenger(ms: number | null, retain: number) {
    return ms ? { requires: [{ id: 'release-key', on: true }], memory: retain,
      close: { ms, requires: [] }, renew: true } : manual();
  }
  return { id, section, kind, openingMs, closingMs,
    sensor: delay ? { before: true, during: true } : null,
    manual: manual(), inside: passenger(delay ? 6600 : null, 0), outside: passenger(delay, memory),
    takeover: id === 'centre' ? [{ from: 'manual', to: 'outside' }] : [],
    holds: id === 'centre' ? ['buggy-hold'] : [] };
}

export function independentOrder(): Customer {
  const inputs: CustomerButton[] = [];
  const groups: PassengerGroup[] = [];
  const scenes: Customer['scenes'] = [];
  function install(code: SceneCode, id: string, door: string, service: CustomerButton['service'],
    mount: CustomerButton['mount'], symbol: CustomerButton['symbol'], name: Words, scene: Words,
    channels: string[], clear: string[], side: 'inside' | 'outside' | null = null) {
    const group = id + '-call';
    inputs.push({ id, door, group, service, mount, symbol, name, quantity: id === 'blue-rail' ? 12 : 1,
      u: mount === 'wall' ? .74 : .23, height: symbol === 'chair' ? 900 : 1140,
      leaf: mount === 'leaf' ? 2 : null,
      backlight: { off: 'dark', standby: 'dark', ready: 'green', active: 'red', waiting: 'red' } });
    groups.push({ id: group, name, requires: [], clear, at: id === 'aisle-pad' ? 'opened' : 'opening',
      whenOpenMs: id === 'blue-rail' ? 1600 : null, onClosing: 'next-opening',
      operate: side ? { door, source: side } : null, repeat: { ring: false, retime: false, refresh: id === 'joint-pad' },
      linked: [], lights: channels.map(channel => ({ id: id + '-' + channel, channel, ms: null,
        retime: false, residual: false })),
      sound: side ? null : { count: id === 'aisle-pad' ? 2 : 1, ms: 240, gapMs: 160, overlap: 'queue' } });
    scenes.push({ id: code, name: scene, buttons: [id] });
  }
  install('S01', 'blue-rail', 'entry', 'alight', 'pole', 'stop', text('Front stop request', '前厢下车请求'),
    text('Front · Stop', '前厢普通下车'), ['chime', 'cab'], ['entry', 'centre']);
  install('S02', 'aisle-pad', 'centre', 'alight', 'wall', 'chair', text('Wheelchair stop at Door 2', '轮椅从 2 号门下车'),
    text('Wheelchair', '轮椅下车'), ['mobility', 'cab'], ['centre']);
  install('S03', 'parent-pad', 'centre', 'alight', 'pole', 'stroller', text('Stroller stop at Door 2', '婴儿车从 2 号门下车'),
    text('Front · Stroller', '前厢婴儿车下车'), ['buggy', 'cab'], ['centre']);
  install('S04', 'gold-wall', 'entry', 'alight', 'wall', 'cane', text('Priority stop at Door 1', '优先区从 1 号门下车'),
    text('Priority seats', '优先区下车'), ['priority', 'cab'], ['entry']);
  install('S05', 'assist-disc', 'centre', 'board', 'body', 'combo', text('Boarding assistance at Door 2', '2 号门上车协助'),
    text('Wheelchair', '轮椅上车'), ['mobility', 'buggy', 'cab'], ['centre']);
  scenes.push({ id: 'S13', name: text('Stroller', '婴儿车上车'), buttons: ['assist-disc'] });
  install('S06', 'centre-pad', 'centre', 'door', 'leaf', 'stop', text('Door 2 outside release', '2 号门车外自助开门'),
    text('Door 2 · Outside', '2 号门车外'), [], [], 'outside');
  install('S07', 'joint-pad', 'joint-exit', 'door', 'body', 'stop', text('Door 3 outside release', '3 号门车外自助开门'),
    text('Door 3 · Outside', '3 号门车外'), [], [], 'outside');
  install('S08', 'centre-rail', 'centre', 'door', 'pole', 'stop', text('Door 2 inside release', '2 号门车内自助开门'),
    text('Door 2 · Inside', '2 号门车内'), [], [], 'inside');
  install('S09', 'bridge-rail', 'joint-exit', 'door', 'pole', 'stop', text('Door 3 inside release', '3 号门车内自助开门'),
    text('Door 3 · Inside', '3 号门车内'), [], [], 'inside');
  install('S10', 'tail-pad', 'tail', 'door', 'wall', 'stop', text('Door 4 inside release', '4 号门车内自助开门'),
    text('Door 4 · Inside', '4 号门车内'), [], [], 'inside');
  install('S11', 'tail-rail', 'tail', 'alight', 'pole', 'stop', text('Rear stop request', '后厢下车请求'),
    text('Rear · Stop', '后厢普通下车'), ['chime', 'cab'], ['joint-exit', 'tail']);
  install('S12', 'bridge-wall', 'joint-exit', 'alight', 'wall', 'stroller', text('Rear stroller stop', '后厢婴儿车下车请求'),
    text('Rear · Stroller', '后厢婴儿车下车'), ['buggy', 'cab'], ['joint-exit']);
  return {
    id: 'ORBIT-417', model: text('Orbit 18 · Airport shuttle', '环线 18 米机场摆渡车'),
    format: 'cv-customer/1', engine: 'sim3.1', player: 'player3.1', resources: 'fleet3.1', language: 'en',
    layout: 'artic-4', body: { jointMm: 1000, sections: [
      { id: 'front', lengthMm: 9800, stationsMm: [1150, 6100], axlesMm: [2800, 8150] },
      { id: 'rear', lengthMm: 7200, stationsMm: [1580, 6100], axlesMm: [3850] },
    ] },
    doors: [
      service('entry', 'front', 'slide-1', 1800, 2100, null),
      service('centre', 'front', 'swing-2', 1700, 2200, 4100),
      service('joint-exit', 'rear', 'slide-2', 1500, 2400, 4700, 8600),
      service('tail', 'rear', 'swing-1', 1600, 2300, 6000),
    ],
    switches: [
      { id: 'release-key', kind: 'enable', name: text('Enable passenger door buttons', '乘客自助开门使能') },
      { id: 'buggy-hold', kind: 'stroller', name: text('Stroller mode · Door 2', '婴儿车模式 · 2 号门') },
    ],
    channels: [
      { id: 'chime', icon: 'bell' }, { id: 'priority', icon: 'cane' }, { id: 'mobility', icon: 'chair' },
      { id: 'buggy', icon: 'stroller' }, { id: 'cab', icon: 'driver' },
    ],
    initial: initial(), buttons: inputs, groups, scenes,
    rules: [{ id: 'tail-permission', trigger: 'press', scope: ['tail-pad'], priority: 3, mode: 'match',
      when: { kind: 'switch', id: 'release-key', on: true },
      hit: [{ kind: 'request', id: 'tail-pad-call' }], miss: [{ kind: 'reject', id: 'tail-pad-call' }] }],
    retention: [{ kind: 'waiting', id: 'joint-pad-call', clock: 'freeze', resume: 'check' }],
    flows: routes(),
  };
}

// Expectations below are authored separately from the policy definitions.
// Never derive a pass threshold by reading back a vehicle parameter.
type Expectation = [Words, Observation];
function routes(): DemoFlow[] {
  function step(id: string, name: Words, command: Operation, time: number | DemoStep['timing'],
    ...checks: Expectation[]): DemoStep {
    return { id, name, command, timing: typeof time === 'number' ? { kind: 'delay', ms: time } : time,
      checks: checks.map(([label, expect], i) => ({ id: 'expected-' + id + '-' + i, name: label, expect })) };
  }
  const press = (id: string): Operation => ({ kind: 'press', id });
  const open = (id: string): Operation => ({ kind: 'door', id, open: true });
  const obstruction = (on: boolean): Operation => ({ kind: 'sensor', id: 'centre', on });
  const hold = (on: boolean): Operation => ({ kind: 'switch', id: 'buggy-hold', on });
  const lamp = (id: string, on: boolean, within = 0): Observation =>
    ({ kind: 'state', test: { kind: 'light', id, on }, within });
  const count = (event: 'ring' | 'rejected' | 'opening' | 'protection' | 'timer', id: string, n = 1, within = 0): Observation =>
    ({ kind: 'count', target: { event, id }, count: n, within, scope: 'caused' });
  const fullyOpen = (within: number): Observation =>
    ({ kind: 'state', test: { kind: 'door', id: 'centre', phase: 'open' }, within });
  return [
    { id: 'commute', name: text('Two stops, one driver light', '两项请求共用司机灯'), related: ['S01', 'S02'],
      initial: initial(), intervalMs: 3000, steps: [
        step('call-front', text('Press the front STOP button', '按下前厢普通下车按钮'), press('blue-rail'), 900,
          [text('Stop indicator on', '下车请求灯亮'), lamp('chime', true)],
          [text('Driver’s STOP on', '司机区 STOP 亮'), lamp('cab', true)],
          [text('One beep', '鸣响一次'), count('ring', 'blue-rail-call', 1, 500)]),
        step('call-aisle', text('Request a wheelchair stop', '按下轮椅下车按钮'), press('aisle-pad'), 1200,
          [text('Two beeps', '鸣响两次'), count('ring', 'aisle-pad-call', 2, 800)],
          [text('Wheelchair indicator on', '轮椅灯亮'), lamp('mobility', true)]),
        step('open-entry', text('Open Door 1', '开启 1 号门'), open('entry'), 1100,
          [text('Stop indicator off', '下车请求灯灭'), lamp('chime', false)],
          [text('The wheelchair request keeps STOP on', '轮椅请求使 STOP 保持亮'), lamp('cab', true)]),
        step('open-centre', text('Open Door 2', '开启 2 号门'), open('centre'), 2500,
          [text('STOP on during opening', '开启时 STOP 仍亮'), lamp('cab', true)],
          [text('Wheelchair indicator off at full opening', '全开时轮椅灯灭'), lamp('mobility', false, 1900)],
          [text('Driver’s STOP off at full opening', '全开时司机区 STOP 灭'), lamp('cab', false, 1900)]),
      ] },
    { id: 'release', name: text('Two ways to wait for permission', '使能前按键的两种结果'), related: ['S06', 'S07'],
      initial: initial(), intervalMs: 3300, steps: [
        step('deny-centre', text('Press outside Door 2', '按下 2 号门车外按钮'), press('centre-pad'), 1000,
          [text('Disabled. A new press is required.', '未使能，需要重按。'), count('rejected', 'centre-pad-call')]),
        step('queue-joint', text('Press outside Door 3', '按下 3 号门车外按钮'), press('joint-pad'), 1000,
          [text('Request stored for 8.6 s', '请求暂存 8.6 秒'), { kind: 'state', within: 0,
            test: { kind: 'waiting', id: 'joint-pad-call', on: true } }]),
        step('give-permission', text('Enable the passenger buttons', '开启乘客自助开门使能'),
          { kind: 'switch', id: 'release-key', on: true }, 1600,
          [text('Door 3 opens from memory', '暂存生效，3 号门开启'), count('opening', 'joint-exit')],
          [text('Door 2 stays closed', '2 号门仍然关闭'),
            { kind: 'state', test: { kind: 'door', id: 'centre', phase: 'closed' }, within: 0 }]),
        step('retry-centre', text('Press outside Door 2 again', '重按 2 号门车外按钮'), press('centre-pad'), 1200,
          [text('Door 2 starts opening', '2 号门开启'), count('opening', 'centre')],
          [text('Closes 4.1 s after fully opening', '全开 4.1 秒后开始关闭'), { kind: 'duration',
            start: { event: 'opened', id: 'centre' }, end: { event: 'closing', id: 'centre' },
            scope: 'caused', within: 6900, ms: 4100, tolerance: 80 }]),
      ] },
    { id: 'care', name: text('Two reasons to hold Door 2', '2 号门的两项保持原因'), related: ['S06', 'S08'],
      initial: { ...initial(), on: ['release-key'] }, intervalMs: 2200, steps: [
        step('care-entry', text('Press outside Door 2', '按下 2 号门车外按钮'), press('centre-pad'), 700,
          [text('Door 2 fully opens', '2 号门全开'), fullyOpen(1900)]),
        step('care-detect', text('Simulate an obstruction while closing', '关门途中触发防夹'), obstruction(true),
          { kind: 'wait', test: { kind: 'door', id: 'centre', phase: 'closing' }, stableMs: 400, limitMs: 9000 },
          [text('Door 2 reopens', '2 号门防夹重开'), count('protection', 'centre')]),
        step('care-next', text('Turn on stroller mode', '开启婴儿车模式'), hold(true), 1300,
          [text('Door 2 open with two holds', '两项保持，车门全开'), fullyOpen(700)]),
        step('care-clear', text('Clear the obstruction', '解除防夹'), obstruction(false), 800,
          [text('Stroller mode still holds the door', '婴儿车模式继续保持开门'), count('timer', 'centre', 0, 600)]),
        step('care-end', text('Turn off stroller mode', '关闭婴儿车模式'), hold(false), 1200,
          [text('A fresh countdown begins', '重新完整倒计时'), count('timer', 'centre')]),
      ] },
    { id: 'pulse', name: text('Repeat during a short signal', '短时亮灯期间重按'), related: ['S01'],
      initial: { ...initial(), open: ['entry'] }, intervalMs: 1800, steps: [
        step('pulse-first', text('Press the front STOP button', '按下前厢普通下车按钮'), press('blue-rail'), 800,
          [text('STOP on for 1.6 s', 'STOP 亮 1.6 秒'), { kind: 'duration', start: { event: 'on', id: 'cab' },
            end: { event: 'off', id: 'cab' }, ms: 1600, tolerance: 80, scope: 'caused', within: 2000 }]),
        step('pulse-again', text('Press again while the light is on', '亮灯时重按'), press('blue-rail'), 900,
          [text('No extra response for 0.9 s', '0.9 秒内无新增响应'), { kind: 'silent', scope: 'caused', within: 900 }]),
      ] },
  ];
}
