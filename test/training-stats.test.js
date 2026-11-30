import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyScore, epley, trainingStats } from '../src/training-stats.js';
const row = {date:'2026-01-01', exerciseId:'bench-press', weightLb:165, reps:[10,10]};
test('Strength uses the best estimated lift and is zero without usable sets', () => {
  assert.equal(epley(150,10),200);
  const stats = trainingStats([row],row.date);
  assert.ok(Math.abs(stats.strength - (25 + 25 * (220 - 199) / (254 - 199))) < 1e-9);
  assert.equal(trainingStats([],row.date).strength,0);
  assert.equal(trainingStats([{},null],row.date).strength,0);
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
  assert.equal(stats.body, trainingStats([row], row.date).body);
});
test('Strength holds then decays and recovers on return while Body stays constant', () => {
  const score = date => trainingStats([row],date);
  const baseline = score(row.date), week = score('2026-01-08'), four = score('2026-01-29'), ten = score('2026-03-12');
  assert.deepEqual(week,baseline);
  assert.ok(four.strength < baseline.strength && four.strength > baseline.strength*.95);
  assert.equal(four.body,baseline.body);
  assert.ok(ten.strength < four.strength);
  assert.equal(ten.body,baseline.body);
  assert.deepEqual(trainingStats([row,{...row,date:'2026-03-12'}],'2026-03-12'),baseline);
});

test('Config can override the Strength grace period and daily loss', () => {
  const config = {strengthGraceDays:3, strengthDailyLoss:0.05, sizeGraceDays:5, sizeDailyLoss:0.1};
  const base = trainingStats([row], row.date, {config});
  const idle = trainingStats([row], '2026-01-07', {config});
  assert.equal(idle.strength, base.strength * 0.95 ** 3);
  assert.equal(idle.body, base.body);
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

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);
test('waist-to-height scoring uses the default height, tapers between cutoffs and clamps', () => {
  for (const [ratio, score] of [[0.35, 100], [0.45, 100], [0.525, 50], [0.60, 0], [0.72, 0]]) {
    near(bodyScore({heightIn: 100, waistIn: ratio * 100, bodyweightLb: 350}), score);
  }
  near(bodyScore({waistIn: 36, bodyweightLb: 208}), 75.67567567567568);
});

test('missing and blank waist use BMI with plateau, tapers and clamps', () => {
  const bodyweight = bmi => bmi * 74 ** 2 / 703;
  for (const [bmi, score] of [[14, 0], [18, 0], [20, 50], [22, 100], [25, 100],
    [27, 100], [31, 50], [35, 0], [40, 0]]) {
    near(bodyScore({heightIn: 74, bodyweightLb: bodyweight(bmi)}), score);
    near(bodyScore({heightIn: 74, waistIn: '', bodyweightLb: bodyweight(bmi)}), score);
  }
  assert.equal(trainingStats([], row.date, {config:{waistIn:''}}).needsWaist, true);
  assert.equal(trainingStats([], row.date, {config:{waistIn:36}}).needsWaist, false);
});

test('Strength is capped at 100 for lifts beyond the elite range', () => {
  assert.equal(trainingStats([{...row, weightLb:1000}], row.date).strength, 100);
});

test('Abs finishers do not contribute to Strength or reset its inactivity clock', () => {
  const asOf = '2026-01-26';
  const plank = {date:asOf, exerciseId:'plank', key:'abs:plank', weightLb:25, reps:[40]};
  const standards = [
    {exerciseId:'bench-press', tiers:[153, 199, 254, 315, 380], weight:1},
    {exerciseId:'plank', tiers:[20, 40, 60, 80, 100], weight:1},
  ];
  const opts = {standards};
  assert.equal(trainingStats([plank], asOf, opts).strength, 0);
  assert.equal(trainingStats([row, plank], asOf, opts).strength, trainingStats([row], asOf, opts).strength);
});
