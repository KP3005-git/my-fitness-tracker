import test from 'node:test';
import assert from 'node:assert/strict';
import { progressAvatar } from '../src/progress-avatar.js';
import { createStatChanges, statChangesKey } from '../src/stat-changes.js';

test('stat changes establish a baseline and keep the last up or down indicator across displays', t => {
  const storage = new Map([['tracker.journal', 'existing data']]);
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  }});
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  });
  let display = createStatChanges();
  function show(value) {
    const {indicator, save} = display();
    const markup = indicator('targets.weight:bench-press', value);
    save();
    return markup;
  }

  assert.equal(show(20.1), '');
  assert.equal(show(20.1), '');
  const up = show(23.2);
  assert.match(up, /stat-up.*aria-label="up 3.1">▲ \+3\.1/);
  assert.equal(show(23.2), up);
  assert.equal(show(null), '');
  display = createStatChanges();
  assert.equal(show(23.2), up);
  assert.match(show(21.2), /stat-down.*aria-label="down 2">▼ −2/);
  assert.deepEqual(JSON.parse(storage.get(statChangesKey)), {'targets.weight:bench-press': {value: 21.2, delta: -2}});
  assert.equal(storage.get('tracker.journal'), 'existing data');
});

test('Avatar displays a decrease when its fallback Strength score decays', () => {
  const display = createStatChanges();
  const history = [{date: '2026-11-20', exerciseId: 'bench-press', weightLb: 165, reps: [8]}];
  const options = {config: {strengthGraceDays: 0, strengthDailyLoss: 0.02}};
  function show(date) {
    const {indicator, save} = display();
    const markup = progressAvatar(history, date, undefined, options, indicator);
    save();
    return markup;
  }

  assert.match(show('2026-11-20'), /Strength · 30<progress/);
  assert.match(show('2026-11-24'), /Strength · 27 <span[^>]*aria-label="down 3">▼ −3/);
});
