import assert from 'node:assert/strict';
import test from 'node:test';
import { gymAttendance, monthWeeks, shiftMonth } from '../src/gym-attendance.js';
import { mergeHistory, today, toLocalRow } from '../src/model.js';

const logged = (...dates) => dates.map(date => ({ date, reps: [8] }));
const streaks = ({ current, best, missed }) => [current, best, missed];

test('deduplicates days from accepted TITAN entries and saved device sets', () => {
  const accepted = { date: '2026-11-23', exerciseId: 'press', reps: [8] };
  const lift = { meta: { key: 'row', exerciseId: 'row' }, slots: { 0: { reps: '10' } } };
  const local = date => toLocalRow(date, 'Back', lift);
  const history = mergeHistory([accepted], [local('2026-11-23'), local('2026-11-24')]);
  const result = gymAttendance(history, '2026-11-24');
  assert.equal(result.status('2026-11-23'), 'gym');
  assert.equal(result.status('2026-11-24'), 'gym');
  assert.deepEqual(streaks(result), [2, 2, 0]);
});

test('skips optional days and credits a workout logged on one', () => {
  const result = gymAttendance(logged('2026-11-27', '2026-11-28', '2026-11-30'), '2026-11-30');
  assert.equal(result.status('2026-11-28'), 'gym');
  assert.equal(result.status('2026-11-29'), 'rest');
  assert.deepEqual(streaks(result), [3, 3, 0]);
});

test('missed planned days break the streak and accumulate across optional days', () => {
  const history = logged('2026-11-26');
  const result = gymAttendance(history, '2026-12-01');
  assert.equal(result.status('2026-11-27'), 'missed');
  assert.equal(result.status('2026-11-30'), 'missed');
  assert.equal(result.status('2026-12-01'), 'planned');
  assert.deepEqual(streaks(result), [0, 1, 2]);
  assert.deepEqual(streaks(gymAttendance([...history, ...logged('2026-12-01')], '2026-12-01')), [1, 1, 0]);
});

test('tracks current and best across weeks and Indianapolis midnight', () => {
  const history = logged('2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26',
    '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-03', '2026-12-04');
  assert.deepEqual(streaks(gymAttendance(history, '2026-12-07')), [2, 7, 0]);
  assert.deepEqual(streaks(gymAttendance(history, today(new Date('2026-12-08T04:59:00Z')))), [2, 7, 0]);
  assert.deepEqual(streaks(gymAttendance(history, today(new Date('2026-12-08T05:00:00Z')))), [0, 7, 1]);
});

test('empty history, unlogged entries, and future rows start no streaks', () => {
  const result = gymAttendance([{ date: '2026-11-23', reps: [] }, ...logged('2026-12-03')], '2026-12-02');
  assert.deepEqual(streaks(result), [0, 0, 0]);
  assert.deepEqual(streaks(gymAttendance([], '2026-12-02')), [0, 0, 0]);
  assert.equal(result.status('2026-12-01'), 'untracked');
  assert.equal(result.status('2026-12-03'), 'upcoming');
});

test('calendar aligns weeks to Monday and shifts across year boundaries', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2025-12', 1), '2026-01');
  const weeks = monthWeeks('2024-02');
  assert.equal(weeks[0][3], '2024-02-01');
  assert.equal(weeks.at(-1)[3], '2024-02-29');
  assert.ok(weeks.every(week => week.length === 7));
});
