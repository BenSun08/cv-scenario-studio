import { byId, copyState, Engine, type Command, type Fact, type Flow, type Order } from '@cv/core';
import { observe, type Check, type Result } from './observe';

export type Step = { id: string; at: number; command: Command; check?: Check };
type Pending = { input: Fact; check: Check };
type Position = { cursor: number; pending: Pending[]; results: Result[] };
type Checkpoint = { position: Position; engine: ReturnType<Engine['snapshot']> };

export class Trial {
  readonly engine: Engine;
  readonly history: { generation: number; events: readonly Fact[]; results: readonly Result[] }[] = [];
  private steps: Step[];
  private current: Position = { cursor: 0, pending: [], results: [] };
  private saved = new Map<string, Checkpoint>();
  private attempt = 1;

  constructor(order: Order, steps: Step[]) {
    this.engine = new Engine(order);
    const seen = new Set<string>();
    let previous = 0;
    for (const s of steps) {
      if (seen.has(s.id) || !s.id || !Number.isSafeInteger(s.at) || s.at < previous)
        throw new Error('Invalid step id or time: ' + s.id);
      if (s.check && (!Number.isSafeInteger(s.at + s.check.durationMs) || s.check.durationMs < 0))
        throw new Error('Invalid observation: ' + s.id);
      seen.add(s.id);
      previous = s.at;
    }
    this.steps = copyState(steps);
  }

  get results(): readonly Result[] { return this.current.results; }
  get generation() { return this.attempt; }
  get complete() { return this.current.cursor === this.steps.length && this.current.pending.length === 0; }

  advance(until: number, generation = this.attempt, stopOnDifference = false) {
    if (generation !== this.attempt) return;
    if (!Number.isSafeInteger(until) || until < this.engine.now) throw new Error('Invalid target');
    const state = this.current;
    let budget = 10000;
    do {
      if (--budget < 0) throw new Error('Trial event budget exceeded');
      const boundary = Math.min(until, this.engine.next ?? Infinity, this.steps[state.cursor]?.at ?? Infinity,
        ...state.pending.map(p => p.input.at + p.check.durationMs));
      const batch: Step[] = [];
      // Save the whole instant before queuing any simultaneous inputs. A retry
      // replays the ordered group so protection can still precede auto-close.
      if (this.steps[state.cursor]?.at === boundary) {
        const checkpoint = { position: copyState(state), engine: this.engine.snapshot() };
        while (this.steps[state.cursor]?.at === boundary) {
          const step = this.steps[state.cursor++]!;
          this.saved.set(step.id, checkpoint);
          this.engine.enqueue(step.id, step.at, step.command);
          batch.push(step);
        }
      }
      this.engine.advance(boundary);
      for (const step of batch) {
        if (!step.check) continue;
        const input = this.engine.events.find(e => e.command === step.id && !e.parents.length);
        if (!input) throw new Error('Missing input: ' + step.id);
        state.pending.push({ input, check: step.check });
      }
      let freeze = false;
      state.pending = state.pending.filter(({ input, check }) => {
        const row = observe(this.engine.events, input, check, this.engine.now);
        if (!row) return true;
        state.results.push(row);
        if (row.result !== 'pass') freeze = true;
        return false;
      });
      if (freeze && stopOnDifference) return;
    } while (this.engine.now < until);
  }

  retry(stepId: string) {
    const checkpoint = this.saved.get(stepId);
    if (!checkpoint) throw new Error('No step checkpoint: ' + stepId);
    this.history.push(copyState({ generation: this.attempt, results: this.results, events: this.engine.events }));
    this.attempt++;
    this.engine.restore(checkpoint.engine);
    this.current = copyState(checkpoint.position);
    for (const step of this.steps.slice(this.current.cursor)) this.saved.delete(step.id);
  }
}

export function flowTrial(order: Order, flow: Flow, at = 0) {
  const config = byId(order.doors, flow.doorId);
  return new Trial(order, [{
    id: flow.id, at, command: { kind: 'press', button: flow.buttonId },
    check: { kind: 'delay', subject: flow.doorId, expected: flow.expectedMs, durationMs: config.openingMs + 60000 },
  }]);
}
