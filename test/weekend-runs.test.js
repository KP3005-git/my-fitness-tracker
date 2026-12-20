import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { parseDistance, parseRunTime, runPace, validateRun, earnsRunStar, splitWeekendRuns, runPayload } from '../src/weekend-runs.js';
import { gymAttendance } from '../src/gym-attendance.js';
import { parseTab, sheetFeed } from '../src/sheet.js';
import { mergeHistory } from '../src/model.js';
import { trainingStats } from '../src/training-stats.js';
import { fieldKey, readSessions, readWeekendRuns, records, save } from '../src/storage.js';
import { configureSync, deletion, reconcileWeekendRuns, saveWeekendRun, syncNow } from '../src/sync.js';

const saturday = '2026-12-19', sunday = '2026-12-20', monday = '2026-12-21';
const run = (distance, date = saturday, time = '', notes = '') => validateRun(date, distance, time, notes);
const id = 'titan:["2026-12-19","Weekend Run",1]';

test('distance accepts finite positive decimals and rejects invalid input', () => {
  for (const value of ['', ' ', '0', '0.00', '-1', 'NaN', 'Infinity', 'abc', '1mi', '0x1', '1e2', null])
    assert.equal(parseDistance(value), null, String(value));
  for (const [input, expected] of [['1.0', 1], ['1.5', 1.5], ['.99', 0.99], [' 2 ', 2], [1.5, 1.5]])
    assert.equal(parseDistance(input), expected);
  assert.throws(() => validateRun(monday, '1'));
  assert.throws(() => validateRun(saturday, '0'));
  assert.equal(run('1.5', sunday).distance, 1.5);
  assert.deepEqual(runPayload(sunday, run(1.5, sunday)), {
    id: 'titan:["2026-12-20","Weekend Run",1]', date: sunday, day: 'Sunday',
    exercise: 'Weekend Run', weight: 1.5, weightNote: 'mi', reps: 1, notes: '',
  });
});

test('optional time validates mm:ss and rounds pace to seconds per mile', () => {
  assert.equal(parseRunTime('14:15'), 855);
  assert.equal(parseRunTime('01:05'), 65);
  assert.equal(parseRunTime('120:00'), 7200);
  for (const invalid of ['', '0:00', '3:60', '14:5', '1:2:3', '-1:30', 'abc', '1.5:00'])
    assert.equal(parseRunTime(invalid), null);
  assert.equal(runPace(1.5, '14:15'), '9:30');
  assert.equal(runPace(2, '19:59'), '10:00');
  assert.equal(runPace(1.5, ''), '');
  assert.equal(run(1).time, '');
  assert.throws(() => run(1, saturday, '9:99'));
});

test('weekend stars count once per date and rest preserves the weekday streak', () => {
  const lifts = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', monday]
    .map(date => ({ date, reps: [8] }));
  for (const distance of [0.99, 1, 1.5]) {
    const result = gymAttendance(lifts, monday, [run(distance)]);
    assert.equal(earnsRunStar(run(distance)), distance >= 1);
    assert.equal(result.hasRunStar(saturday), distance >= 1);
    assert.equal(result.status(saturday), distance >= 1 ? 'run' : 'rest');
    assert.equal(result.status(sunday), 'rest');
    assert.equal(result.current, distance >= 1 ? 7 : 6);
    assert.equal(result.best, result.current);
    assert.equal(result.missed, 0);
  }
  const both = gymAttendance([...lifts, { date: saturday, reps: [8] }], monday, [run(1), run(1.5, sunday)]);
  assert.equal(both.status(saturday), 'gym');
  assert.equal(both.hasRunStar(saturday), true);
  assert.equal(both.current, 8);
  assert.equal(gymAttendance(lifts, saturday, [run(2, sunday)]).hasRunStar(sunday), false);
  assert.equal(gymAttendance([], sunday, [run(1, sunday)]).current, 1);
  assert.equal(gymAttendance(lifts, '2026-12-23', [run(1)]).current, 0);
});

const headers = 'Date,Day,Exercise,Weight,Weight Note,Sets,Reps (per set),Hit Top of Range?,PR?,Notes,Set ID,Set digest';
const csvRow = values => values.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',');
const csv = (...rows) => [headers, ...rows.map(csvRow)].join('\n');
const loggedRun = [saturday, 'Saturday', 'Weekend Run', '1.5', 'mi · 14:15', 1, 1, '', 'yes', 'Hills', id, '100:hash'];
const loggedLift = [monday, 'Chest', 'Bench press', '100', '', 1, 8, '', 'yes', '', '', ''];
const removed = [saturday, '', '', '', '', 0, '', '', '', 'Removed in tracker', id, '101:hash'];

test('CSV hydrates runs by exercise or Set ID, isolates lifts and preserves tombstones', () => {
  const quality = {};
  const log = parseTab('log', csv(loggedRun, loggedLift,
    [sunday, 'Sunday', '', '0.99', 'mi', 1, 1, '', '', 'Treadmill', 'titan:["2026-12-20","Weekend Run",1]', '99:hash']), {}, quality);
  assert.equal(quality.skipped, 0);
  assert.deepEqual(log.weekendRuns, [
    { ...run(1.5, saturday, '14:15', 'Hills'), revision: 100 },
    { ...run(0.99, sunday, '', 'Treadmill'), revision: 99 },
  ]);
  assert.deepEqual(log.entries, parseTab('log', csv(loggedLift), {}).entries);
  assert.deepEqual(mergeHistory(log.entries, []), mergeHistory(parseTab('log', csv(loggedLift), {}).entries, []));
  assert.deepEqual(trainingStats(log.entries, monday), trainingStats(parseTab('log', csv(loggedLift), {}).entries, monday));
  const deleted = parseTab('log', csv(loggedRun, removed, loggedRun), {}, quality);
  assert.equal(quality.removed, 1);
  assert.deepEqual(deleted.entries, []);
  assert.deepEqual(deleted.weekendRuns, [{ date: saturday, removed: true, revision: 101 }]);
  const nameOnly = [...loggedRun];
  nameOnly[10] = '';
  assert.equal(parseTab('log', csv(nameOnly), {}).weekendRuns[0].distance, 1.5);
  assert.deepEqual(parseTab('log', csv([...loggedRun.slice(0, 3), '0', ...loggedRun.slice(4)]), {}, quality).entries, []);
  assert.equal(quality.skipped, 1);
});

test('bundled lift-shaped run rows are split before statistics and history', () => {
  const lift = parseTab('log', csv(loggedLift), {}).entries[0];
  const legacy = { date: saturday, exercise: 'Weekend Run', exerciseId: 'weekend-run', sets: 1,
    reps: [1], weightLb: 1.5, weightNote: 'mi · 14:15', notes: 'Hills', pr: 'yes' };
  const log = splitWeekendRuns({ schemaVersion: 1, entries: [lift, legacy, { ...legacy, date: sunday, weightLb: 0 }] });
  assert.deepEqual(log.entries, [lift]);
  assert.deepEqual(log.weekendRuns, [{ ...run(1.5, saturday, '14:15', 'Hills'), revision: 0 }]);
});

test('a run-only sheet feed is usable and does not fall back to bundled lifts', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(csv(loggedRun), {
    headers: { 'content-type': 'text/csv' },
  }));
  const result = await sheetFeed('log', {}, parseTab('log', csv(loggedLift), {}));
  assert.equal(result.live, true);
  assert.deepEqual(result.data.entries, []);
  assert.equal(result.data.weekendRuns[0].distance, 1.5);
});

test('queue sends exact run payloads, keeps ID across edits and versions removals', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 50000 });
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  let online = false;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
    records.clear();
  });
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { set, revision } = JSON.parse(options.body);
    writes.push({ set, revision });
    return Response.json({ ok: true, id: set.id, revision });
  });
  saveWeekendRun(saturday, run(1.5));
  assert.deepEqual(readWeekendRuns().get(saturday), run(1.5));
  assert.equal(readSessions().size, 0);
  online = true;
  assert.match(await syncNow(), /Set up sheet sync/);
  t.mock.timers.tick(1000);
  await setImmediate();
  assert.equal(writes.length, 0);
  configureSync('https://script.google.com/macros/s/test/exec', 'test');
  assert.equal(await syncNow(), '1 synced');
  assert.deepEqual(writes[0].set, {
    id, date: saturday, day: 'Saturday', exercise: 'Weekend Run',
    weight: 1.5, weightNote: 'mi', reps: 1, notes: '',
  });
  online = false;
  saveWeekendRun(saturday, run(1, saturday, '10:00', 'Treadmill'));
  assert.match(await syncNow(), /queued for reconnect/);
  online = true;
  assert.equal(await syncNow(), '1 synced');
  assert.deepEqual(writes[1].set, { ...writes[0].set, weight: 1, weightNote: 'mi · 10:00', notes: 'Treadmill' });
  assert.ok(writes[1].revision > writes[0].revision);
  saveWeekendRun(saturday, null);
  assert.equal(readWeekendRuns().has(saturday), false);
  assert.equal(await syncNow(), '1 synced');
  assert.deepEqual(writes[2].set, { id, date: saturday, removed: true });
  assert.ok(writes[2].revision > writes[1].revision);
  t.mock.timers.tick(1000);
  await setImmediate();
  assert.equal(writes.length, 3);
});

test('hydration handles newer remote edits, pending local edits, deletion and stale data', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100 });
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
    records.clear();
  });
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { set, revision } = JSON.parse(options.body);
    writes.push({ set, revision });
    return Response.json({ ok: true, id: set.id, revision });
  });
  configureSync('https://script.google.com/macros/s/test/exec', 'test');
  const initial = parseTab('log', csv(loggedRun), {}).weekendRuns;
  reconcileWeekendRuns(initial);
  assert.deepEqual(readWeekendRuns().get(saturday), run(1.5, saturday, '14:15', 'Hills'));
  assert.equal(await syncNow(), 'No sets to sync.');
  reconcileWeekendRuns([{ ...run(2), revision: 200 }]);
  assert.equal(readWeekendRuns().get(saturday).distance, 2);
  saveWeekendRun(saturday, run(3));
  reconcileWeekendRuns([{ ...run(4), revision: 300 }]);
  assert.equal(readWeekendRuns().get(saturday).distance, 3);
  assert.equal(await syncNow(), '1 synced');
  assert.ok(writes[0].revision > 300);
  reconcileWeekendRuns([{ date: saturday, removed: true, revision: 400 }]);
  reconcileWeekendRuns(initial);
  assert.equal(readWeekendRuns().has(saturday), false);
  assert.equal(await syncNow(), 'No sets to sync.');
  saveWeekendRun(saturday, run(1));
  assert.equal(await syncNow(), '1 synced');
  assert.ok(writes[1].revision > 400);
  // Deleting a lift on a run date leaves the run alone; whole-day deletion removes both.
  save([[fieldKey(saturday, 'lift', 'bench', 'meta'), { key: 'bench', exerciseId: 'bench' }],
    [fieldKey(saturday, 'lift', 'bench', 'reps', '0'), '8']]);
  deletion(saturday, [], { lift: 'bench' }).apply();
  assert.equal(readWeekendRuns().has(saturday), true);
  const whole = deletion(saturday, [], { wholeWorkout: true });
  assert.equal(whole.hasEntries, true);
  whole.apply();
  assert.equal(readWeekendRuns().has(saturday), false);
  assert.equal(await syncNow(), '1 synced');
  assert.deepEqual(writes[2].set, { id, date: saturday, removed: true });
});
