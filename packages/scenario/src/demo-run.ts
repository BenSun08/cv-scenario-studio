import { byId, checkFlow, demoSchema, copyState, Simulation, type Customer, type DemoFlow, type DemoStep, type Operation } from '@cv/core';
import { durationStart, inspect, type ObservationPoint, type Outcome } from './judge';

type Policy = 'auto' | 'guided' | 'batch' | 'free';
type Status = 'running' | 'paused' | 'timeout' | 'difference' | 'done' | 'interval' | 'free';
type Position = {
  cursor: number; base: number; since: number | null; rows: Outcome[]; pending: ObservationPoint[];
  timeouts: { step: string; at: number }[]; deviations: { step: string; input: number }[];
};
type Checkpoint = { state: Position; simulation: ReturnType<Simulation['snapshot']> };
const initial = (): Position => ({ cursor: 0, base: 0, since: null, rows: [], pending: [], timeouts: [], deviations: [] });
const same = (a: Operation, b: Operation) => a.kind === b.kind &&
  (!('id' in a) || ('id' in b && a.id === b.id)) &&
  (!('open' in a) || ('open' in b && a.open === b.open)) &&
  (!('on' in a) || ('on' in b && a.on === b.on));

export type CommandProbe=(engine:Simulation,action:Operation,when:'before'|'after')=>void;
export class DemoRun {
  engine: Simulation;
  readonly flow: DemoFlow | null;
  readonly mode: Policy;
  status: Status;
  loop = false;
  round = 1;
  completed = 0;
  generation = 1;
  readonly history: { attempt: number; state: Position; trace: ReturnType<Simulation['trace']> }[] = [];
  private state = initial();
  private saved = new Map<number, Checkpoint>();
  private failure: number | null = null;
  private restartAt: number | null = null;

  constructor(order: Customer, source?: string|DemoFlow, mode: Exclude<Policy, 'free'> = 'auto',
    private readonly probe?:CommandProbe) {
    // A case is an external program. It cannot add a configuration,
    // control or flow to the public order under test.
    const external=typeof source==='object'?demoSchema.parse(source):null;
    const flow=typeof source==='string'?byId(order.flows,source):external;
    this.mode = flow ? mode : 'free';
    this.status = flow ? 'running' : 'free';
    this.engine = new Simulation(order,flow?.initial,flow?.id);
    if (external) checkFlow(this.engine.order,external);
    this.flow = typeof source==='string'?byId(this.engine.order.flows,source):external;
    this.beginWait();
  }

  get now() { return this.engine.now; }
  get cursor() { return this.state.cursor; }
  get rows(): readonly Outcome[] { return this.state.rows; }
  get timeouts() { return this.state.timeouts; }
  get deviations() { return this.state.deviations; }
  get failedStep() { return this.failure; }
  get current() { return this.flow?.steps[this.cursor]; }
  get frozen() { return ['paused', 'difference', 'timeout'].includes(this.status); }
  get summary() {
    const counts = { pass: 0, difference: 0, timeout: 0, uncovered: 0, pending: 0 };
    for (const row of this.rows) counts[row.result]++;
    return counts;
  }
  get next() {
    if (this.frozen) return Infinity;
    return Math.min(this.engine.next ?? Infinity, this.restartAt ?? Infinity,
      this.status === 'running' ? this.nextStepTime() : Infinity,
      ...this.state.pending.map(p => p.end));
  }

  // Anchor a true condition when the step becomes current, even if no
  // adapter tick is delivered until after the wait limit.
  private beginWait() {
    const timing = this.current?.timing;
    this.state.since = timing?.kind === 'wait' && this.engine.test(timing.test) ? this.now : null;
  }

  private nextStepTime() {
    const step = this.current;
    if (!step || this.rows.length > this.cursor) return Infinity;
    if (this.mode === 'guided') return step.command ? Infinity : this.now;
    const t = step.timing;
    if (t.kind === 'delay') return Math.max(this.now, this.state.base + t.ms);
    const start = this.state.since ?? Infinity;
    return Math.max(this.now, Math.min(this.state.base + t.limitMs, start + t.stableMs));
  }

  private ready(step: DemoStep) {
    if (this.mode === 'guided') return !step.command;
    const timing = step.timing;
    if (timing.kind === 'delay') return this.now >= this.state.base + timing.ms;
    this.state.since = this.engine.test(timing.test) ? this.state.since ?? this.now : null;
    return this.state.since !== null && this.now >= this.state.since + timing.stableMs;
  }

  private moveCursor() {
    this.state.cursor++;
    this.state.base = this.now;
    this.beginWait();
  }

  private execute(step: DemoStep, command: Operation | null) {
    const s = this.state;
    if (this.mode !== 'batch') this.saved.set(this.cursor, { state: copyState(s), simulation: this.engine.snapshot() });
    const start = this.engine.events.length;
    if(command) this.probe?.(this.engine,command,'before');
    const input = command ? this.engine.input(command, step.id) : null;
    if(command) this.probe?.(this.engine,command,'after');
    const row = s.rows.length;
    s.rows.push({ step: step.id, at: this.now, start, command: input?.command ?? null, result: 'pending', checks: [] });
    step.checks.forEach(({ expect }, check) => s.pending.push({ row, check, end: this.now + expect.within }));
    if (this.mode !== 'guided') this.moveCursor();
  }

  private observe(betweenCommands = false) {
    const s = this.state;
    const steps = this.flow!.steps;
    s.pending = s.pending.filter(point => {
      const row = s.rows[point.row]!;
      const step = steps[point.row]!;
      const result = inspect(this.engine, row, step, point);
      if (!result) return true;
      if (betweenCommands) {
        const check = step.checks[point.check]!.expect;
        // A reached state or a completed duration is already witnessed,
        // even if the next command changes it in this same millisecond.
        // Only irrevocable conclusions may stop the next action. Even
        // caused counts can still change if another simultaneous input
        // releases a stored request with both commands as parents.
        if (check.kind === 'state') {
          if (result.reason !== 'matched') return true;
        } else if (check.kind === 'duration') {
          if (result.actual === null) return true;
        } else if (result.reason !== 'extra' && result.reason !== 'order') return true;
      }
      row.checks.push(result);
      if (result.reason !== 'matched') {
        row.result = 'difference';
        if (this.mode !== 'batch') this.failure = Math.min(this.failure ?? Infinity, point.row);
      }
      if (row.checks.length === step.checks.length) {
        row.checks.sort((a, b) => step.checks.findIndex(t => t.id === a.id) - step.checks.findIndex(t => t.id === b.id));
        if (row.result === 'pending') row.result = 'pass';
      }
      return false;
    });
    if (this.failure !== null) this.status = 'difference';
    if (this.mode !== 'guided' || this.status !== 'running') return;
    const current = s.rows[this.cursor];
    if (!current || current.checks.some(c => c.reason !== 'matched')) return;
    const pending = s.pending.filter(p => p.row === this.cursor);
    // Let the next operation overlap a duration only after its start was witnessed.
    if (pending.every(p => {
      const check = steps[p.row]!.checks[p.check]!.expect;
      return check.kind === 'duration' && !!durationStart(this.engine, current, check, p.end);
    })) this.moveCursor();
  }

  private timedOut() {
    const step = this.current;
    if (!step || step.timing.kind !== 'wait' || this.mode === 'guided' ||
        this.now < this.state.base + step.timing.limitMs) return;
    this.state.timeouts.push({ step: step.id, at: this.now });
    this.status = 'timeout';
    if (this.mode === 'batch') {
      this.recordMiss('timeout');
      while (this.current) this.recordMiss('uncovered');
      this.status = 'running';
    }
  }

  private recordMiss(result: 'timeout' | 'uncovered') {
    this.state.rows.push({ step: this.current!.id, at: this.now, start: this.engine.events.length,
      command: null, result, checks: [] });
    this.moveCursor();
  }

  private complete() {
    if (this.current || this.state.pending.length || this.status !== 'running') return false;
    this.completed++;
    if (this.loop && this.mode === 'auto') {
      this.restartAt = this.now + this.flow!.intervalMs;
      this.status = 'interval';
      return false;
    }
    this.status = 'done';
    return true;
  }

  // Stop between ordered commands even at one timestamp. Defer settling
  // conditional closes until the last simultaneous operation is submitted.
  singleStep() {
    if (this.mode !== 'auto' || this.status !== 'running') return;
    const limit = this.rows.length + 1;
    let budget = 100000;
    while (this.rows.length < limit && this.status === 'running') {
      if (!--budget || !Number.isFinite(this.next)) throw Error('Unbounded step');
      this.drive(this.next, [], this.generation, limit);
    }
  }

  // The adapter supplies elapsed logical time. There is no browser clock in
  // the scheduler. Inputs here are ordered before a due conditional close.
  advance(until: number, inputs: Operation[] = [], generation = this.generation) {
    this.drive(until, inputs, generation, Infinity);
  }
  private drive(until: number, inputs: Operation[], generation: number, limit: number) {
    if (generation !== this.generation || this.frozen) return;
    if (!Number.isSafeInteger(until) || until < this.now) throw new RangeError('Invalid logical target');
    if (this.status === 'free' || this.status === 'done') {
      this.engine.advance(until, inputs);
      return;
    }
    let budget = 100000;
    do {
      if (--budget === 0) throw new Error('Playback budget exceeded');
      const boundary = Math.min(until, this.next);
      this.engine.begin(boundary);
      if (boundary === until) {
        for (const action of inputs) {
          if (this.state.pending.length) this.observe(true);
          if (this.frozen) break;
          const target = this.current;
          if (this.mode === 'guided' && target?.command && this.rows.length === this.cursor && same(target.command, action))
            this.execute(target, action);
          else {
            const input = this.engine.input(action);
            if (this.mode === 'guided' && target) this.state.deviations.push({ step: target.id, input: input.id });
          }
          if (this.current?.timing.kind === 'wait' && !this.engine.test(this.current.timing.test)) this.state.since = null;
        }
        inputs = [];
      }
      if (this.status === 'interval') {
        this.engine.settle();
        if (!this.loop) { this.restartAt = null; this.status = 'done'; return; }
        if (this.restartAt === this.now) {
          until -= this.now;
          this.rewind(true);
        }
      } else {
        while (!this.frozen && this.current && this.rows.length === this.cursor && this.ready(this.current)) {
          if (this.state.pending.length) this.observe(true);
          if (this.frozen) break;
          if (this.rows.length >= limit) return;
          this.execute(this.current, this.current.command);
        }
        this.engine.settle();
        this.observe();
        if (this.status !== 'running') return;
        // Conditional closes may themselves satisfy a wait at its deadline.
        const next = this.current;
        if (next && this.rows.length === this.cursor && !this.ready(next)) this.timedOut();
        // Earlier rounds must not end this tick. Stop only at a new final
        // observation or an actual pause in the current round.
        if (this.complete() || this.frozen) return;
      }
    } while (this.now < until || this.next === this.now);
  }

  pause() { if (this.status === 'running' || this.status === 'interval') this.status = 'paused'; }
  resume() { if (this.status === 'paused') this.status = this.restartAt === null ? 'running' : 'interval'; }
  takeOver() {
    this.generation++;
    this.status = 'free';
    this.loop = false;
    this.restartAt = null;
    this.state.pending = [];
  }
  skip() {
    if (this.status !== 'timeout') return;
    this.recordMiss('timeout');
    this.status = 'running';
    this.complete();
  }
  waitAgain() {
    if (this.status !== 'timeout') return;
    this.state.base = this.now;
    this.beginWait();
    this.status = 'running';
  }
  continueAfterDifference() {
    if (this.status !== 'difference') return;
    // A delayed mismatch and the current operation can fail together.
    // Retry uses the earliest checkpoint. Keeping accepts all visible
    // differences and must not require an already executed command again.
    if (this.mode === 'guided' && this.rows[this.cursor]?.result === 'difference') this.moveCursor();
    this.failure = null;
    this.status = 'running';
    if (this.mode === 'guided') this.observe();
    this.complete();
  }
  retry() {
    if (this.status !== 'difference' || this.failure === null) return;
    this.restoreBefore(this.failure);
  }
  restoreBefore(index: number) {
    if (this.mode !== 'auto' && this.mode !== 'guided') throw new Error('No step checkpoint');
    const checkpoint = this.saved.get(index);
    if (!checkpoint) throw new Error('No step checkpoint');
    this.history.push({ attempt: this.engine.attempt, trace: this.engine.trace(), state: copyState(this.state) });
    this.engine.restore(checkpoint.simulation);
    this.state = copyState(checkpoint.state);
    for (const key of this.saved.keys()) if (key >= index) this.saved.delete(key);
    this.failure = this.restartAt = null;
    this.generation++;
    this.status = 'running';
  }
  restart() { this.rewind(false); }
  private rewind(looping: boolean) {
    this.engine = new Simulation(this.engine.order, this.flow?.initial, this.flow?.id);
    this.generation++;
    this.round = looping ? this.round + 1 : 1;
    if (!looping) this.completed = 0;
    this.history.length = 0;
    this.state = initial();
    this.beginWait();
    this.failure = this.restartAt = null;
    this.saved.clear();
    this.status = this.flow ? 'running' : 'free';
  }
}
