import test from 'node:test';
import assert from 'node:assert/strict';
import { absItems } from '../src/model.js';
import { setImmediate } from 'node:timers/promises';
import { fieldKey, records, save } from '../src/storage.js';
import { configureSync, enrollSet, scheduleSync, sessionSyncStatus, syncNow } from '../src/sync.js';

test('Sync now bypasses backoff, sends latest values and preserves the Set ID across offline edits and removal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 50000 });
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  let online = false;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
    records.clear();
  });
  const attempts = [];
  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const { set, revision } = JSON.parse(opts.body);
    attempts.push({ set, revision });
    if (attempts.length === 1) throw new Error('Lost acknowledgement');
    return Response.json({ ok: true, id: set.id, revision });
  });
  const date = '2026-11-27',
    key = '["","curl"]';
  const slot = (field) => fieldKey(date, 'lift', key, field, '0');
  const meta = {
    key,
    name: 'Curl',
    exerciseId: 'curl',
    laterality: 'unilateral',
    weightLb: 25,
    split: 'Arms',
  };
  configureSync('https://script.google.com/macros/s/test/exec', 'fixture');
  save([[fieldKey(date, 'lift', key, 'meta'), meta], [slot('right'), '10'], ...enrollSet(date, key, 0)]);
  const advance = async (ms) => {
    t.mock.timers.tick(ms);
    await setImmediate();
  };
  await advance(3000);
  assert.doesNotMatch(sessionSyncStatus(date), /pending/);
  save([[slot('left'), '8'], ...enrollSet(date, key, 0)]);
  scheduleSync();
  await advance(3000);
  assert.match(sessionSyncStatus(date), /1 pending/);
  assert.equal(attempts.length, 0);
  online = true;
  scheduleSync();
  await advance(0);
  assert.match(sessionSyncStatus(date), /1 failed/);
  save([[slot('left'), '9'], ...enrollSet(date, key, 0)]);
  save([[fieldKey(date, 'lift', key, 'notes'), 'Latest note']]);
  assert.equal(await syncNow('2026-11-28'), 'No sets to sync.');
  assert.equal(attempts.length, 1);
  assert.equal(await syncNow(date), '1 synced');
  assert.equal(attempts[1].set.id, attempts[0].set.id);
  assert.equal(attempts[1].set.id, 'titan:' + JSON.stringify([date, key, 1]));
  assert.equal(attempts[1].set.reps, 'R: 10 / L: 9');
  assert.equal(attempts[1].set.notes, 'Latest note');
  assert.ok(attempts[1].revision > attempts[0].revision);
  assert.match(sessionSyncStatus(date), /1 synced/);

  online = false;
  save([[slot('left'), '11'], ...enrollSet(date, key, 0)]);
  assert.match(sessionSyncStatus(date), /edited · pending sync/);
  assert.match(await syncNow(), /queued for reconnect/);
  assert.equal(attempts.length, 2);
  online = true;
  scheduleSync();
  await advance(0);
  assert.equal(attempts[2].set.reps, 'R: 10 / L: 11');
  assert.equal(attempts[2].set.id, attempts[1].set.id);
  assert.match(sessionSyncStatus(date), /1 synced/);

  save([[slot('left'), ''], [slot('right'), ''], ...enrollSet(date, key, 0)]);
  assert.equal(await syncNow(), '1 synced');
  assert.deepEqual(attempts[3].set, { id: attempts[2].set.id, date, removed: true });
  scheduleSync();
  await advance(60000);
  assert.equal(attempts.length, 4);
});

test('Abs sets use the lift queue for blank load, seconds, retry and removal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 50000 });
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
    records.clear();
  });
  const attempts = [];
  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const { set, revision } = JSON.parse(opts.body);
    attempts.push({ set, revision });
    if (attempts.length === 1) throw new Error('Lost acknowledgement');
    return Response.json({ ok: true, id: set.id, revision });
  });

  configureSync('https://script.google.com/macros/s/test/exec', 'fixture');
  const date = '2026-11-30';
  const items = absItems({ rounds: 2, items: [
    { exerciseId: 'hanging-knee-raise', name: 'Hanging knee raise', reps: '10–15' },
    { name: 'Plank', reps: '30–45s' },
  ] });
  const repsKey = key => fieldKey(date, 'lift', key, 'reps', '0');
  for (const [i, item] of items.entries()) {
    assert.equal(item.sets, 2);
    save([
      [fieldKey(date, 'lift', item.key, 'meta'), { ...item, split: 'Chest' }],
      [fieldKey(date, 'lift', item.key, 'weight', '0'), ''],
      [repsKey(item.key), i === 0 ? '12' : '35'],
      ...enrollSet(date, item.key, 0),
    ]);
  }
  const kneeRaise = {
    id: 'titan:["2026-11-30","abs:hanging-knee-raise",1]', date, day: 'Chest',
    exercise: 'Hanging knee raise', reps: 12, weight: null, weightNote: '', notes: '',
  };
  const plank = {
    ...kneeRaise, id: 'titan:["2026-11-30","abs:plank",1]',
    exercise: 'Plank', reps: 35, weightNote: 'seconds',
  };
  assert.match(sessionSyncStatus(date), /2 pending/);
  assert.equal(await syncNow(date), '1 synced · 1 failed');
  assert.deepEqual(attempts.map(attempt => attempt.set), [kneeRaise, plank]);
  assert.match(sessionSyncStatus(date), /1 synced · 1 failed/);
  t.mock.timers.tick(2000);
  await setImmediate();
  assert.deepEqual(attempts[2], attempts[0]);
  assert.equal(sessionSyncStatus(date), '2 synced');

  save([[repsKey(items[1].key), ''], ...enrollSet(date, items[1].key, 0)]);
  assert.equal(await syncNow(date), '1 synced');
  assert.deepEqual(attempts[3].set, { id: plank.id, date, removed: true });
});
