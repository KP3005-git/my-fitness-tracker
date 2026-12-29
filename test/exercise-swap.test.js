import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTab } from '../src/sheet.js';
import { fieldKey, readSessions, records, save } from '../src/storage.js';
import { toLocalRow } from '../src/model.js';
import { configureSync, enrollSet, reconcileEntries, sessionSyncStatus, syncNow } from '../src/sync.js';
import { changeSwap, sessionExercise, swapChoices, undoSwap } from '../src/exercise-swap.js';

const catalog = { exercises: {
  bench: { name: 'Bench press', primaryMuscle: 'Chest' },
  incline: { name: 'Incline press', aliases: ['Incline DB'], primaryMuscle: 'Chest' },
  fly: { name: 'Cable fly', primaryMuscle: 'Chest' },
  curl: { name: 'Cable curl', aliases: ['Low curl'], primaryMuscle: 'Arms' },
} };

test('Workouts Swap and optional Alternatives resolve aliases, preserve custom names and deduplicate', () => {
  const csv = 'Date,Order,Block ID,Block Type,Exercise,Swap\n2030-04-02,1,x,exercise,Bench press," SWAP: Incline DB or Floor press; ,A/B, floor press ; Incline press"';
  const lift = text => parseTab('workouts', text, catalog)['2030-04-02'].blocks[0];
  const planned = lift(csv);
  assert.deepEqual(swapChoices(planned, catalog).titan, ['Incline press', 'Floor press', 'A', 'B']);
  const extra = lift(csv.replace('Swap', 'Swap,Alternatives') + ',Low curl; Incline DB;');
  const choices = swapChoices(extra, catalog);
  assert.deepEqual(choices.titan, ['Incline press', 'Floor press', 'A', 'B', 'Cable curl']);
  assert.deepEqual(choices.muscle, ['Cable fly']);
  assert.deepEqual(swapChoices(planned, catalog, 'low').results, ['Cable curl']);
});

test('past swaps are recent first per planned exercise, even with damaged or blocked storage', t => {
  t.after(() => records.clear());
  const plan = { key: 'press', name: 'Bench press', exerciseId: 'bench', swap: 'Incline DB' };
  const store = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => store.get(k) ?? '{', setItem: (k, text) => store.set(k, text),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  assert.deepEqual(swapChoices(plan, catalog).recent, []);
  for (const name of ['Incline press', 'Floor press', 'Incline press']) changeSwap('2030-04-02', plan, name, catalog, []);
  assert.deepEqual(swapChoices(plan, catalog).recent, ['Incline press', 'Floor press']);
  assert.deepEqual(swapChoices(plan, catalog).titan, []);
  assert.deepEqual(swapChoices({name:'Cable fly'}, catalog).recent, []);
  for (const k of store.keys()) store.set(k, '[null,42]');
  assert.deepEqual(swapChoices(plan, catalog).recent, []);
  globalThis.localStorage.getItem = globalThis.localStorage.setItem = () => { throw Error('blocked'); };
  changeSwap('2030-04-02', plan, 'Floor press', catalog, []);
  assert.deepEqual(swapChoices(plan, catalog).recent, []);
});

const date = '2030-04-02';
const plan = {key:'["pair","a"]',name:'Bench press',exerciseId:'bench',weightLb:100,laterality:'bilateral'};
const stored = () => readSessions().get(date)?.lifts.get(plan.key);

test('a swap overlays the plan only on the selected date and key and survives reconciliation', t => {
  t.after(() => records.clear());
  const history = [{date:'2030-03-30',exerciseId:'incline',weightLb:45,reps:[8]},
    {date:'2030-04-03',exerciseId:'incline',weightLb:75,reps:[9]}];
  changeSwap(date, plan, 'Incline DB', catalog, history);
  const card = sessionExercise(plan, stored());
  assert.equal(card.name, 'Incline press');
  assert.equal(card.weightLb, 45);
  assert.equal(card.key, plan.key);
  assert.equal(plan.name, 'Bench press');
  assert.equal(readSessions().has('2030-04-03'), false);
  assert.equal(sessionExercise(plan).name, 'Bench press');
  const next = { ...plan, key:'["pair","b"]', name:'New bench name' };
  reconcileEntries(date, [next], []);
  const moved = readSessions().get(date).lifts.get(next.key);
  assert.equal(sessionExercise(next, moved).name, 'Incline press');
  changeSwap(date, next, 'Rack press', catalog, history);
  assert.equal(sessionExercise(next, readSessions().get(date).lifts.get(next.key)).weightLb, 100);
});

test('undo is immediate before reps and requires approval after logging', t => {
  t.after(() => records.clear());
  changeSwap(date, plan, 'Floor press', catalog, []);
  assert.equal(undoSwap(date, stored()), true);
  assert.equal(sessionExercise(plan, stored()).name, plan.name);
  changeSwap(date, plan, 'Incline press', catalog, []);
  save([[fieldKey(date, 'lift', plan.key, 'reps', '0'), '8']]);
  assert.equal(undoSwap(date, stored()), false);
  assert.equal(toLocalRow(date, '', stored()).exercise, 'Incline press');
  assert.equal(undoSwap(date, stored(), true), true);
  assert.equal(toLocalRow(date, '', stored()).exercise, 'Bench press');
});

function writer(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  t.after(() => records.clear());
  const original = Object.getOwnPropertyDescriptor(navigator, 'onLine');
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  t.after(() => {
    if (original) Object.defineProperty(navigator, 'onLine', original);
    else delete navigator.onLine;
  });
  const writes = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const { set, revision } = JSON.parse(options.body);
    writes.push(set);
    return Response.json({ ok:true, id:set.id, revision });
  });
  configureSync('https://script.google.com/macros/s/test/exec','fixture');
  return writes;
}

test('sync keeps the original Set ID through key migration, swap, note edits and undo', async t => {
  const writes = writer(t);
  save([[fieldKey(date,'lift',plan.key,'meta'),plan], [fieldKey(date,'lift',plan.key,'reps','0'),'8'],
    [fieldKey(date,'lift',plan.key,'notes'),'Paused'], ...enrollSet(date,plan.key,0)]);
  await syncNow(date);
  const updated = { ...plan, key: '["new","press"]' };
  reconcileEntries(date, [updated], []);
  changeSwap(date, updated, 'Incline DB', catalog, []);
  await syncNow(date);
  save([[fieldKey(date, 'lift', updated.key, 'notes'), 'Paused 2s']]);
  await syncNow(date);
  save([[fieldKey(date, 'lift', updated.key, 'notes'), '']]);
  changeSwap(date, updated, 'Floor press', catalog, []);
  await syncNow(date);
  undoSwap(date, readSessions().get(date).lifts.get(updated.key), true);
  await syncNow(date);
  assert.deepEqual(writes.map(set => [set.exercise, set.notes]), [
    ['Bench press','Paused'],
    ['Incline press','swapped from Bench press | Paused'],
    ['Incline press','swapped from Bench press | Paused 2s'],
    ['Floor press', 'swapped from Bench press'],
    ['Bench press', ''],
  ]);
  assert.ok(writes.every(set => set.id === 'titan:' + JSON.stringify([date,plan.key,1]) && set.weight === 100));
});

test('sets recorded before writeback enrollment join the queue on explicit swap', t => {
  t.after(() => records.clear());
  save([[fieldKey(date, 'lift', plan.key, 'meta'), plan],
    [fieldKey(date, 'lift', plan.key, 'reps', '0'), '8']]);
  changeSwap(date, plan, 'Rack press', catalog, []);
  assert.match(sessionSyncStatus(date), /1 pending/);
});

test('library search includes aliases from the catalog lookup table', () => {
  const library = { ...catalog, lookup: { 'scott curl': 'curl' } };
  assert.deepEqual(swapChoices(plan, library, 'Scott').results, ['Cable curl']);
});

test('an untagged exercise without suggestions still offers one-tap choices', () => {
  const missing = { name: 'Rack press' };
  assert.ok(swapChoices(missing, catalog).library.includes('Cable fly'));
});

test('a previously acknowledged Log set without a device copy keeps its values and requires undo confirmation', async t => {
  const writes = writer(t);
  const accepted = {
    date, key: plan.key, exercise: plan.name, exerciseId: 'bench', day: 'Push',
    reps: [10], weightLb: 85, setWrites: { 1: { revision: 250, notes: 'Tempo', weightNote: 'lb' } },
  };
  changeSwap(date, plan, 'Incline press', catalog, [accepted]);
  await syncNow(date);
  assert.equal(undoSwap(date, stored()), false);
  undoSwap(date, stored(), true);
  await syncNow(date);
  assert.deepEqual(writes.map(set => [set.exercise, set.notes]), [
    ['Incline press', 'swapped from Bench press | Tempo'],
    ['Bench press', 'Tempo'],
  ]);
  assert.ok(writes.every(set => set.weight === 85 && set.reps === 10 && set.weightNote === 'lb'));
});
