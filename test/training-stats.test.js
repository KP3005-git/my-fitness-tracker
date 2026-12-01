import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyScore, epley, nextTier, STRENGTH_TIERS, tierFor, trainingStats } from '../src/training-stats.js';
const row = {date:'2026-01-01', exerciseId:'bench-press', weightLb:165, reps:[10,10]};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test('Strength tiers have inclusive lower bounds, including the top tier through 100', () => {
  assert.equal(STRENGTH_TIERS.length, 8);
  for (const [index, tier] of STRENGTH_TIERS.entries()) {
    assert.equal(tierFor(tier.minimum), tier);
    assert.equal(nextTier(tier.minimum), STRENGTH_TIERS[index + 1]);
    if (index > 0) {
      assert.equal(tierFor(tier.minimum - 0.01), STRENGTH_TIERS[index - 1]);
      assert.equal(nextTier(tier.minimum - 0.01), tier);
    }
  }
  assert.equal(tierFor(100), STRENGTH_TIERS.at(-1));
  assert.equal(nextTier(100), undefined);
});

test('Strength uses the best estimated lift and is zero without usable sets', () => {
  assert.equal(epley(150,10),200);
  const stats = trainingStats([{...row, reps:[8,10]}],row.date);
  near(stats.strength, 50 + 25 * (220 - 210) / (315 - 210));
  assert.equal(trainingStats([],row.date).strength,0);
  assert.equal(trainingStats([{},null],row.date).strength,0);
});

test('165 × 8 bench at 210 lb scores about 49 and age 26 leaves it unchanged', () => {
  const bench = {...row, reps:[8]};
  const stats = config => trainingStats([bench], bench.date, {config});
  assert.equal(Math.round(stats({bodyweightLb:210}).strength), 49);
  assert.deepEqual(stats({age:26}), stats({age:39}));
  assert.ok(stats({bodyweightLb:190}).strength > stats({bodyweightLb:210}).strength);
});

test('Log best sets at 210 lb score about 36 and exclude the 28-day boundary', () => {
  const history = [
    ['2026-11-23', 'bench-press', 165, 8],
    ['2026-11-09', 'barbell-incline-bench', 135, 10],
    ['2026-11-24', 'deadlift', 235, 8],
    ['2026-11-12', 'seated-barbell-shoulder-press', 115, 8],
    ['2026-10-27', 'lat-pull-down', 130, 10],
  ].map(([date, exerciseId, weightLb, reps]) => ({date, exerciseId, weightLb, reps:[reps]}));
  const score = (rows, config = {}) =>
    trainingStats(rows, '2026-11-29', {config:{bodyweightLb:210, ...config}});
  assert.equal(Math.round(score(history).strength), 36);
  assert.deepEqual(score(history), score(history.slice(0, -1)));
  assert.notEqual(score(history, {windowDays:29}).strength, score(history).strength);
});

test('bench and deadlift hit bodyweight anchors with both sheet and seed standards', () => {
  const lifts = [
    {exerciseId:'bench-press', tiers:[153, 199, 254, 315, 380], weight:1},
    {exerciseId:'deadlift', tiers:[239, 312, 398, 494, 596], weight:1},
  ];
  const anchors = [[1, 1.5], [1.75, 2.5]];
  for (const bodyweightLb of [208, 180]) {
    for (const standards of [undefined, lifts]) {
      for (const [index, {exerciseId, tiers}] of lifts.entries()) {
        const [intermediate, advanced] = anchors[index].map(ratio => bodyweightLb * ratio);
        const loads = [intermediate * tiers[0] / tiers[2], intermediate * tiers[1] / tiers[2],
          intermediate, advanced, advanced * tiers[4] / tiers[3]];
        for (const [tier, points] of [10, 25, 50, 75, 90].entries()) {
          const history = [{...row, exerciseId, weightLb:loads[tier] * 0.75}];
          near(trainingStats(history, row.date, {config:{bodyweightLb}, standards}).strength, points);
        }
      }
    }
  }
});

test('a future barbell squat uses its ratios only when a standard is supplied', () => {
  const exerciseId = 'barbell-squat';
  const config = {bodyweightLb:208};
  const standards = [{exerciseId, tiers:[135, 185, 225, 315, 405], weight:1}];
  const score = (ratio, standards) => trainingStats(
    [{...row, exerciseId, weightLb:config.bodyweightLb * ratio * 0.75}], row.date, {config, standards},
  ).strength;
  assert.equal(score(1.5), 0);
  near(score(1.5, standards), 50);
  near(score(2, standards), 75);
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
    {...row, weightLb:350},
    {...row, exerciseId:'single-arm-hammer-strength-row', weightLb:75, reps:{left:[10], right:[8]}},
    {...row, exerciseId:'deadlift', weightLb:null},
  ];
  assert.equal(trainingStats(history, row.date, {standards}).strength, (100 + 0.5 * 25) / 1.5);
});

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
