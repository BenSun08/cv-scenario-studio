import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { example, withDelay } from '@cv/project';
import { Trial, type Step } from '@cv/scenario';

const checksum = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const press = (button: string) => ({ kind: 'press', button } as const);
const cases = ['R1', 'R2', 'R3', 'R3-retime'] as const;

// Inputs are always rebuilt from the public fixture. A replay file is
// evidence to compare, never a source of executable commands or paths.
function run(name: typeof cases[number]) {
  const order = (name === 'R2' ? withDelay(example(), 3000) : example()).order;
  if (name === 'R3-retime') order.requests[0]!.retime = true;
  const steps: Step[] = name === 'R1' ? [
    { id: 'silence', at: 2000, command: press('stop'),
      check: { kind: 'count', event: 'ring', durationMs: 0, expected: 0 } },
  ] : name === 'R2' ? [
    { id: 'flow-out', at: 7000, command: press('outside'),
      check: { kind: 'delay', subject: 'D2', expected: 5000, durationMs: 61400 } },
  ] : [
    { id: 'outside', at: 0, command: press('outside') },
    { id: 'first', at: 5000, command: press('stop'),
      check: { kind: 'count', event: 'ring', durationMs: 1300, expected: 1 } },
    { id: 'again', at: 5800, command: press('stop'), check: { kind: 'quiet', durationMs: 1000 } },
  ];
  const until = name === 'R1' ? 2000 : name === 'R2' ? 11400 : 6800;
  const retry = steps[steps.length - 1]!.id;
  const trial = new Trial(order, steps);
  const input = { format: 1, name, order, steps, until, retry, initial: trial.engine.snapshot() };
  const attempts = [1, 2].map(generation => {
    if (generation > 1) trial.retry(retry);
    trial.advance(until);
    assert.ok(trial.complete);
    const { results, engine: { events } } = trial;
    const last = results[results.length - 1]!;
    assert.equal(last.at, until);
    assert.equal(last.result, name === 'R3' ? 'pass' : 'difference');
    if (name === 'R1') assert.deepEqual([last.actual, last.expected], [1, 0]);
    else if (name === 'R2') {
      assert.deepEqual([last.actual, last.expected], [3000, 5000]);
      assert.deepEqual(events.filter(e => e.kind === 'opened' || e.kind === 'closing').map(e => e.at), [8400, 11400]);
    } else {
      assert.equal(results[0]?.result, 'pass');
      assert.equal(events.find(e => e.kind === 'closing' && e.command === 'outside')?.at, 6400);
      assert.equal(last.actual, name === 'R3' ? 0 : 2);
    }
    return structuredClone({ generation, events, results });
  });
  assert.deepEqual(attempts[0]!.events, attempts[1]!.events);
  assert.deepEqual(attempts[0]!.results, attempts[1]!.results);
  return { name, digest: checksum(input), input, attempts };
}

export function replay() {
  return cases.map(run);
}

export function verifyReplay(evidence: unknown) {
  return isDeepStrictEqual(evidence, replay());
}
