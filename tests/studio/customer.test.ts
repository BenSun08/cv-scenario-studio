import { describe, expect, it } from 'vitest';
import { applicableScenes, parseCustomer, parseCustomerPayload, Simulation, type Customer } from '@cv/core';
import { fleet } from '../../tools/fleet';

describe('M3-01 fixed customer projection', () => {
  it.each([
    ['solo-2', '01 02 03 04 05 06 08 13'],
    ['solo-3', '01 02 03 04 05 06 07 08 09 13'],
    ['artic-3', '01 02 03 04 05 06 07 08 09 11 12 13'],
    ['artic-4', '01 02 03 04 05 06 07 08 09 10 11 12 13'],
  ] as const)('%s exposes only installed devices by identity', (layout, expected) => {
    const order = parseCustomer(fleet(layout));
    expect(order.language).toBe('en');
    const scenes = applicableScenes(order);
    expect(Object.keys(scenes).sort()).toEqual(expected.split(' ').map(n => 'S' + n));
    expect(scenes.S05).toEqual(['combo']);
    expect(scenes.S13).toEqual(['combo']);
    expect(scenes.S01).toEqual(['stop']);
    expect(order.scenes.map(s => s.id).sort()).toEqual(Object.keys(scenes).sort());
    const engine = new Simulation(order);
    expect(engine.events).toHaveLength(0);
    expect(parseCustomerPayload(encodeURIComponent(JSON.stringify(order)))).toEqual(order);
  });

  it('allows a selected subset and an omitted optional equipment class', () => {
    const order = fleet('artic-4');
    order.buttons = order.buttons.filter(b => b.id !== 'rear-stop');
    order.scenes = order.scenes.filter(s => s.id === 'S02');
    expect(applicableScenes(order)).not.toHaveProperty('S11');
    expect(parseCustomer(order).scenes).toHaveLength(1);
  });

  const bad: [string, (o: Customer) => void, RegExp][] = [
    ['bad engine', o => { Object.assign(o, { engine: 'new' }); }, /engine/],
    ['private field', o => { Object.assign(o.buttons[0]!, { partNo: 'internal' }); }, /buttons/],
    ['orphan door', o => { o.buttons[0]!.door = 'missing'; }, /buttons.*door/],
    ['wrong leaf', o => { o.buttons[0]!.mount = 'leaf'; o.buttons[0]!.leaf = 2; }, /leaf/],
    ['duplicate identity', o => { o.groups[0]!.id = 'D1'; }, /duplicate.*D1/i],
    ['no sensor', o => { o.doors[1]!.sensor = null; }, /D2.*sensor/],
    ['missing label', o => { o.scenes[0]!.name.zh = ' '; }, /scenes.*zh/],
    ['wrong scene', o => { o.scenes[0]!.id = 'S11'; }, /S11/],
    ['wrong section', o => { o.doors[1]!.section = 'rear'; }, /section/],
    ['uninstalled switch', o => { o.switches = []; }, /enable|stroller/],
    ['orphan feedback', o => { o.groups[0]!.lights[0]!.channel = 'x'; }, /channel/],
    ['infinite residual', o => { o.groups[0]!.lights[0]!.residual = true; }, /residual/],
    ['bad recovery', o => { o.retention = [{ kind: 'waiting', id: 'ordinary', clock: 'freeze', resume: 'check' }]; }, /retention/],
    ['impossible action', o => { o.scenes[0]!.buttons = ['combo']; }, /S01/],
  ];
  it.each(bad)('diagnoses %s in customer input', (_, mutate, path) => {
    const order = fleet('solo-2');
    mutate(order);
    expect(() => parseCustomer(order)).toThrow(path);
  });
});
