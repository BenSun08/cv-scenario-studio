import { Simulation, type Customer } from '@cv/core';
import { DemoRun } from './demo-run';

export type Replay = { rows: DemoRun['rows']; trace: ReturnType<Simulation['trace']>; timeouts: DemoRun['timeouts'] };
type Adapter = 'realtime' | 'accelerated' | 'next' | 'step' | 'fast' | 'batch';

// Replay ends at the final observation. The UI may continue to animate
// residual feedback afterwards, independently of the score.
export function replay(order: Customer, id: string, mode: Adapter): Replay {
  const run = new DemoRun(order, id, mode === 'batch' ? 'batch' : 'auto');
  let budget = 1_000_000;
  while (run.status === 'running') {
    if (!--budget || !Number.isFinite(run.next)) throw new Error('Unbounded flow ' + id);
    const row = run.cursor;
    do {
      const at = mode === 'realtime' ? run.now + 17 : mode === 'accelerated' ? run.now + 136 :
        mode === 'fast' || mode === 'batch' ? run.now + 60_000 : run.next;
      run.advance(at);
    } while (mode === 'step' && run.status === 'running' && row === run.cursor);
  }
  return { rows: run.rows, trace: run.engine.trace(), timeouts: run.timeouts };
}

export function runBatch(order: Customer): Replay[] {
  const checked = new Simulation(order).order;
  return checked.flows.map(flow => replay(checked, flow.id, 'batch'));
}
