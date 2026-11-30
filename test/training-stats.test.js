import test from 'node:test';
import assert from 'node:assert/strict';
import { epley, trainingStats } from '../src/training-stats.js';
const row = {date:'2026-01-01', exerciseId:'bench-press', weightLb:165, reps:[10,10]};
test('score uses best estimated lift, actual set volume and distinct training dates', () => {
  assert.equal(epley(150,10),200);
  const stats = trainingStats([row],row.date);
  assert.ok(Math.abs(stats.strength - (25 + 25 * (220 - 199) / (254 - 199))) < 1e-9);
  assert.ok(Math.abs(stats.size - 100*(3300/180000*.7 + 1/16*.3)) < 1e-9);
  assert.equal(trainingStats([],row.date),null);
  assert.equal(trainingStats([{},null],row.date),null);
});

test('165 × 8 bench at 210 lb scores about 30 and age 26 leaves it unchanged', () => {
  const bench = {...row, reps:[8]};
  const stats = config => trainingStats([bench], bench.date, {config});
  assert.equal(Math.round(stats({bodyweightLb:210}).strength), 30);
  assert.deepEqual(stats({age:26}), stats({age:39}));
  assert.ok(stats({bodyweightLb:190}).strength > stats({bodyweightLb:210}).strength);
});

test('current Log best sets at 210 lb score about 29 and exclude the 28-day boundary', () => {
  const history = [
    ['2026-11-23', 'bench-press', 165, 8],
    ['2026-11-09', 'barbell-incline-bench', 135, 10],
    ['2026-11-24', 'deadlift', 235, 8],
    ['2026-11-12', 'seated-barbell-shoulder-press', 115, 8],
    ['2026-10-27', 'lat-pull-down', 130, 10],
  ].map(([date, exerciseId, weightLb, reps]) => ({date, exerciseId, weightLb, reps:[reps]}));
  const score = (rows, config = {}) =>
    trainingStats(rows, '2026-11-29', {config:{bodyweightLb:210, ...config}});
  assert.equal(Math.round(score(history).strength), 29);
  assert.deepEqual(score(history), score(history.slice(0, -1)));
  assert.notEqual(score(history, {windowDays:29}).strength, score(history).strength);
});

test('machine squat-pattern lifts and unilateral rows without their own tiers are omitted from Strength', () => {
  const extra = ['hack-squat', 'leg-press', 'belt-squat', 'single-arm-hammer-strength-row']
    .map(exerciseId => ({...row, exerciseId, weightLb:240}));
  extra.at(-1).weightLb = 55;
  extra.at(-1).reps = {left:[10], right:[10]};
  const stats = trainingStats([row, ...extra], row.date);
  assert.equal(stats.strength, trainingStats([row], row.date).strength);
  assert.ok(stats.size > trainingStats([row], row.date).size);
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

test('Config can override each grace period and daily loss', () => {
  const config = {strengthGraceDays:3, strengthDailyLoss:0.05, sizeGraceDays:5, sizeDailyLoss:0.1};
  const base = trainingStats([row], row.date, {config});
  const idle = trainingStats([row], '2026-01-07', {config});
  assert.equal(idle.strength, base.strength * 0.95 ** 3);
  assert.equal(idle.size, base.size * 0.9);
});

test('weighted standards use per-side e1RM and omit lifts without valid sets', () => {
  const tiers = [50, 100, 150, 200, 250];
  const standards = [
    {exerciseId:'bench-press', tiers, weight:1},
    {exerciseId:'single-arm-hammer-strength-row', tiers, weight:0.5},
    {exerciseId:'deadlift', tiers, weight:1},
  ];
  const history = [
    {...row, weightLb:300},
    {...row, exerciseId:'single-arm-hammer-strength-row', weightLb:75, reps:{left:[10], right:[8]}},
    {...row, exerciseId:'deadlift', weightLb:null},
  ];
  assert.equal(trainingStats(history, row.date, {standards}).strength, (100 + 0.5 * 25) / 1.5);
});
