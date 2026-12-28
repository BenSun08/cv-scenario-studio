import { describe, expect, it, vi } from 'vitest';
import { Simulation } from '@cv/core';
import { BuzzerOutput } from '../../apps/player/src/buzzer';
import { fleet } from '../../tools/fleet';

describe('M3-06 audio is an observer', () => {
  it('does not delete a ring when playback is unavailable', async () => {
    const sim = new Simulation(fleet());
    const port = { pause: vi.fn(), play: vi.fn().mockRejectedValue(new Error('no output')), currentTime: 0 };
    const report = vi.fn();
    const output = new BuzzerOutput(port, report);
    sim.advance(0, [{ kind: 'press', id: 'stop' }]);
    output.sync(sim, false, true);
    await Promise.resolve();
    expect(report).toHaveBeenCalledWith('blocked');
    expect(sim.ringing).toBe(true);
    sim.advance(300);
    output.sync(sim, false, true);
    expect(sim.events.filter(e => e.kind === 'ring')).toHaveLength(1);
    expect(sim.ringing).toBe(false);
    expect(port.pause).toHaveBeenCalled();
  });
  it('resumes the same pulse without restarting and ignores an obsolete promise', async () => {
    const sim = new Simulation(fleet());
    let reject!: (e: Error) => void;
    const port = { pause: vi.fn(), play: vi.fn().mockImplementationOnce(() =>
      new Promise<void>((_, no) => { reject = no; })).mockResolvedValue(undefined), currentTime: 0 };
    const report = vi.fn();
    const output = new BuzzerOutput(port, report);
    sim.advance(0, [{ kind: 'press', id: 'stop' }]);
    output.sync(sim, false, true);
    port.currentTime = .1;
    output.sync(sim, true, true);
    output.sync(sim, false, true);
    output.sync(sim, false, true);
    reject(new Error('obsolete'));
    await Promise.resolve();
    await Promise.resolve();
    expect(port.currentTime).toBe(.1);
    expect(port.play).toHaveBeenCalledTimes(2);
    expect(report).not.toHaveBeenCalledWith('blocked');
    output.sync(sim, false, false);
    expect(report).toHaveBeenLastCalledWith('muted');
    expect(sim.ringing).toBe(true);
    output.dispose();
  });
});
