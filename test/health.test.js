import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  hasHealthData, healthWindow, lastSynced, loadHealth, parseHealth, renderHealth, shiftDate, sparkline,
} from '../src/health.js';

// EXAMPLE DATA ONLY. Every value below and in fixtures/health-example.csv is invented for tests.
// None of it is Kaelen's real Apple Health data.
const header = '"date","steps","active_energy_kcal","exercise_min","resting_hr_bpm","updated_at"\n';
const exampleCsv = await readFile(new URL('./fixtures/health-example.csv', import.meta.url), 'utf8');

test('parses one row per day with numbers, ISO dates and the sync time', () => {
  const rows = parseHealth(header + '"2026-12-11","6000","400","5","58","2026-12-12T08:50:00-05:00"\n');
  assert.deepEqual(rows, [{
    date: '2026-12-11', steps: 6000, activeKcal: 400, exerciseMin: 5, restingHr: 58,
    updatedAt: Date.parse('2026-12-12T08:50:00-05:00'),
  }]);
});

test('blank cells are gaps (null), never zero', () => {
  const [row] = parseHealth(header + '2026-12-05,3642,230,,65,2026-12-12T08:50:00-05:00\n');
  assert.equal(row.exerciseMin, null);
  assert.equal(row.steps, 3642);
  const [dash] = parseHealth(header + '2026-12-06,-,-,-,-,\n');
  assert.deepEqual([dash.steps, dash.activeKcal, dash.exerciseMin, dash.restingHr, dash.updatedAt],
    [null, null, null, null, null]);
  const [zeroHr] = parseHealth(header + '2026-12-06,100,5,1,0,\n');
  assert.equal(zeroHr.restingHr, null);
});

test('accepts thousands separators, US dates, any order, and the last duplicate date wins', () => {
  const rows = parseHealth(header +
    '12/3/2026,"7,250",300,4,60,\n2026-12-01,1000,1,1,50,\n2026-12-03,8000,310,5,61,\n');
  assert.deepEqual(rows.map(r => [r.date, r.steps]), [['2026-12-01', 1000], ['2026-12-03', 8000]]);
  assert.equal(parseHealth('date,steps\n12/3/2026,"7,250"\n')[0].steps, 7250);
});

test('skips invalid dates, bad numbers and malformed rows', () => {
  const rows = parseHealth(header +
    '2026-13-01,1,1,1,1,\nsoon,1,1,1,1,\n2026-12-02,abc,-5,1e3,60,\n2026-12-03,"unterminated,1,1\n');
  assert.deepEqual(rows.map(r => [r.date, r.steps, r.activeKcal, r.exerciseMin]), [['2026-12-02', null, null, null]]);
});

test('a missing tab or the wrong tab is rejected', () => {
  assert.equal(parseHealth(''), null);
  assert.equal(parseHealth('<!doctype html><html>'), null);
  // Google answers an unknown tab name with the first tab, here the Log.
  assert.equal(parseHealth('"Date","Day","Exercise","Weight"\n"","Arms","Machine curl","50"\n'), null);
  assert.equal(parseHealth('date,notes\n2026-12-01,hi\n'), null);
  assert.deepEqual(parseHealth(header), []);
});

test('the example fixture parses with expected gaps', () => {
  const rows = parseHealth(exampleCsv);
  assert.equal(rows.length, 30);
  assert.equal(rows.some(r => r.date === '2026-12-09'), false);
  assert.equal(rows.find(r => r.date === '2026-12-10').activeKcal, null);
  assert.ok(rows.every(r => r.steps > 0));
});

test('the 7-day window ends today and shows missing days as null rows', () => {
  const rows = parseHealth(exampleCsv);
  const window = healthWindow(rows, '2026-12-12');
  assert.deepEqual(window.map(d => d.date), ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
  assert.equal(window[3].row, null);
  assert.equal(window[6].row.date, '2026-12-12');
  assert.equal(healthWindow([], '2026-12-12').every(d => d.row === null), true);
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
});

test('last synced is the newest updated_at, or null', () => {
  assert.equal(lastSynced(parseHealth(header + '2026-12-01,1,1,1,1,2026-12-02T09:00:00-05:00\n2026-12-02,1,1,1,1,2026-12-03T09:00:00-05:00\n')),
    Date.parse('2026-12-03T09:00:00-05:00'));
  assert.equal(lastSynced(parseHealth(header + '2026-12-01,1,1,1,1,\n')), null);
  assert.equal(lastSynced(null), null);
});

test('sparkline breaks the line at gaps instead of dropping to zero', () => {
  const svg = sparkline([10, 20, null, 30, null, null, 50], 'Example');
  assert.equal((svg.match(/<polyline/g) || []).length, 1);
  assert.equal((svg.match(/class="spark-gap"/g) || []).length, 3);
  assert.equal((svg.match(/<circle/g) || []).length, 3);
  assert.equal(sparkline([null, null], 'none'), '');
  assert.match(sparkline([5], 'one'), /<circle/);
});

test('empty state when the tab is missing, unreadable or has no readings', () => {
  const none = /No Health data yet/;
  for (const rows of [null, undefined, [], parseHealth(header), parseHealth(header + '2026-12-01,-,-,-,-,\n')]) {
    assert.equal(hasHealthData(rows), false);
    const html = renderHealth(rows, {today: '2026-12-12', now: Date.parse('2026-12-12T12:00:00-05:00')});
    assert.match(html, none);
    assert.doesNotMatch(html, /health-tile|0 kcal|0 steps/);
  }
});

test('the page shows today, 7-day sparklines, gaps and last synced', () => {
  const rows = parseHealth(exampleCsv);
  const today = rows.at(-1);
  const html = renderHealth(rows, {today: '2026-12-12', now: Date.parse('2026-12-12T12:00:00-05:00')});
  assert.match(html, /Last synced Dec 12, 8:50 AM/);
  assert.equal((html.match(/class="panel health-tile"/g) || []).length, 4);
  assert.equal((html.match(/<svg class="spark"/g) || []).length, 4);
  assert.match(html, new RegExp(today.steps.toLocaleString('en-US')));
  assert.match(html, /Resting heart rate/);
  assert.match(html, /7-day average/);
  assert.doesNotMatch(html, /over 2 days ago/);
  assert.doesNotMatch(html, /No Health data yet/);
});

test('a day without a reading says so and keeps the latest value instead of zero', () => {
  const rows = parseHealth(exampleCsv).filter(r => r.date !== '2026-12-12');
  const html = renderHealth(rows, {today: '2026-12-12', now: Date.parse('2026-12-12T12:00:00-05:00')});
  assert.match(html, /No reading today · [\d,]+ on Dec 11/);
  assert.match(html, /health-none/);
  const yesterdayOnly = parseHealth(header + '2026-12-11,6000,-,-,-,2026-12-12T08:50:00-05:00\n');
  const sparse = renderHealth(yesterdayOnly, {today: '2026-12-12', now: Date.parse('2026-12-12T12:00:00-05:00')});
  assert.match(sparse, /No reading in 7 days/);
});

test('a stale sync is flagged', () => {
  const html = renderHealth(parseHealth(exampleCsv), {today: '2026-12-12', now: Date.parse('2026-12-20T12:00:00-05:00')});
  assert.match(html, /over 2 days ago/);
});

test('workout days show that day\'s Health numbers beside them, or a note when missing', () => {
  const rows = parseHealth(exampleCsv);
  const html = renderHealth(rows, {today: '2026-12-12', workoutDates: ['2026-12-09', '2026-11-24', '2026-11-24', '2026-12-10']});
  assert.match(html, /Workout days/);
  assert.equal((html.match(/<li data-date=/g) || []).length, 3);
  assert.match(html, /data-date="2026-12-09"><strong>[^<]+<\/strong><span>No Health data that day/);
  const nov24 = rows.find(r => r.date === '2026-11-24');
  assert.match(html, new RegExp('data-date="2026-11-24">.*Steps ' + nov24.steps.toLocaleString('en-US')));
  assert.doesNotMatch(renderHealth(rows, {today: '2026-12-12'}), /Workout days/);
});

function installGlobals(t, globals) {
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
}

test('reads the Health tab by name, caches it offline, and returns null on live failures', async t => {
  const navigator = {onLine: true};
  installGlobals(t, {navigator});
  let body = new Response(exampleCsv);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).search, '?tqx=out:csv&headers=1&sheet=Health');
    assert.equal(options.credentials, 'omit');
    if (!body) throw new Error('Network unavailable');
    return body;
  });
  assert.equal((await loadHealth()).length, 30);
  navigator.onLine = false;
  assert.equal((await loadHealth()).length, 30);
  assert.equal(fetch.mock.callCount(), 1);
  navigator.onLine = true;
  body = new Response(exampleCsv, {headers: {'Content-Type': 'text/html'}});
  assert.equal(await loadHealth(), null);
  body = new Response(null, {status: 404});
  assert.equal(await loadHealth(), null);
  body = new Response('"Date","Day","Exercise"\n');
  assert.equal(await loadHealth(), null);
  body = null;
  assert.equal(await loadHealth(), null);
});
