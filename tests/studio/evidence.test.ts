import { expect, test } from 'vitest';
import { diagnostic, summarize, sample, type Sample } from '../../tools/measurement';
import { replay, verifyReplay } from '../../tools/replay';
import { profiles, workload, exercise, bytesFor } from '../../tools/scale';

const observations = Array.from({ length: 20 }, (_, i) => ({ ms: 20 - i, ok: true } as const));

test('median, nearest-rank P95, cold maximum, missing data and failures stay distinct', async () => {
  expect(summarize(observations)).toMatchObject({ state: 'measured', median: 10.5, p95: 19, max: 20 });
  expect(summarize(observations.slice(0, 19))).toEqual({ state: 'incomplete', count: 19 });
  expect(summarize(observations.slice(15), 'cold')).toEqual({ state: 'measured', count: 5, max: 5 });
  expect(summarize([{ ok: true, ms: Number.NaN }, ...observations.slice(1)])).toMatchObject({ state: 'failed' });
  const failed: Sample = await sample(() => { throw Error('confidential /tmp/mock'); });
  expect(failed.ok).toBe(false);
  expect(JSON.stringify(failed)).not.toMatch(/confidential|tmp/);
  expect(summarize([failed, ...observations.slice(1)])).toMatchObject({ state: 'failed', failures: 1 });
  expect((await sample(() => undefined, 0)).ok).toBe(false);
});

test('a stalled operation times out independently, cancels work and preserves its failure', async () => {
  let cancelled = false;
  const result = await sample(signal => new Promise<never>(() => {
    signal?.addEventListener('abort', () => { cancelled = true; }, { once: true });
  }), 20);
  expect(cancelled).toBe(true);
  expect(result).toMatchObject({ ok: false, code: 'timeout' });
  expect(result.ms).toBeGreaterThan(0);
  expect(summarize([result])).toMatchObject({ state: 'failed', failures: 1 });
  const next = await sample(async () => 1, 300);
  expect(next.ok).toBe(true);
}, 1200);

test('diagnostics use a fixed vocabulary and discard paths, text, IDs and nested error content', () => {
  const privateNote = 'SYNTHETIC-NOTE-IGNORE-ME';
  const data = diagnostic({ phase: 'preview', stage: privateNote, sequence: 7, code: 'timeout',
    path: 'C:\\' + privateNote, nested: { message: privateNote } });
  expect(data).toEqual({ phase: 'preview', sequence: 7, code: 'timeout' });
  expect(diagnostic({ phase: privateNote, sequence: privateNote, code: privateNote }))
    .toEqual({ phase: 'unknown', sequence: null, code: 'unknown' });
});

test('replay has stable inputs, independent expectations, events and original/retry branches', () => {
  const records = replay();
  expect(records.map(c => c.name)).toEqual(['R1', 'R2', 'R3', 'R3-retime']);
  expect(records[1]!.attempts.map(a => a.results[0]!.actual)).toEqual([3000, 3000]);
  expect(records[2]!.attempts[0]!.results.at(-1)).toMatchObject({ actual: 0, at: 6800, result: 'pass' });
  expect(records[3]!.attempts[0]!.results.at(-1)).toMatchObject({ result: 'difference' });
  expect(verifyReplay(JSON.parse(JSON.stringify(records)))).toBe(true);
  records[0]!.attempts[0]!.results[0]!.expected = 1;
  expect(verifyReplay(records)).toBe(false);
  expect(verifyReplay({ input: 'anything' })).toBe(false);
});

test('scales grow one axis at a time and together, with stable identities and fixed binary volumes', () => {
  expect(profiles).toHaveLength(13);
  const [small, medium, large] = profiles.filter(p => p.axis === 'all');
  expect([small, medium, large].map(p => {
    const model = workload(p!);
    return [model.devices.length, model.rules.length, model.flows.length, model.flows[0]!.length, model.bytes];
  })).toEqual([[30, 50, 10, 10, 2e6], [100, 300, 50, 50, 1e7], [500, 2000, 200, 200, 5e7]]);
  const model = workload(small!);
  expect(workload(small!)).toEqual(model);
  expect(exercise(model)).toMatchObject({ decisions: 100, differences: 0 });
  model.flows[0]![0]!.expectedMs = 10;
  expect(exercise(model).differences).toBe(1);
  expect(bytesFor(small!).length).toBe(2000000);
  expect(bytesFor(small!).equals(bytesFor(small!))).toBe(true);
});
