import { describe, expect, it } from 'vitest';
import { Simulation, type Operation, type Customer } from '@cv/core';
import { fleet } from '../../tools/fleet';

const enable = { kind: 'switch', id: 'enable', on: true } as const;
const open = (id = 'D2', open = true): Operation => ({ kind: 'door', id, open });
const press = (id: string): Operation => ({ kind: 'press', id });
const hold = (on: boolean): Operation => ({ kind: 'switch', id: 'stroller', on });
const sensor = (on: boolean): Operation => ({ kind: 'sensor', id: 'D2', on });
const clear = { kind: 'clear' } as const;
const power = (on: boolean): Operation => ({ kind: 'power', on });
const setup = (change: (o: Customer) => void) => {
  const o = fleet();
  change(o);
  return new Simulation(o);
};
describe('M3-07…10 physical doors and power policies', () => {
  it('reverses at 60% with only 800 ms to go, no phantom closure', () => {
    const sim = setup(o => { o.initial.open = ['D1']; });
    sim.advance(0, [open('D1', false)]);
    sim.advance(1200, [open('D1')]);
    expect(sim.position('D1')).toBeCloseTo(.6);
    sim.advance(1600);
    expect(sim.position('D1')).toBeCloseTo(.8);
    sim.advance(5000);
    expect(sim.events.filter(e => ['opened', 'closed'].includes(e.kind)).map(e => e.at)).toEqual([2000]);
  });

  it.each(['before', 'at', 'after', 'manual', 'clear', 'refresh'] as const)('TEST-005 %s', mode => {
    const sim = setup(o => { o.groups.find(g => g.id === 'open-out3')!.repeat.refresh = mode === 'refresh'; });
    sim.advance(0, [press('out2'), press('out3')]);
    expect(sim.events.some(e => e.kind === 'rejected' && e.subject === 'open-out2')).toBe(true);
    expect(sim.requests[0]).toMatchObject({ group: 'open-out3', due: 8000 });
    if (mode === 'manual') sim.advance(100, [open('D3')]);
    if (mode === 'clear') sim.advance(200, [clear]);
    if (mode === 'refresh') sim.advance(3000, [press('out3')]);
    sim.advance(mode === 'before' ? 7999 : mode === 'at' ? 8000 : 8001, [enable]);
    expect(sim.door('D2').phase).toBe('closed');
    expect(sim.door('D3').source).toBe(mode === 'before' || mode === 'refresh' ? 'outside' : mode === 'manual' ? 'manual' : null);
    expect(sim.requests).toHaveLength(0);
  });

  it('TEST-006 closes at 5 s and 17 s, independent double holds and clear', () => {
    const sim = setup(o => { o.initial.on = ['enable']; o.doors[1]!.outside.close!.requires = [{ id: 'enable', on: true }]; });
    sim.advance(0, [press('out2'), press('out3')]);
    sim.advance(3400, [hold(true)]);
    sim.advance(9400, [sensor(true)]);
    expect(sim.holds('D2')).toEqual(['stroller', 'sensor']);
    sim.advance(11400, [hold(false)]);
    expect(sim.holds('D2')).toEqual(['sensor']);
    sim.advance(13400, [sensor(false)]);
    sim.advance(15400, [clear]);
    expect(sim.door('D2').due).toBe(18400);
    sim.advance(18400);
    expect(sim.events.filter(e => e.kind === 'closing').map(e => [e.subject, e.at - 1400]))
      .toEqual([['D3', 5000], ['D2', 17000]]);
    sim.advance(18900, [sensor(true)]);
    expect(sim.door('D2').phase).toBe('opening');
    expect(sim.door('D3').phase).toBe('closed');
    sim.reset();
    sim.advance(30000);
    expect(sim.events).toHaveLength(0);
    expect(sim.door('D2').phase).toBe('closed');
  });

  it.each([false, true])('TEST-007 takeover=%s remains through protection reopen', allowed => {
    const sim = setup(o => {
      if (allowed) o.doors[1]!.takeover = [{ from: 'manual', to: 'inside' }];
    });
    sim.advance(0, [open()]);
    sim.advance(1500, [press('in2')]); // rejected, no takeover
    expect(sim.door('D2').source).toBe('manual');
    sim.advance(1800, [enable, press('in2')]);
    expect(sim.door('D2').due).toBe(allowed ? 8800 : null);
    sim.advance(2300, [open('D2', false)]);
    sim.advance(2600, [sensor(true)]);
    expect(sim.door('D2').source).toBe(allowed ? 'inside' : 'manual');
    sim.advance(3000, [sensor(false)]);
    expect(sim.door('D2').due).toBe(allowed ? 10000 : null);
  });

  it('distinguishes pre-close and in-motion checks for manual controls', () => {
    const sim = setup(o => { o.doors[1]!.sensor!.before = false; o.initial.open = ['D2']; });
    sim.advance(10, [sensor(true), open('D2', false)]);
    expect(sim.events.some(e => e.kind === 'protection')).toBe(true);
    expect(sim.door('D2').phase).toBe('open');
    expect(sim.holds('D2')).toContain('sensor');
    const other = setup(o => { o.doors[1]!.sensor!.during = false; o.initial.open = ['D2']; });
    other.advance(10, [sensor(true), open('D2', false)]);
    expect(other.door('D2').phase).toBe('open');
    other.advance(100, [sensor(false), open('D2', false)]);
    other.advance(200, [sensor(true)]);
    expect(other.door('D2').phase).toBe('closing');
  });

  it.each(['opening', 'opened'] as const)('TEST-001/002 requires real %s, never an intent', at => {
    const sim = setup(o => { o.groups[0]!.at = at; o.doors[0]!.manual.requires = [{ id: 'enable', on: true }]; });
    sim.advance(0, [press('stop'), press('access'), open('D1')]);
    expect(sim.channels).toEqual(expect.arrayContaining(['bell', 'chair', 'driver']));
    sim.advance(500, [enable, open('D1')]);
    expect(sim.channels.includes('bell')).toBe(at === 'opened');
    sim.advance(2500);
    expect([...sim.channels].sort()).toEqual(['chair', 'driver']);
    expect(sim.events.filter(e => e.kind === 'released' && e.subject === 'ordinary')).toHaveLength(1);
    sim.advance(2600, [open('D2')]);
    expect(sim.channels).toHaveLength(0);
  });

  it('TEST-008 default power cuts movement, feedback and timers, keeps sensor, waits for new command', () => {
    const sim = new Simulation(fleet());
    sim.advance(0, [press('stop'), open(), sensor(true), press('access')]);
    sim.advance(700, [power(false)]);
    expect(sim.door('D2').phase).toBe('stopped');
    expect(sim.channels).toHaveLength(0);
    expect(sim.ringing).toBe(false);
    sim.advance(800, [power(true)]);
    sim.advance(10000);
    expect(sim.door('D2').sensor).toBe(true);
    expect(sim.position('D2')).toBeCloseTo(.5);
    expect(sim.requests).toHaveLength(0);
  });

  it.each(['freeze', 'continue', 'wait', 'clear'] as const)('TEST-008 stored permission %s', choice => {
    const sim = setup(o => { o.retention = [{
      kind: 'waiting', id: 'open-out3', clock: choice === 'continue' ? 'continue' : 'freeze',
      resume: choice === 'wait' ? 'wait' : 'check',
    }]; });
    sim.advance(0, [press('out3')]);
    sim.advance(3000, [power(false)]);
    if (choice === 'clear') sim.advance(3500, [clear]);
    sim.advance(9000, [enable, power(true)]);
    expect(sim.door('D3').phase).toBe(choice === 'freeze' ? 'opening' : 'closed');
    if (choice === 'wait') {
      expect(sim.requests[0]!.due).toBe(14000);
      sim.advance(9500, [press('out3')]);
      expect(sim.door('D3').phase).toBe('opening');
    }
  });

  it('freezes feedback independently, restores only current demands and resumes permitted door', () => {
    const sim = setup(o => {
      o.groups[0]!.lights[0]!.ms = 2200;
      o.retention = [
        { kind: 'active', id: 'ordinary', clock: 'continue', resume: 'restore' },
        { kind: 'feedback', id: 'ordinary', clock: 'freeze', resume: 'restore' },
        { kind: 'door', id: 'D2', clock: 'freeze', resume: 'check' },
      ];
    });
    sim.advance(0, [open(), press('stop')]);
    sim.advance(400, [power(false)]);
    sim.advance(7400);
    expect(sim.channels).toHaveLength(0);
    expect(sim.position('D2')).toBeCloseTo(400 / 1400);
    sim.advance(7400, [power(true)]);
    expect(sim.channels).toContain('bell');
    sim.advance(8400);
    expect(sim.door('D2').phase).toBe('open');
    sim.advance(9200);
    expect(sim.channels).not.toContain('bell');
    expect(sim.channels).toContain('driver');
  });
});
