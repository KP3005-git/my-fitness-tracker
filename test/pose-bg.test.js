import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { localDayIndex, poseIndex } from '../src/pose-bg.js';

test('times on the same local calendar day select the same pose', () => {
  const morning = new Date(2026, 10, 30, 0, 1);
  const evening = new Date(2026, 10, 30, 23, 59);

  assert.equal(localDayIndex(morning), localDayIndex(evening));
  assert.equal(poseIndex(morning), 3);
  assert.equal(poseIndex(evening), 3);
});

test('the head script matches the six-day pose cycle across the epoch', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const head = html.slice(0, html.indexOf('<link rel="stylesheet"'));
  const [, bootScript] = head.match(/<script>([\s\S]*?)<\/script>/);

  for (const [offset, expected] of [5, 0, 1, 2, 3, 4, 5, 0].entries()) {
    const date = new Date(1970, 0, offset, 23, 59);
    const dataset = {};
    class FixedDate extends Date {
      constructor() {
        super(date.getTime());
      }
    }
    runInNewContext(bootScript, { Date: FixedDate, document: { documentElement: { dataset } } });
    assert.equal(poseIndex(date), expected);
    assert.equal(dataset.pose, expected);
  }
});
