import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarSummary, progressAvatar } from '../src/progress-avatar.js';
import { createStatChanges, statChangesKey } from '../src/stat-changes.js';

function renderWithSnapshot(t, legacy) {
  const storage = new Map([[statChangesKey, JSON.stringify(legacy)]]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const startDisplay = createStatChanges();
  return (view, history, date, options) => {
    const {indicator, save} = startDisplay();
    const html = view(history, date, undefined, options, indicator);
    save();
    return html;
  };
}

const lift = day => ({
  date: '2026-12-' + String(day).padStart(2, '0'),
  exerciseId: 'bench-press',
  weightLb: 165,
  reps: [8],
});

test('XP uses total gains and losses across renders while displaying the level remainder', t => {
  const render = renderWithSnapshot(t, {'avatar.xp': {value:450, delta:125}});
  const history = Array.from({length:12}, (_, index) => lift(index + 1));
  const date = history.at(-1).date;
  const options = {plannedExercises: {'2026-12-01':['bench-press'], '2026-12-02':['bench-press']}};
  const show = (view, days) => render(view, history.slice(0, days), date, options);

  const baseline = show(progressAvatar, 4);
  const levelUp = show(progressAvatar, 5);
  assert.doesNotMatch(levelUp, /aria-label="down 400"/);
  assert.match(levelUp, /Level 2<\/span> <span class="stat-change stat-up"[^>]*aria-label="up 1"/);
  assert.match(levelUp, /XP to next level · 50 <span class="stat-change stat-up"[^>]*aria-label="up 100">▲ \+100<\/span> \/ 550/);
  assert.match(levelUp, /<progress aria-label="XP toward next level" value="50" max="550">/);
  assert.match(show(avatarSummary, 5), /XP 50 <span class="stat-change stat-up"[^>]*aria-label="up 100"/);
  assert.match(baseline, /XP to next level · 450 \/ 500/);
  assert.match(show(avatarSummary, 6), /XP 150 <span class="stat-change stat-up"[^>]*aria-label="up 100"/);
  assert.match(show(avatarSummary, 5), /XP 50 <span class="stat-change stat-down"[^>]*aria-label="down 100"/);
  show(progressAvatar, 4);
  const multiLevel = show(avatarSummary, 12);
  assert.match(multiLevel, /Level 3<\/span> <span class="stat-change stat-up"[^>]*aria-label="up 2"/);
  assert.match(multiLevel, /XP 200 <span class="stat-change stat-up"[^>]*aria-label="up 800">▲ \+800<\/span> \/ 605/);
});

test('a first render after upgrading ignores saved XP and portrait remainders', t => {
  const render = renderWithSnapshot(t, {
    'avatar.xp': {value:450, delta:125},
    'avatar.stageProgress': {value:99, delta:9},
  });
  const history = [1, 2, 3, 4, 5].map(lift);
  const options = {plannedExercises: {'2026-12-01':['bench-press'], '2026-12-02':['bench-press']}};
  const html = render(progressAvatar, history, history.at(-1).date, options);
  assert.match(html, /XP to next level · 50 \/ 550/);
  assert.doesNotMatch(html, /stat-change/);
});

test('portrait progress stays positive when a stage advances and the in-band percentage resets', t => {
  const render = renderWithSnapshot(t, {'avatar.stageProgress': {value:99, delta:9}});
  const show = (view, body) => render(view, [], '2026-12-05', {
    config: {heightIn:74, waistIn:74 * (0.60 - 0.15 * body / 100)},
  });
  const baseline = show(progressAvatar, 29.7);
  const stageUp = show(avatarSummary, 35.1);
  assert.match(stageUp, /Stage 2\/10, Lean · 17% <span class="stat-change stat-up"[^>]*aria-label="up 18">▲ \+18<\/span> toward Lean-Built/);
  assert.match(stageUp, /Body 35 <span class="stat-change stat-up"[^>]*aria-label="up 5"/);
  assert.match(baseline, /99% toward Lean/);
  assert.match(show(progressAvatar, 35.1), /17% <span class="stat-change stat-up"[^>]*aria-label="up 18"/);
});
