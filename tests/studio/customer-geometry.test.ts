import { expect, it } from 'vitest';
import { byId, parseCustomer, Simulation, type Customer } from '@cv/core';
import { buildBody, hardwarePoint, leafPose, passengerView } from '@cv/visuals';
import { fleet } from '../../tools/fleet';

it.each([
  ['solo-2', [1.14, 6.55], [0, 0]],
  ['solo-3', [1.14, 6.1, 10.65], [0, 0, 0]],
  ['artic-3', [1.14, 6.4, 12.45], [0, 0, 1]],
  ['artic-4', [1.14, 6.4, 12.45, 16.9], [0, 0, 1, 1]],
] as const)('M3-16 · %s has a single physical model', (layout, positions, sections) => {
  const o = parseCustomer(fleet(layout));
  const bus = buildBody(o);
  expect(bus.openings.map(d => d.x)).toEqual(positions);
  expect(bus.openings.map(d => d.section)).toEqual(sections);
  expect(bus.openings.map(d => d.id)).toEqual(o.doors.map(d => d.id));
  for (const [i, gate] of bus.openings.entries()) {
    const parent = bus.sections[sections[i]!]!;
    expect(gate.x).toBeCloseTo(parent.start + gate.localX);
    expect(gate.x - .67).toBeGreaterThan(parent.start);
    expect(gate.x + .67).toBeLessThan(parent.end);
    const door = o.doors[i]!;
    expect(leafPose(bus, door, 0).map(p => p.id)).toEqual(
      door.kind.endsWith('1') ? [door.id + '-1'] : [door.id + '-1', door.id + '-2']);
  }
  for (const b of o.buttons) {
    const mount = hardwarePoint(bus, o, b, .65);
    expect(mount.id).toBe(b.id);
    expect(mount.section).toBe(sections[o.doors.findIndex(d => d.id === b.door)]);
    expect(mount.y).toBeCloseTo(b.height / 1000);
    for (const view of ['3d', 'cabin', 'side', 'top'] as const) {
      const cam = passengerView(view, bus, null, .32, 1);
      const point = cam.project(mount);
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(cam.width);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(cam.height);
    }
  }
});

it.each(['swing-1', 'swing-2', 'slide-1', 'slide-2'] as const)('M3-17/18 · %s reverses and freezes', kind => {
  const o = fleet('artic-4');
  const d = byId(o.doors, 'D2');
  d.kind = kind;
  d.openingMs = 2000;
  const b = byId(o.buttons, 'out2');
  b.leaf = kind.endsWith('2') ? 2 : 1;
  const fixed = byId(o.buttons, 'combo');
  const bus = buildBody(o);
  const home = hardwarePoint(bus, o, b, 0);
  const mount = (t: number) => hardwarePoint(bus, o, b, t);
  if (kind.startsWith('slide')) {
    expect(mount(.2).x).toBeCloseTo(home.x);
    expect(mount(.2).z).toBeGreaterThan(home.z);
    expect(mount(1).z).toBeCloseTo(mount(.2).z);
    expect(Math.abs(mount(1).x - home.x)).toBeCloseTo(1.22 / b.leaf);
  } else {
    expect(mount(1).z).toBeLessThan(home.z);
    expect(Math.abs(leafPose(bus, d, 1)[0]!.angle)).toBeCloseTo(Math.PI / 2);
  }
  const sim = new Simulation(o);
  sim.advance(0, [{ kind: 'door', id: 'D2', open: true }]);
  sim.advance(2000, [{ kind: 'door', id: 'D2', open: false }]);
  sim.advance(3200, [{ kind: 'sensor', id: 'D2', on: true }]);
  expect(mount(sim.position('D2'))).toEqual(mount(.6));
  sim.advance(3600, [{ kind: 'power', on: false }]);
  sim.advance(9900);
  expect(mount(sim.position('D2')).x).toBeCloseTo(mount(.8).x);
  expect(hardwarePoint(bus, o, fixed, .8)).toEqual(hardwarePoint(bus, o, fixed, 0));
  const rear = byId(o.doors, 'D4');
  expect(leafPose(bus, rear, 1)[0]!.x).toBeLessThan(bus.length);
});

it('keeps sliding panels on their own section for every supported door position, including the end stops', () => {
  for (const layout of ['solo-2', 'solo-3', 'artic-3', 'artic-4'] as const) {
    for (const kind of ['slide-1', 'slide-2'] as const) {
      const o = fleet(layout);
      for (const d of o.doors) d.kind = kind;
      const bus = buildBody(o);
      for (const [i, d] of o.doors.entries()) {
        const opening = bus.openings[i]!;
        const section = bus.sections[opening.section]!;
        expect(section.doors.some(s => s.x === opening.x)).toBe(true);
        for (const leaf of leafPose(bus, d, 1)) {
          expect(leaf.x - leaf.width / 2).toBeGreaterThanOrEqual(section.start);
          expect(leaf.x + leaf.width / 2).toBeLessThanOrEqual(section.end);
        }
      }
    }
  }
});

it('rejects an explicit door position that only fits a closed pair or crosses the next opening', () => {
  const o = fleet('solo-2');
  o.body = { jointMm: 0, sections: [
    { id: 'front', lengthMm: 11000, axlesMm: [3000, 8000], stationsMm: [1200, 10250] },
  ] };
  expect(() => parseCustomer(o)).toThrow(/stationsMm.1/);
  o.body.sections[0]!.stationsMm = [4400, 6000];
  expect(() => parseCustomer(o)).toThrow(/stationsMm.1/);
  o.body.sections[0]!.stationsMm = [4400, 6500];
  expect(parseCustomer(o).body).toEqual(o.body);
});

it('uses order-local dimensions, rejects overlapping openings, missing sections and out-of-zone anchors', () => {
  const order: Customer = fleet('artic-3');
  order.body = { jointMm: 950, sections: [
    { id: 'front', lengthMm: 9700, axlesMm: [2900, 8300], stationsMm: [1200, 6300] },
    { id: 'rear', lengthMm: 7100, axlesMm: [4200], stationsMm: [1650] },
  ] };
  const bus = buildBody(parseCustomer(order));
  expect(bus.openings[2]!.x).toBeCloseTo(12.3);
  expect(bus.length).toBeCloseTo(17.75);
  order.body.sections[0]!.stationsMm[1] = 1800;
  expect(() => parseCustomer(order)).toThrow(/stationsMm/);
  order.body.sections[0]!.stationsMm[1] = 9100;
  expect(() => parseCustomer(order)).toThrow(/stationsMm/);
  order.body.sections.pop();
  expect(() => parseCustomer(order)).toThrow(/sections/);
});
