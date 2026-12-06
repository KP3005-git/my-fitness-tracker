import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as model from '../src/model.js';

const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url), 'utf8'));
const newEntries = [
  ['side-plank', 'unilateral', ['Side plank']],
  ['cable-woodchop', 'unilateral', ['Woodchop', 'Cable woodchop', 'Standing cable wood chop']],
  ['russian-twist', 'bilateral', ['Russian twist']],
  ['back-extension-45', 'bilateral', ['45-degree back extension', 'Back extension', 'Hyperextension']],
];

test('only explicitly flagged catalog lifts are priority', () => {
  const priorityIds = [
    'barbell-incline-bench', 'incline-dumbbell-press', 'hammer-strength-incline-press',
    'underhand-cable-fly', 'deadlift', 'smith-machine-rdl', ...newEntries.map(([id]) => id),
  ];
  assert.deepEqual(
    Object.keys(catalog.exercises).filter(id => catalog.exercises[id].priority === true).sort(),
    priorityIds.sort(),
  );
  for (const exerciseId of priorityIds) {
    assert.equal(model.isPriority({ exerciseId }, catalog), true, exerciseId);
  }
  for (const exerciseId of ['bench-press', 'lat-pull-down', 'seated-cable-row', 'unknown']) {
    assert.equal(model.isPriority({ exerciseId, priority: true }, catalog), false, exerciseId);
  }
});

test('new priority lifts resolve from catalog and Abs finisher names', () => {
  assert.equal(model.validDocument('exercises', catalog), true);
  for (const [id, laterality, aliases] of newEntries) {
    assert.equal(catalog.exercises[id]?.id, id);
    assert.equal(catalog.exercises[id].laterality, laterality);
    for (const name of aliases) {
      assert.equal(catalog.lookup[model.normalize(name)], id, name);
      assert.equal(model.lookup({ name }, catalog).id, id, name);
      const [item] = model.absItems({ items: [{ name, reps: '12' }] }, catalog);
      assert.equal(item.exerciseId, id, name);
      assert.equal(model.isPriority(item, catalog), true, name);
    }
  }
});
