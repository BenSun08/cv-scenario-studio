import type { DemoStep, EventMatch, Observation, Simulation, VehicleEvent } from '@cv/core';

export type Verdict = {
  id: string; at: number; reason: 'matched' | 'early' | 'late' | 'missing' | 'extra' | 'order' | 'timeout';
  actual: number | null; evidence: number[];
};
export type Outcome = {
  step: string; at: number; start: number; command: string | null;
  result: 'pending' | 'pass' | 'difference' | 'timeout' | 'uncovered';
  checks: Verdict[];
};
export type ObservationPoint = { row: number; check: number; end: number };

const responses = new Set<VehicleEvent['kind']>(['accepted', 'pending', 'ring', 'queued', 'retime', 'refresh',
  'on', 'opening', 'closing', 'timer', 'takeover', 'demand']);

const matches = (e: VehicleEvent, test: EventMatch) =>
  e.kind === test.event && e.subject === test.id && (test.value === undefined || test.value === e.value);

function causal(events: readonly VehicleEvent[], command: string | null) {
  const related = new Set<number>();
  for (const e of events) {
    if (e.command === command || e.parents.some(p => related.has(p))) related.add(e.id);
  }
  return events.filter(e => related.has(e.id));
}

type Duration = Extract<Observation, { kind: 'duration' }>;
export function durationStart(engine: Simulation, row: Outcome, check: Duration, until: number) {
  if (check.fromStep) return engine.events.find(e =>
    e.step === check.fromStep && e.at <= until && matches(e, check.start));
  const span = engine.events.slice(row.start).filter(e => e.at <= until);
  const events = check.scope === 'all' ? span : causal(span, row.command);
  return events.find(e => matches(e, check.start));
}

// Evaluate at logical boundaries after same-time inputs and protective actions.
// Counts and silence remain open through their inclusive deadlines.
export function inspect(engine: Simulation, row: Outcome, step: DemoStep, point: ObservationPoint): Verdict | null {
  const { id, expect: check } = step.checks[point.check]!;
  const due = engine.now >= point.end;
  const report = (reason: Verdict['reason'], actual: number | null, found: VehicleEvent[] = []): Verdict =>
    ({ id, at: engine.now, reason, actual, evidence: found.map(e => e.id) });
  // A state that was true before the step (or silence after a missing
  // command) is not evidence that the requested action took place.
  const action = step.command;
  if (action) {
    const e = engine.events[row.start];
    const kind = { press:'pressed', switch:'switched', sensor:'sensor', power:'power', door:'manual', clear:'cleared' }[action.kind];
    if (!e || !row.command || e.command !== row.command || e.step !== step.id || e.at !== row.at ||
        e.kind !== kind || e.subject !== ('id' in action ? action.id : 'vehicle') ||
        ('on' in action && e.value !== action.on) || ('open' in action && e.value !== action.open))
      return report('missing', null);
  }
  if (check.kind === 'state') {
    if (engine.test(check.test)) return report('matched', 1);
    return due ? report('timeout', 0) : null;
  }
  if (!due && check.kind !== 'duration') return null;
  if (check.kind === 'duration') {
    const start = durationStart(engine, row, check, point.end);
    if (!start) return due ? report('missing', null) : null;
    // Once a demand or channel is observed, any interruption of that exact
    // interval matters, even when a later command caused its termination.
    const sameInstance = check.start.id === check.end.id && start.instance !== null;
    const end = engine.events.find(e => e.id > start.id && e.at <= point.end && matches(e, check.end) && (!sameInstance || e.instance === start.instance));
    if (!end) return due ? report('timeout', null, [start]) : null;
    const actual = end.at - start.at;
    const reason = Math.abs(actual - check.ms) <= check.tolerance ? 'matched' : actual < check.ms ? 'early' : 'late';
    return report(reason, actual, [start, end]);
  }
  const span = engine.events.slice(row.start).filter(e => e.at <= point.end);
  const relevant = check.scope === 'all' ? span : causal(span, row.command);
  if (check.kind === 'sequence') {
    const hits = relevant.filter(e => check.targets.some(t => matches(e, t)));
    const reason = hits.length < check.targets.length ? 'missing' : hits.length > check.targets.length ? 'extra' :
      hits.every((e, i) => matches(e, check.targets[i]!)) ? 'matched' : 'order';
    return report(reason, hits.length, hits);
  }
  const hits = check.kind === 'silent' ? relevant.filter(e => responses.has(e.kind)) :
    relevant.filter(e => matches(e, check.target));
  const expected = check.kind === 'silent' ? 0 : check.count;
  return report(hits.length === expected ? 'matched' : hits.length < expected ? 'missing' : 'extra', hits.length, hits);
}
