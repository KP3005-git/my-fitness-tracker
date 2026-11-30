import test from 'node:test';
import assert from 'node:assert/strict';
import { epley, trainingStats } from '../src/training-stats.js';
const row = {date:'2026-01-01', exerciseId:'bench-press', weightLb:165, reps:[10,10]};
test('score uses best estimated lift, actual set volume and distinct training dates', () => {
  assert.equal(epley(150,10),200);
  const stats = trainingStats([row],row.date);
  assert.equal(stats.strength,80);
  assert.ok(Math.abs(stats.size - 100*(3300/180000*.7 + 1/16*.3)) < 1e-9);
  assert.equal(trainingStats([],row.date),null);
  assert.equal(trainingStats([{},null],row.date),null);
});
test('strength and size hold, then decay independently and recover on return', () => {
  const score = date => trainingStats([row],date);
  const baseline = score(row.date), week = score('2026-01-08'), four = score('2026-01-29'), ten = score('2026-03-12');
  assert.deepEqual(week,baseline);
  assert.ok(four.strength < baseline.strength && four.strength > baseline.strength*.95);
  assert.equal(four.size,baseline.size);
  assert.ok(ten.strength < four.strength && ten.size < four.size);
  assert.deepEqual(trainingStats([row,{...row,date:'2026-03-12'}],'2026-03-12'),baseline);
});
