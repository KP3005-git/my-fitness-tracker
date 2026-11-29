import test from 'node:test';
import assert from 'node:assert/strict';
import { platePlan } from '../src/plates.js';

test('loads matched plates on each side and accounts for the bar', () => {
  assert.deepEqual(platePlan(230, 45), {
    plates: [{ size: 45, count: 2 }, { size: 2.5, count: 1 }], total: 230, next: null
  });
  assert.deepEqual(platePlan(35, 35), { plates: [], total: 35, next: null });
});

test('returns adjacent loadable weights for a fractional target', () => {
  assert.deepEqual(platePlan(42, 36.5), {
    plates: [{ size: 2.5, count: 1 }], total: 41.5, next: 46.5
  });
});

test('rejects missing weights, invalid bars and targets below the bar', () => {
  for (const args of [[NaN, 45], [135, 0], [35, 45]]) assert.ok(platePlan(...args).error);
});
