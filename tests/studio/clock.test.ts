import { expect, test } from 'vitest';
import { Clock } from '@cv/core';

function clock() {
  const c = new Clock<string>();
  c.schedule(120, 2, 'timeout');
  c.schedule(120, 1, 'first');
  c.schedule(120, 0, 'physical');
  c.schedule(120, 1, 'second');
  c.cancel(c.schedule(100, 1, 'stale'));
  c.schedule(160, 0, 'end');
  return c;
}

test('real time, accelerated frames, single boundaries and fast forward agree including ties', () => {
  for (const frames of [[16, 43, 119, 120, 135, 160], [64, 128, 160], [120, 160], [160]]) {
    const c = clock();
    const events: string[] = [];
    for (const end of frames) c.advance(end, task => events.push(c.now + ' ' + task.data));
    expect(events).toEqual(['120 physical', '120 first', '120 second', '120 timeout', '160 end']);
    expect(c.next).toBeUndefined();
  }
});

test('a checkpoint preserves order, removes cancelled tasks and excludes abandoned work', () => {
  const c = clock();
  c.advance(119, () => { throw Error('early'); });
  const checkpoint = c.snapshot();
  c.schedule(120, 0, 'old branch');
  c.advance(160, () => {});
  c.restore(checkpoint);
  const values: string[] = [];
  expect(c.now).toBe(119);
  while (c.next !== undefined) c.advance(c.next, task => values.push(task.data));
  expect(values).toEqual(['physical', 'first', 'second', 'timeout', 'end']);
  expect(() => c.advance(1, () => {})).toThrow();
  expect(() => c.schedule(Infinity, 0, 'future')).toThrow();
});

test('same-instant event loops are bounded', () => {
  const c = new Clock<number>();
  c.schedule(0, 1, 1);
  expect(() => c.advance(0, item => c.schedule(0, 1, item.data + 1))).toThrow(/budget/);
});
