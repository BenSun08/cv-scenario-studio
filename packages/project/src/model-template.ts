import type { Customer, CustomerButton, PassengerGroup, ServiceDoor } from '@cv/core';

// Synthetic public orders. Scene choices and expectations are authored, never
// inferred from the runtime's applicability or from a prior run.
export const words = (en: string, zh: string) => ({ en, zh });
const manual = { requires: [], memory: 0, close: null, renew: false };
export function fleet(layout: Customer['layout'] = 'solo-3'): Customer {
  const articulated = layout.startsWith('artic');
  const count = Number(layout.at(-1));
  const doors: ServiceDoor[] = [];
  for (let number = 1; number <= count; number++) {
    const timed = (ms: number) => ({ ms, requires: [] });
    const permission = [{ id: 'enable', on: true }];
    doors.push({
      id: 'D' + number, section: articulated && number >= 3 ? 'rear' : 'front',
      kind: (['swing-1', 'slide-2', 'swing-2', 'slide-1'] as const)[number - 1]!,
      openingMs: number === 1 ? 2000 : 1400, closingMs: 3000,
      sensor: number === 1 ? null : { before: true, during: true },
      holds: number === 2 ? ['stroller'] : [], takeover: [],
      manual: { ...manual },
      outside: number === 1 ? { ...manual } : {
        requires: permission, memory: number === 3 ? 8000 : 0, close: timed(5000), renew: true,
      },
      inside: number === 1 ? { ...manual } : {
        requires: permission.map(s => ({ ...s })), memory: 0, close: timed(7000), renew: true,
      },
    });
  }
  const buttons: CustomerButton[] = [];
  const groups: PassengerGroup[] = [];
  const scenes: Customer['scenes'] = [];
  const scene = (id: Customer['scenes'][number]['id'], en: string, zh: string, button: string) =>
    scenes.push({ id, name: words(en, zh), buttons: [button] });
  function add(id: string, group: string, door: string, mount: CustomerButton['mount'],
    symbol: CustomerButton['symbol'], service: CustomerButton['service'], en: string, zh: string,
    outputs: string[], clear: string[], ordinary = false) {
    const name = words(en, zh);
    buttons.push({
      id, group, door, service, mount, symbol, name, leaf: mount === 'leaf' ? 1 : null,
      u: mount === 'pole' ? .16 : .56, height: 1220, quantity: id === 'stop' ? 12 : 1,
      backlight: { off: 'dark', standby: 'dark', ready: 'green', waiting: 'red', active: 'red' },
    });
    groups.push({
      id: group, name: { ...name }, clear, at: 'opening', whenOpenMs: ordinary ? 1300 : null, onClosing: 'finish',
      operate: service === 'door' ? { door, source: mount === 'leaf' ? 'outside' : 'inside' } : null,
      requires: [], repeat: { retime: false, ring: false, refresh: false }, linked: [],
      lights: outputs.map(channel => ({
        id: group + '-' + channel, channel, ms: null, retime: true, residual: false,
      })),
      sound: service === 'door' ? null : { count: 1, ms: 300, gapMs: 200, overlap: 'restart' },
    });
  }
  add('stop', 'ordinary', 'D1', 'pole', 'stop', 'alight', 'Request a stop', '普通下车请求',
    ['bell', 'driver'], doors.map(d => d.id), true);
  scene('S01', articulated ? 'Front · Stop' : 'Request a stop', articulated ? '前厢普通下车' : '普通乘客下车', 'stop');
  add('access', 'accessible', 'D2', 'wall', 'chair', 'alight', 'Wheelchair stop', '轮椅下车请求',
    ['chair', 'driver'], ['D2']);
  scene('S02', 'Wheelchair', '残疾人下车', 'access');
  add('pram', 'with-pram', 'D2', 'pole', 'stroller', 'alight', 'Stroller stop', '婴儿车下车请求',
    ['pram-light', 'driver'], ['D2']);
  scene('S03', articulated ? 'Front · Stroller' : 'Stroller', articulated ? '前厢婴儿车下车' : '婴儿车下车', 'pram');
  add('priority', 'priority-seat', 'D1', 'wall', 'cane', 'alight', 'Priority stop', '优先区下车请求',
    ['cane', 'driver'], ['D1']);
  scene('S04', 'Priority area', '优先区下车', 'priority');
  add('combo', 'boarding', 'D2', 'body', 'combo', 'board', 'Boarding assistance', '上车辅助请求',
    ['chair', 'pram-light', 'driver'], ['D2']);
  scene('S05', 'Wheelchair', '残疾人上车', 'combo');
  scene('S13', 'Stroller', '婴儿车上车', 'combo');
  if (articulated) {
    add('rear-stop', 'rear-ordinary', 'D3', 'pole', 'stop', 'alight', 'Rear stop', '后厢普通下车',
      ['bell', 'driver'], ['D3'], true);
    scene('S11', 'Rear · Stop', '后厢普通下车', 'rear-stop');
    add('rear-pram', 'rear-with-pram', 'D3', 'wall', 'stroller', 'alight', 'Rear stroller stop', '后厢婴儿车下车',
      ['pram-light', 'driver'], ['D3']);
    scene('S12', 'Rear · Stroller', '后厢婴儿车下车', 'rear-pram');
  }
  for (const [n, code, outside] of [[2, 'S06', true], [3, 'S07', true], [2, 'S08', false],
    [3, 'S09', false], [4, 'S10', false]] as const) {
    if (n > count) continue;
    const button = (outside ? 'out' : 'in') + n;
    const label = 'Door ' + n + (outside ? ' · Outside' : ' · Inside');
    const zh = n + ' 号门' + (outside ? '车外' : '车内');
    add(button, 'open-' + button, 'D' + n, outside ? 'leaf' : 'wall', 'stop', 'door',
      label + ' request', zh + '自助开门', [], []);
    scene(code, label, zh, button);
  }
  return {
    format: 'cv-customer/1', engine: 'sim3.1', player: 'player3.1', resources: 'fleet3.1',
    id: 'DEMO-ARCH-001', layout, language: 'en',
    model: articulated ? words('Aster 18 · Articulated', '星辰 18 米铰接车') : words('Aster 12 · City bus', '星辰 12 米城市客车'),
    initial: { power: true, on: [], open: [], obstructed: [] },
    switches: [
      { id: 'enable', kind: 'enable', name: words('Enable passenger door buttons', '乘客自助开门使能') },
      { id: 'stroller', kind: 'stroller', name: words('Stroller mode', '婴儿车模式') },
    ],
    channels: [
      { id: 'bell', icon: 'bell' }, { id: 'chair', icon: 'chair' }, { id: 'pram-light', icon: 'stroller' },
      { id: 'cane', icon: 'cane' }, { id: 'driver', icon: 'driver' },
    ],
    doors, buttons, groups, scenes, rules: [], retention: [], flows: [],
  };
}
