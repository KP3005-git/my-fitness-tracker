import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { fieldKey, records, save } from '../src/storage.js';
import { configureSync, enrollSet, scheduleSync, sessionSyncStatus } from '../src/sync.js';

test('an offline unilateral set gets one stable delivery ID and retries its original values', async (t) => {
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
    const { set } = JSON.parse(opts.body);
    attempts.push(set);
    if (attempts.length === 1) throw new Error('Lost acknowledgement');
    return Response.json({ ok: true, id: set.id });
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
  await advance(2000);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(attempts[0].reps, 'R: 10 / L: 8');
  assert.match(sessionSyncStatus(date), /1 edited after sync/);
  scheduleSync();
  await advance(60000);
  assert.equal(attempts.length, 2);
});
