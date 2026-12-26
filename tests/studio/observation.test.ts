import { expect, test } from 'vitest';
import { observe } from '@cv/scenario';
import type { Fact } from '@cv/core';

const fact = (id: number, at: number, kind: Fact['kind'], command: string, parents: number[]): Fact =>
  ({ id, at, kind, command, parents, subject: 'D2', task: id, value: null });

test('an overlapping observation counts a causal descendant, not a nearby background action', () => {
  const trace = [
    fact(1, 100, 'opened', 'open', []),
    fact(2, 200, 'press', 'repeat', []),
    fact(3, 200, 'repeat', 'repeat', [2]),
    fact(4, 300, 'closing', 'open', [1]),
  ];
  const none = { kind: 'quiet', durationMs: 200 } as const;
  expect(observe(trace, trace[1]!, none, 399)).toBeUndefined();
  expect(observe(trace, trace[1]!, none, 400)).toMatchObject({ result: 'pass', evidence: [] });
  expect(observe(trace, trace[1]!, { ...none, kind: 'forbid', event: 'closing' }, 400))
    .toMatchObject({ result: 'difference', evidence: [4] });
  trace.push(fact(5, 400, 'retime', 'repeat', [3]));
  expect(observe(trace, trace[1]!, none, 400)).toMatchObject({ result: 'difference', evidence: [5] });
});

test('a delay without a matched pair times out, never reports zero or success', () => {
  const start = fact(1, 0, 'press', 'press', []);
  const check = { kind: 'delay', subject: 'D2', durationMs: 4000, expected: 3000 } as const;
  expect(observe([start], start, check, 3999)).toBeUndefined();
  expect(observe([start], start, check, 4000)).toMatchObject({ result: 'timeout', actual: null });
});
