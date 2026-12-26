import type { Fact, FactKind } from '@cv/core';

export type Check = { durationMs: number } & (
  | { kind: 'delay'; subject: string; expected: number }
  | { kind: 'count'; event: FactKind; expected: number }
  | { kind: 'quiet' }
  | { kind: 'forbid'; event: FactKind }
);
export type Result = {
  command: string; result: 'pass' | 'difference' | 'timeout'; expected: number;
  actual: number | null; at: number; evidence: number[];
};

const responses = new Set<FactKind>(['ring', 'accepted', 'retime', 'stopOn', 'bellOn', 'timer', 'opening', 'closing']);

export function observe(events: readonly Fact[], input: Fact, check: Check, now: number): Result | undefined {
  const end = input.at + check.durationMs;
  const expected = 'expected' in check ? check.expected : 0;
  const relevant = events.filter(e => e.id > input.id && e.at <= Math.min(now, end) &&
    (check.kind === 'forbid' || e.command === input.command));
  const report = (at: number, actual: number | null, facts: Fact[]): Result => ({
    command: input.command, result: actual === null ? 'timeout' : actual === expected ? 'pass' : 'difference',
    expected, actual, at, evidence: facts.map(e => e.id),
  });
  if (check.kind === 'delay') {
    const start = relevant.find(e => e.kind === 'opened' && e.subject === check.subject);
    const close = start && relevant.find(e => e.kind === 'closing' && e.subject === check.subject && e.id > start.id);
    if (start && close) return report(close.at, close.at - start.at, [start, close]);
    if (now >= end) return report(end, null, start ? [start] : []);
    return;
  }
  if (now < end) return;
  const matches = relevant.filter(e => check.kind === 'quiet' ? responses.has(e.kind) : e.kind === check.event);
  return report(end, matches.length, matches);
}
