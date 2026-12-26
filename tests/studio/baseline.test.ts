import { expect, test } from 'vitest';
import { milliseconds } from '@cv/core';
import { compareDelay } from '@cv/scenario';

test('timing runs without a browser and keeps the expected delay independent', () => {
  expect(typeof window).toBe('undefined');
  expect(compareDelay(milliseconds(3), milliseconds(5))).toEqual({
    expectedMs: 5000, actualMs: 3000, match: false,
  });
  expect(compareDelay(5000, 5000).match).toBe(true);
});

test.each([-1, NaN, Infinity, 0.0001])('rejects invalid second value %s', seconds => {
  expect(() => milliseconds(seconds)).toThrow();
});
