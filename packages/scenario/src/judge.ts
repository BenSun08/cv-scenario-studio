import type { DemoStep, EventMatch, Simulation, VehicleEvent } from '@cv/core';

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

// Evaluate at logical boundaries after same-time inputs and protective actions.
// Counts and silence remain open through their inclusive deadlines.
export function inspect(engine: Simulation, row: Outcome, step: DemoStep, point: ObservationPoint): Verdict | null {
  const { id, expect: check } = step.checks[point.check]!;
  const due = engine.now >= point.end;
  const report = (reason: Verdict['reason'], actual: number | null, found: VehicleEvent[] = []): Verdict =>
    ({ id, at: engine.now, reason, actual, evidence: found.map(e => e.id) });
  if (check.kind === 'state') {
    if (engine.test(check.test)) return report('matched', 1);
    return due ? report('timeout', 0) : null;
  }
  if (!due && check.kind !== 'duration') return null;
  const span = engine.events.slice(row.start).filter(e => e.at <= point.end);
  const relevant = check.scope === 'all' ? span : causal(span, row.command);
  if (check.kind === 'duration') {
    const start = check.fromStep
      ? engine.events.find(e => e.step === check.fromStep && matches(e, check.start))
      : relevant.find(e => matches(e, check.start));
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
