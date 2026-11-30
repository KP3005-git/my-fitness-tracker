import test from 'node:test';
import assert from 'node:assert/strict';
import { XP_START_DATE, xpForLevel } from '../src/avatar-xp.js';
import { trainingStats } from '../src/training-stats.js';

const lift = (date, exerciseId = 'bench-press', weightLb = 100, reps = [8]) =>
  ({date, exerciseId, weightLb, reps});
const stats = (history, date, options) => {
  const {level, xp, nextLevelXP, streak} = trainingStats(history, date, options);
  return {level, xp, nextLevelXP, streak};
};
const earned = ({level, xp}) => {
  for (let n = 1; n < level; n++) xp += xpForLevel(n);
  return xp;
};

test('the Level curve starts at 500, 550 and 605 and carries XP into the next level', () => {
  assert.deepEqual([1, 2, 3].map(xpForLevel), [500, 550, 605]);
  const history = [1, 2, 3, 4, 5, 6].map(day => lift('2026-12-0' + day));
  assert.deepEqual(stats(history, '2026-11-30'), {level:1, xp:0, nextLevelXP:500, streak:1});
  assert.deepEqual(stats(history, '2026-12-04'), {level:1, xp:400, nextLevelXP:500, streak:1});
  assert.deepEqual(stats(history, '2026-12-05'), {level:2, xp:0, nextLevelXP:550, streak:1});
  assert.deepEqual(stats(history, '2027-01-01'), {level:2, xp:100, nextLevelXP:550, streak:1});
});

test('one session per date, full-session bonus requires every planned exercise including abs', () => {
  const date = XP_START_DATE;
  const history = [lift(date), lift(date, 'curl'), lift(date, 'curl'), lift(date, 'plank', null, [30])];
  const options = {plannedExercises:{[date]:['bench-press', 'curl', 'plank']}};
  assert.equal(stats(history, date).xp, 100);
  assert.equal(stats(history, date, {plannedExercises:{[date]:[]}}).xp, 100);
  assert.equal(stats(history, date, options).xp, 125);
  assert.equal(stats(history.slice(0, -1), date, options).xp, 100);
  assert.equal(stats(history, date, {...options, xpHistory:[]}).xp, 0);
  assert.equal(stats([{...lift(date), reps:[]}], date).xp, 0);
  assert.equal(stats([{...lift(date), weightLb:null, reps:[], sets:1}], date).xp, 100);
});

test('PRs compare historical session top weights and summed reps at that top weight', () => {
  const history = [
    lift('2026-11-27', 'bench-press', 100, [4]),
    lift('2026-11-28', 'bench-press', 110, [7]),
    lift('2026-11-29', 'bench-press', 105, [30]),
    lift('2026-12-01', 'bench-press', 110, [4]),
    lift('2026-12-01', 'bench-press', 110, [3]),
    lift('2026-12-02', 'bench-press', 110, [4]),
    lift('2026-12-02', 'bench-press', 110, [4]),
    lift('2026-12-03', 'bench-press', 115, [2]),
    lift('2026-12-03', 'bench-press', 120, [1]),
    lift('2026-12-04', 'bench-press', 115, [30]),
    lift('2026-12-05', 'bench-press', 120, [1]),
    lift('2026-12-05', 'bench-press', 90, [30]),
  ].reverse();
  assert.equal(stats(history, '2026-12-01').xp, 100);
  assert.equal(stats(history, '2026-12-02').xp, 250);
  assert.equal(stats(history, '2026-12-03').xp, 400);
  assert.equal(earned(stats(history, '2026-12-05')), 600);
});

const week = (monday, weekdays = 5, weekend = 0) => {
  const day = offset => new Date(Date.parse(monday) + offset * 86400000).toISOString().slice(0, 10);
  return [
    ...Array.from({length: weekdays}, (_, offset) => lift(day(offset))),
    ...Array.from({length: weekend}, (_, offset) => lift(day(5 + offset))),
  ];
};
test('two completed full weeks raise the streak for later sessions, including full-session bonuses', () => {
  const history = [...week('2026-12-07'), ...week('2026-12-14', 5, 2), lift('2026-12-21', 'bench-press', 110)];
  assert.equal(stats(history, '2026-12-20').streak, 1);
  const monday = stats(history, '2026-12-21', {plannedExercises:{'2026-12-21':['bench-press']}});
  assert.equal(monday.streak, 1.1);
  assert.equal(earned(monday), 1200 + 125 * 1.1 + 50);
});

test('four weekdays preserve the multiplier and three reset it after the week ends', () => {
  const history = [
    ...week('2026-12-07'), ...week('2026-12-14'), ...week('2026-12-21', 4),
    ...week('2026-12-28'), ...week('2027-01-04'), ...week('2027-01-11', 3, 2),
  ];
  assert.equal(stats(history, '2026-12-28').streak, 1.1);
  assert.equal(stats(history, '2027-01-04').streak, 1.1);
  assert.equal(stats(history, '2027-01-11').streak, 1.2);
  assert.equal(stats(history, '2027-01-17').streak, 1.2);
  assert.equal(stats(history, '2027-01-18').streak, 1);
});

test('full weeks keep increasing the streak until 1.5x and an empty week resets it', () => {
  const history = ['12-07', '12-14', '12-21', '12-28'].flatMap(date => week('2026-' + date))
    .concat(['01-04', '01-11', '01-18'].flatMap(date => week('2027-' + date)));
  for (const [date, streak] of [['2027-01-04', 1.3], ['2027-01-11', 1.4], ['2027-01-18', 1.5],
    ['2027-01-25', 1.5], ['2027-02-01', 1]]) {
    assert.equal(stats(history, date).streak, streak);
  }
});

test('a planned exercise counts when the log matches either its sheet Exercise ID or its name match', () => {
  const date = XP_START_DATE;
  const history = [lift(date, 'barbell-incline-bench'), lift(date, 'incline-dumbbell-press')];
  const planned = ids => ({plannedExercises:{[date]:ids}});
  assert.equal(stats(history, date, planned(['barbell-incline-bench', ['hammer-strength-incline-press', 'incline-dumbbell-press']])).xp, 125);
  assert.equal(stats(history, date, planned(['barbell-incline-bench', ['hammer-strength-incline-press']])).xp, 100);
});
