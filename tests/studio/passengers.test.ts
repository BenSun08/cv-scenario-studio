import { describe, it, expect } from 'vitest';
import { Simulation, type Customer, type PassengerGroup } from '@cv/core';
import { fleet } from '../../tools/fleet';

const press = { kind: 'press', id: 'stop' } as const;
const close = { kind: 'door', id: 'D1', open: false } as const;
const open = { ...close, open: true };
const lit = (s: Simulation) => s.channels.slice().sort();
function sample(configure: (g: PassengerGroup, o: Customer) => void) {
  const o = fleet('solo-2');
  configure(o.groups[0]!, o);
  return new Simulation(o);
}

describe('M3-04…06 · independent requests, lights and buzzer', () => {
  it('TEST-004 uses one installed combination button and independent backlight linking', () => {
    const o = fleet();
    const a = o.scenes.find(s => s.id === 'S05')!.buttons[0]!;
    const b = o.scenes.find(s => s.id === 'S13')!.buttons[0]!;
    const g = o.groups.find(x => x.id === 'boarding')!;
    g.linked = ['stop'];
    o.buttons.push({ ...o.buttons.find(x => x.id === 'combo')!, id: 'second' });
    o.scenes.find(s => s.id === 'S05')!.buttons.push('second');
    const sim = new Simulation(o);
    sim.advance(0, [{ ...press, id: a }, { ...press, id: b }]);
    expect(sim.requests.map(r => r.group)).toEqual(['boarding']);
    expect(lit(sim)).toEqual(['chair', 'driver', 'pram-light']);
    expect(sim.backlight('stop')).toBe('red');
    expect(sim.backlight('combo')).toBe('red');
    expect(sim.backlight('second')).toBe('green');
    expect(sim.events.filter(e => e.kind === 'ring')).toHaveLength(1);
  });

  it('keeps each pressed backlight in a shared request without linking untouched controls', () => {
    const sim = sample((_, order) => {
      for (const id of ['second', 'third']) order.buttons.push({ ...order.buttons[0]!, id });
    });
    sim.advance(0, [press]);
    const before = sim.snapshot();
    sim.advance(40, [{ ...press, id: 'second' }, { ...press, id: 'second' }]);
    expect(sim.requests).toHaveLength(1);
    const lights = () => ['stop', 'second', 'third'].map(id => sim.backlight(id));
    expect(lights()).toEqual(['red', 'red', 'green']);
    expect(sim.events.filter(e => e.kind === 'ring')).toHaveLength(1);
    sim.advance(80, [open]);
    expect(lights()).toEqual(['green', 'green', 'green']);
    sim.restore(before);
    expect(lights()).toEqual(['red', 'green', 'green']);
  });

  it.each(['freeze', 'continue'] as const)('retains queued tones using their own %s policy while unpowered', clock => {
    const sim = sample((g, order) => {
      g.sound!.ms = 100;
      order.groups[1]!.sound!.overlap = 'queue';
      for (const id of ['ordinary', 'accessible']) {
        order.retention.push({ kind: 'active', id, clock: 'continue', resume: 'restore' },
          { kind: 'feedback', id, clock: id === 'ordinary' ? 'continue' : clock, resume: 'restore' });
      }
    });
    sim.advance(0, [press, { ...press, id: 'access' }]);
    sim.advance(50, [{ kind: 'power', on: false }]);
    sim.advance(500);
    expect(sim.ringing).toBe(false);
    sim.advance(600, [{ kind: 'power', on: true }]);
    expect(sim.events.filter(e => e.kind === 'ring').map(e => e.at)).toEqual([0, clock === 'freeze' ? 600 : 100]);
    sim.advance(899);
    expect(sim.ringing).toBe(clock === 'freeze');
    sim.advance(900);
    expect(sim.ringing).toBe(false);
  });

  it.each(['finish', 'release', 'next-opening'] as const)('FP02 closing policy %s', policy => {
    const sim = sample((g, o) => { g.onClosing = policy; o.initial.open = ['D1']; });
    sim.advance(0, [press]);
    sim.advance(500, [close]);
    expect(sim.channels.length).toBe(policy === 'release' ? 0 : 2);
    sim.advance(1300);
    expect(sim.channels.length).toBe(policy === 'next-opening' ? 2 : 0);
    sim.advance(1400, [open]);
    expect(sim.channels).toHaveLength(0);
  });

  it.each([[false, false], [true, false], [false, true], [true, true]] as const)(
    'FP02 ring=%s retime=%s', (ring, retime) => {
      const sim = sample((g, o) => { g.repeat = { ring, retime, refresh: false }; o.initial.open = ['D1']; });
      sim.advance(0, [press]);
      sim.advance(800, [press]);
      sim.advance(2300);
      expect(sim.events.filter(e => e.kind === 'ring').map(e => e.at)).toEqual(ring ? [0, 800] : [0]);
      expect(sim.events.filter(e => e.kind === 'off').map(e => e.at)).toEqual(retime ? [2100, 2100] : [1300, 1300]);
      expect(sim.events.filter(e => e.kind === 'repeat')).toHaveLength(1);
      expect(sim.requests).toHaveLength(0);
    });

  it.each([[1000, true], [3000, false]] as const)('TEST-013/020 bell %i retime %s', (bell, retime) => {
    const sim = sample(g => {
      g.repeat.retime = true;
      Object.assign(g.lights[0]!, { ms: bell, retime });
      g.lights[1]!.ms = 3000;
    });
    sim.advance(0, [press]);
    const saved = sim.snapshot();
    sim.advance(2000, [press]);
    sim.advance(5000);
    expect(sim.events.filter(e => e.kind === 'off').map(e => [e.subject, e.at])).toEqual([['bell', bell], ['driver', 5000]]);
    expect(sim.events.filter(e => e.kind === 'retime').map(e => e.subject)).toEqual(['ordinary-driver']);
    expect(sim.events.filter(e => e.kind === 'ring')).toHaveLength(1);
    expect(sim.requests).toHaveLength(1);
    sim.restore(saved);
    sim.advance(5000);
    expect(sim.events.filter(e => e.kind === 'off').map(e => e.at)).toEqual([bell, 3000]);
  });

  it.each(['freeze', 'continue'] as const)('uses the residual lamp’s %s clock after the request has ended', clock => {
    const s = sample((g, o) => {
      Object.assign(g.lights[0]!, { ms: 5000, residual: true });
      o.retention.push({ kind: 'active', id: g.id, clock, resume: 'restore' },
        { kind: 'feedback', id: g.id, clock, resume: 'restore' });
    });
    const off = { kind: 'power', on: false } as const;
    s.advance(0, [press]);
    s.advance(100, [open]);
    expect(s.requests).toHaveLength(0);
    s.advance(200, [off]);
    expect(s.channels).toEqual([]);
    expect(s.demands).toHaveLength(1);
    s.advance(1200, [{ ...off, on: true }]);
    const end = clock === 'freeze' ? 6000 : 5000;
    s.advance(end - 1);
    expect(lit(s)).toEqual(['bell']);
    s.advance(end);
    expect(lit(s)).toEqual([]);
    expect(s.demands).toHaveLength(0);
  });

  it('keeps old residual and new demand separate, including a shared channel', () => {
    const s = sample((g, o) => {
      Object.assign(g.lights[0]!, { ms: 1300, residual: true });
      o.groups[1]!.lights[0]!.channel = 'bell';
    });
    s.advance(0, [press]);
    s.advance(500, [open]);
    expect(lit(s)).toEqual(['bell']);
    expect(s.requests).toHaveLength(0);
    s.advance(800, [press, { ...press, id: 'access' }]);
    s.advance(1300);
    expect(s.demands.filter(d => d.channel === 'bell')).toHaveLength(2);
    expect(s.events.filter(e => e.kind === 'off' && e.subject === 'bell')).toHaveLength(0);
    s.advance(1400, [{ kind: 'clear' }]);
    expect(s.channels).toHaveLength(0);
    s.advance(9000);
    expect(s.events.filter(e => e.kind === 'off' && e.subject === 'bell')).toHaveLength(1);
  });

  it.each([
    ['restart', [0, 50, 200]], ['ignore', [0, 150]], ['queue', [0, 150, 250, 400]],
  ] as const)('buzzer %s, spacing and cancellation', (overlap, starts) => {
    const s = sample(g => {
      g.sound = { count: 2, ms: 100, gapMs: 50, overlap };
      g.repeat.ring = true;
    });
    s.advance(0, [press]);
    s.advance(50, [press]);
    s.advance(900);
    expect(s.events.filter(e => e.kind === 'ring').map(e => e.at)).toEqual(starts);
    expect(s.events.filter(e => e.kind === 'quiet').at(-1)!.at).toBe(starts.at(-1)! + 100);
    expect(s.ringing).toBe(false);
  });

  it('cancels continuous sound and queued repetitions on clear', () => {
    const s = sample(g => {
      g.sound = { count: 'continuous', ms: 100, gapMs: 10, overlap: 'queue' };
      g.repeat.ring = true;
    });
    s.advance(0, [press, press]);
    s.advance(5000);
    expect(s.ringing).toBe(true);
    s.advance(5001, [{ kind: 'clear' }]);
    s.advance(9000);
    expect(s.ringing).toBe(false);
    expect(s.events.filter(e => e.kind === 'ring')).toHaveLength(1);
  });
});
