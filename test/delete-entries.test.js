import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blocksFor, mergeHistory, toLocalRow } from '../src/model.js';
import { parseTab } from '../src/sheet.js';
import { fieldKey, readSessions, records, save } from '../src/storage.js';
import {
  configureSync, currentLog, deletion, enrollSet, liftIsSynced, onDeleteConfirmation,
  reconcileEntries, sessionSyncStatus, syncNow,
} from '../src/sync.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const catalog = JSON.parse(read('../data/exercises.json'));
const date = '2026-12-01';
const weekly = blocksFor(JSON.parse(read('../data/weekly/tue.json')), catalog)[0].items[0];
const [dated] = blocksFor(parseTab('workouts', read('./fixtures/delete-workouts.csv'), catalog)[date], catalog)[0].items;
const logCSV = read('./fixtures/delete-log.csv');
const log = parseTab('log', logCSV, catalog).entries;
const setId = (key, number) => 'titan:' + JSON.stringify([date, key, number]);
const liftField = (key, field, slot) => fieldKey(date, 'lift', key, field, slot ?? null);

function seed(item, weights, enrolled = false) {
  save([[fieldKey(date, 'lift', item.key, 'meta'), { ...item, split: 'Back' }]]);
  for (const [i, weight] of weights.entries()) {
    if (weight == null) continue;
    save([
      [liftField(item.key, 'weight', String(i)), String(weight)],
      [liftField(item.key, 'reps', String(i)), '8'],
      ...(enrolled ? enrollSet(date, item.key, i) : []),
    ]);
  }
}

const locals = () => [...(readSessions().get(date)?.lifts.values() || [])]
  .map(lift => toLocalRow(date, '', lift)).filter(Boolean);
function mockWriter(t, fail = () => false) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1796126400000 });
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
    records.clear();
  });
  const requests = [], rows = new Map();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { set, revision } = JSON.parse(options.body);
    requests.push({ set, revision });
    rows.set(set.id, { set, revision });
    if (fail(requests.length)) return new Response('Ack lost after upsert');
    return Response.json({ ok: true, id: set.id, revision });
  });
  configureSync('https://script.google.com/macros/s/test/exec', 'fixture');
  return { requests, rows };
}

test('weekly deadlift migrates into the dated program and the later Log confirms it', (t) => {
  const { requests } = mockWriter(t);
  assert.equal(weekly.key, '["","deadlift"]');
  assert.equal(dated.key, '["","b1-1"]');
  seed(weekly, [245, 255, 260], true);
  seed(dated, [245]);
  reconcileEntries(date, [dated], []);
  const stored = readSessions().get(date).lifts;
  assert.deepEqual([...stored.keys()], [dated.key]);
  assert.deepEqual(Object.values(stored.get(dated.key).slots).map(set => set.weight), ['245', '255', '260']);
  assert.equal(sessionSyncStatus(date), '3 pending');

  reconcileEntries(date, [dated], log);
  const history = mergeHistory(currentLog(log), locals());
  assert.equal(history.length, 1);
  assert.deepEqual(history[0].setDetails.map(set => [set.weightLb, set.reps]), [[245, 8], [255, 8], [260, 8]]);
  assert.equal(sessionSyncStatus(date), '3 synced');
  assert.equal(requests.length, 0);
});

test('a lost ack retries the original Set ID and a later Log confirms a migrated set', async (t) => {
  const { requests, rows } = mockWriter(t, () => true);
  seed(weekly, [245], true);
  assert.equal(await syncNow(date), '1 failed');
  reconcileEntries(date, [dated], []);
  assert.equal(await syncNow(date), '1 failed');
  assert.deepEqual(requests[1], requests[0]);
  assert.equal(rows.size, 1);
  const id = setId(weekly.key, 1);
  assert.equal(requests[0].set.id, id);
  const revision = requests[0].revision;
  const [header, first] = logCSV.trim().split('\n');
  const csv = header + '\n' + first.replace('b1-1', 'deadlift').replace(/\d+:fixture$/, revision + ':fixture');
  const observed = parseTab('log', csv, catalog).entries;
  reconcileEntries(date, [dated], observed);
  const history = mergeHistory(currentLog(observed), locals());
  assert.equal(history.length, 1);
  assert.equal(history[0].key, dated.key);
  assert.equal(history[0].synced, true);
  assert.equal(liftIsSynced(locals()[0]), true);
  assert.equal(sessionSyncStatus(date), '1 synced');
  assert.equal(await syncNow(date), 'No sets to sync.');
  assert.equal(requests.length, 2);
});

test('Log Set IDs link the weekly lift even before the dated program returns', async (t) => {
  const { requests } = mockWriter(t);
  seed(weekly, [245], true);
  reconcileEntries(date, [weekly], log);
  let history = mergeHistory(currentLog(log), locals());
  assert.equal(history.length, 1);
  assert.equal(history[0].key, weekly.key);
  assert.equal(sessionSyncStatus(date), '1 synced');

  reconcileEntries(date, [dated], []);
  assert.equal(locals()[0].key, dated.key);
  history = mergeHistory(currentLog(log), locals());
  assert.equal(history.length, 1);
  assert.equal(history[0].key, dated.key);
  assert.equal(await syncNow(date), 'No sets to sync.');
  assert.equal(requests.length, 0);
});

test('a stale Log read leaves a newer local edit queued under its original ID', async (t) => {
  const { requests } = mockWriter(t, n => n === 2);
  seed(dated, [245], true);
  assert.equal(await syncNow(date), '1 synced');
  save([[liftField(dated.key, 'reps', '0'), '9']]);
  assert.equal(await syncNow(date), '1 failed');
  reconcileEntries(date, [dated], log);
  assert.match(sessionSyncStatus(date), /failed/);
  assert.equal(await syncNow(date), '1 synced');
  assert.deepEqual(requests[1], requests[2]);
  assert.equal(requests[2].set.reps, 9);
});

test('conflicting entries and ambiguous repeated lifts stay available', (t) => {
  mockWriter(t);
  seed(weekly, [235]);
  seed(dated, [245]);
  reconcileEntries(date, [dated], log);
  assert.deepEqual(locals().map(row => row.key), [weekly.key, dated.key]);
  const repeat = {...dated, key: '["","extra-deadlift"]'};
  reconcileEntries(date, [dated, repeat], []);
  assert.deepEqual(locals().map(row => row.key), [weekly.key, dated.key]);
});

const leftover = { key: '["","curl"]', exerciseId: 'curl', name: 'Curl' };
for (const [label, scope, expected] of [
  ['leftover lift', { lift: leftover.key }, [setId(leftover.key, 1)]],
  ['single set', { lift: dated.key, set: 2 }, [setId(dated.key, 2)]],
  ['whole workout', { wholeWorkout: true }, [setId(leftover.key, 1), ...[1, 2, 3].map(n => setId(dated.key, n))]],
]) {
  test('deleting a ' + label + ' requires confirmation and soft-deletes the existing Set IDs', async (t) => {
    const { requests } = mockWriter(t);
    seed(leftover, [25], true);
    seed(dated, [245, 255]);
    save([[fieldKey(date, 'check', 'bodyweightLb'), '190']]);
    reconcileEntries(date, [dated], log);
    assert.equal(await syncNow(date), '1 synced');
    const revision = requests[0].revision;
    requests.length = 0;
    const before = locals();
    const dialog = new EventTarget();
    const removal = deletion(date, log, scope);
    assert.equal(removal.marksLog, true);
    onDeleteConfirmation(dialog, removal.apply);
    dialog.returnValue = 'cancel';
    dialog.dispatchEvent(new Event('close'));
    assert.deepEqual(locals(), before);
    assert.equal(await syncNow(date), 'No sets to sync.');

    onDeleteConfirmation(dialog, removal.apply);
    assert.deepEqual(locals(), before);
    dialog.returnValue = 'delete';
    dialog.dispatchEvent(new Event('close'));
    assert.equal(await syncNow(date), expected.length + ' synced');
    assert.deepEqual(requests.map(r => r.set.id).sort(), expected.toSorted());
    for (const { set, revision: later } of requests) {
      assert.deepEqual(set, { id: set.id, date, removed: true });
      assert.ok(later > (set.id === setId(leftover.key, 1) ? revision : 1796123838000));
    }
    assert.equal(readSessions().get(date).check.bodyweightLb, '190');
    assert.equal(currentLog(log).flatMap(row => row.setDetails).length, scope.set ? 2 : scope.lift ? 3 : 0);
    const remaining = readSessions().get(date).lifts;
    if (scope.lift === leftover.key) assert.equal(remaining.has(leftover.key), false);
    else if (scope.set) assert.deepEqual(Object.keys(remaining.get(dated.key).slots), ['0']);
    else assert.equal(remaining.size, 0);
    assert.equal(await syncNow(date), 'No sets to sync.');
  });
}

test('deleting a local-only set leaves a keyless historical Log row untouched', async (t) => {
  const { requests } = mockWriter(t);
  seed(weekly, [245]);
  const keyless = parseTab('log', logCSV.trim().split('\n').slice(0, 2)
    .map(line => line.split(',').slice(0, 10).join(',')).join('\n'), catalog).entries;
  const removal = deletion(date, keyless, { wholeWorkout: true });
  assert.equal(removal.marksLog, false);
  removal.apply();
  assert.deepEqual(locals(), []);
  assert.equal(currentLog(keyless).length, 1);
  assert.equal(await syncNow(date), 'No sets to sync.');
  assert.equal(requests.length, 0);
});
