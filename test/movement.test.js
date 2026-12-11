import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { movementFor } from '../src/movement.js';
import { parseTab } from '../src/sheet.js';
import { blocksFor } from '../src/model.js';

test('sheet override reaches the card; variants use exact mappings or the placeholder', async () => {
  const json = async path => JSON.parse(await readFile(new URL('../data/' + path, import.meta.url)));
  const catalog = await json('exercises.json'), map = await json('demos.json');
  const files = new Set(Object.values(map).map(d => d.src));
  const csv = await readFile(new URL('../docs/workouts-example.csv', import.meta.url), 'utf8');
  const program = parseTab('workouts', csv.replace(/,deadlift\r?\n/, ',https://example.org/demo.gif\n'), catalog)['2030-04-02'];
  const ex = blocksFor(program,catalog)[0].items[0];
  const demo = (exercise, demoOverride) => movementFor({...exercise,demoOverride},catalog,map,files).src;
  assert.equal(demo(ex,ex.demoOverride), 'https://example.org/demo.gif');
  assert.equal(demo(ex,'leg-extension'),map['leg-extension'].src);
  assert.equal(demo(ex,'/' + map['leg-extension'].src),map['leg-extension'].src);
  assert.equal(demo(ex,'javascript:invalid'),map.deadlift.src);
  assert.equal(demo({name:'Seated straight-arm DB lateral raise',exerciseId:'dumbbell-lateral-raise'}),map['seated-dumbbell-lateral-raise'].src);
  assert.equal(demo({name:'Seated DB shrugs',exerciseId:'dumbbell-shrug'}),map['seated-dumbbell-shrug'].src);
  assert.match(demo({name:'Unknown exercise', exerciseId:'unknown'}),/placeholders/);
});
test('blank sheet IDs resolve equipment abbreviations, punctuation, and triceps aliases', async () => {
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const header = 'Date,Title,Order,Block ID,Block Type,Exercise,Exercise ID';
  const names = [
    ['DB overhead triceps extension!', 'dumbbell-overhead-triceps-extension'],
    ['ROPE TRICEPS PUSHDOWN', 'rope-tricep-pushdown'],
    ['Close-grip bench press', 'close-grip-bench-press'],
    ['BB row', 'barbell-row'],
  ];
  for (const [name,id] of names) {
    const data = parseTab('workouts', header + '\n2026-11-27,Arms,1,lift,exercise,' + name + ',', catalog);
    const exercise = blocksFor(data['2026-11-27'],catalog)[0].items[0];
    assert.equal(exercise.exerciseId,id);
    assert.equal(movementFor(exercise,catalog,map,new Set()).src,map[id].src);
  }
});

test('dumbbell press names and sheet IDs resolve to the correct dumbbell demos', async () => {
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const files = new Set(Object.values(map).map(demo => demo.src));
  const date = '2026-11-30';
  const header = 'Date,Title,Order,Block ID,Block Type,Exercise,Item ID,Exercise ID,Demo';
  const card = (name, givenId = '', override = '') => {
    const csv = header + '\n' + [date,'Push',3,'press','exercise',name,'db-incline',givenId,override].join(',');
    return blocksFor(parseTab('workouts',csv,catalog)[date],catalog)[0].items[0];
  };
  const demo = exercise => movementFor(exercise,catalog,map,files).src;
  const hammerId = 'hammer-strength-incline-press';
  const variants = [
    ['dumbbell-bench-press', ['DB press', 'DB bench press', 'Flat DB bench press', 'Dumbbell bench press']],
    ['incline-dumbbell-press', ['Incline DB press', 'Incline dumbbell press']],
    ['seated-dumbbell-shoulder-press', ['Seated DB shoulder press', 'DB shoulder press', 'Dumbbell shoulder press']],
  ];

  assert.equal(demo(card('Incline DB press',hammerId)), 'demos/library/incline-dumbbell-press.gif');
  for (const [id,names] of variants) {
    const expected = 'demos/library/' + id + '.gif';
    for (const name of names) {
      assert.equal(card(name).exerciseId,id,name);
      assert.equal(demo(card(name)),expected,name);
      assert.equal(demo(card(name,id)),expected,name);
      for (const wrongId of [hammerId, 'machine-chest-press', 'bench-press', 'iso-lateral-shoulder-press']) {
        assert.equal(demo(card(name,wrongId)),expected,name + ' with ' + wrongId);
      }
    }
  }

  const incline = card('Incline DB press',hammerId);
  assert.equal(incline.exerciseId,hammerId);
  assert.equal(demo(card('DB press','incline-dumbbell-press')),map['incline-dumbbell-press'].src);
  assert.equal(demo(card('Incline DB press',hammerId,'https://example.org/explicit.gif')), 'https://example.org/explicit.gif');
  assert.equal(demo(card('Incline DB press',hammerId,hammerId)),map[hammerId].src);
  assert.equal(demo(card('Hammer Strength incline press',hammerId)),map[hammerId].src);
  assert.equal(demo(card('Uncataloged DB press variation',hammerId)),map[hammerId].src);
});

test('catalog demos are unique, and catalog entries without a demo show the placeholder', async () => {
  const { readFile } = await import('node:fs/promises');
  const { access } = await import('node:fs/promises');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  // Entries marked demoPending have no verified demo of their own and must show the placeholder.
  const pending = Object.keys(catalog.exercises).filter(id => catalog.exercises[id].demoPending).sort();
  assert.deepEqual(pending, ['cross-body-single-arm-cable-extension', 'seated-cable-external-rotation',
    'seated-smith-underhand-shoulder-press']);
  const ids = Object.keys(catalog.exercises).filter(id => !pending.includes(id)).sort();
  const demoIds = Object.keys(map).sort();
  assert.deepEqual(demoIds, ids, 'every catalog entry except the demo-pending ones has a demo');
  for (const id of pending) {
    const entry = catalog.exercises[id];
    assert.equal(entry.demo, undefined, id);
    const preview = movementFor({ ...entry, exerciseId: id }, catalog, map, new Set());
    assert.equal(preview.src, preview.fallback, id);
    assert.equal(preview.caption, 'Equipment placeholder · Demo pending.', id);
  }
  assert.equal(map['side-plank'].src, 'demos/library/side-plank.gif');
  const seen = new Map();
  for (const id of ids) {
    const src = map[id].src;
    assert.equal(catalog.exercises[id].demo, src, id + ' catalog demo path');
    assert.match(src, /^demos\/(?:illustrations|library|original)\/[\w.-]+\.gif$/, id);
    await access(new URL('../' + src, import.meta.url));
    if (seen.has(src)) assert.fail('duplicate demo file ' + src + ' used by ' + seen.get(src) + ' and ' + id);
    seen.set(src, id);
  }
});

test('sheet names with the wrong Exercise ID resolve to a matching movement demo', async () => {
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const files = new Set(Object.values(map).map(demo => demo.src));
  const date = '2026-12-04';
  const header = 'Date,Title,Order,Block ID,Block Type,Exercise,Item ID,Exercise ID,Demo';
  const card = (name, givenId = '', override = '') => {
    const csv = header + '\n' + [date, 'Arms', 3, 'curl', 'exercise', name, 'item', givenId, override].join(',');
    return blocksFor(parseTab('workouts', csv, catalog)[date], catalog)[0].items[0];
  };
  const demo = exercise => movementFor(exercise, catalog, map, files);
  const { movementExerciseId, movementSteps } = await import('../src/movement.js');

  const cases = [
    ['Incline DB curl', 'cable-curl', 'incline-dumbbell-curl'],
    ['Cross-body hammer curl', 'hammer-curl', 'cross-body-hammer-curl'],
    ['Seated DB wrist curl', '', 'seated-dumbbell-wrist-curl'],
    ['Reverse cable crossover', 'rear-delt-fly', 'reverse-cable-crossover'],
  ];
  for (const [name, givenId, expected] of cases) {
    const exercise = card(name, givenId);
    assert.equal(movementExerciseId(exercise, catalog), expected, name + ' movement id');
    assert.equal(demo(exercise).src, map[expected].src, name + ' gif');
    assert.notEqual(demo(exercise).src, givenId && map[givenId] ? map[givenId].src : demo(exercise).fallback, name + ' must not keep the wrong mapping');
  }

  const curl = card('Incline DB curl', 'cable-curl');
  assert.equal(curl.exerciseId, 'cable-curl', 'logging still uses the sheet Exercise ID when it is a catalog id');
  assert.equal(demo(card('Incline DB curl', 'cable-curl', 'https://example.org/explicit.gif')).src, 'https://example.org/explicit.gif');
  assert.equal(demo(card('Cable curl', 'cable-curl')).src, map['cable-curl'].src);
  assert.equal(demo(card('Hammer curl', 'hammer-curl')).src, map['hammer-curl'].src);
  assert.equal(demo(card('Rear delt fly', 'rear-delt-fly')).src, map['rear-delt-fly'].src);
});

test('Zottman curl uses its own demo and steps, not the standing EZ-bar curl from the sheet ID', async () => {
  const { movementExerciseId, movementSteps } = await import('../src/movement.js');
  const { coachingVideoFor, parseCoachingVideos, watchFormButton } = await import('../src/coaching-videos.js');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const files = new Set(Object.values(map).map(demo => demo.src));
  const date = '2026-12-11';
  const header = 'Date,Title,Order,Block ID,Block Type,Exercise,Item ID,Exercise ID,Demo';
  const card = (name, givenId = '') => {
    const csv = header + '\n' + [date, 'Arms', 6, 'arms', 'exercise', name, 'zottman', givenId, ''].join(',');
    return blocksFor(parseTab('workouts', csv, catalog)[date], catalog)[0].items[0];
  };

  for (const name of ['Zottman curl', 'Zoltman curl']) {
    const ex = card(name, 'standing-ez-bar-curl');
    assert.equal(ex.exerciseId, 'standing-ez-bar-curl', name + ' keeps the sheet ID for logging');
    assert.equal(movementExerciseId(ex, catalog), 'zottman-curl', name);
    assert.equal(movementFor(ex, catalog, map, files).src, 'demos/library/zottman-curl.gif', name);
    assert.notEqual(movementFor(ex, catalog, map, files).src, map['standing-ez-bar-curl'].src, name);
    const steps = movementSteps(ex, catalog);
    assert.match(steps, /palms facing up, elbows pinned at your sides/);
    assert.match(steps, /rotate your wrists so your palms face down/);
    assert.match(steps, /Lower slowly with palms down/);
    assert.match(steps, /rotate back to palms up/);
  }
  assert.equal(movementFor(card('Zottman curl'), catalog, map, files).src, 'demos/library/zottman-curl.gif');

  // The real EZ-bar curl keeps its own demo and its own steps.
  const ez = card('Standing EZ-bar curl', 'standing-ez-bar-curl');
  assert.equal(movementFor(ez, catalog, map, files).src, map['standing-ez-bar-curl'].src);
  assert.match(movementSteps(ez, catalog), /EZ bar with an underhand grip/);

  // Watch form must not fall back to the EZ-bar curl video.
  const videos = parseCoachingVideos(
    'Exercise ID,Video URL,Title,Source\nstanding-ez-bar-curl,https://www.youtube.com/shorts/d2r5TCqnR4Y,Do EZ Bar Curls Like This (IMPORTANT),ATHLEAN-X',
    catalog,
  );
  const zottman = card('Zottman curl', 'standing-ez-bar-curl');
  assert.equal(coachingVideoFor(zottman, catalog, videos), undefined);
  assert.equal(watchFormButton(zottman, catalog, videos, 0), '');
  assert.equal(coachingVideoFor(ez, catalog, videos).id, 'd2r5TCqnR4Y');
});

test('every exercise has movement steps, including both wrist curls (#79)', async () => {
  const { movementSteps } = await import('../src/movement.js');
  const { normalize } = await import('../src/model.js');
  const { readdir } = await import('node:fs/promises');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const exercises = catalog.exercises;

  // 1. Every catalog exercise stores non-empty steps and cites where they came from.
  const catalogMissing = Object.entries(exercises)
    .filter(([, entry]) => !Array.isArray(entry.steps) || !entry.steps.length ||
      entry.steps.some(step => typeof step !== 'string' || !step.trim()))
    .map(([id]) => id);
  assert.deepEqual(catalogMissing, [], 'catalog exercises without movement steps');
  const unsourced = Object.entries(exercises)
    .filter(([, entry]) => !Array.isArray(entry.stepsSource) || !entry.stepsSource.length)
    .map(([id]) => id);
  assert.deepEqual(unsourced, [], 'catalog exercises whose steps cite no source');
  for (const [key, guide] of Object.entries(catalog.movementGuides || {})) {
    assert.ok(Array.isArray(guide.steps) && guide.steps.length, 'movement guide without steps: ' + key);
    assert.ok(Array.isArray(guide.stepsSource) && guide.stepsSource.length, 'movement guide cites no source: ' + key);
  }

  // 2. Every programmed exercise, including abs finishers, renders steps in its Movement dialog.
  // "Triceps work" is a generic label in the Friday template, not a specific movement, so it has no steps.
  const genericLabels = new Set(['triceps work']);
  const programmed = new Map();
  const add = (name, exerciseId) => {
    if (name?.trim()) programmed.set(name.trim() + '|' + (exerciseId || ''), { name: name.trim(), exerciseId: exerciseId || '' });
  };
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (typeof node.name === 'string' && ('exerciseId' in node || 'sets' in node || 'reps' in node)) add(node.name, node.exerciseId);
    Object.values(node).forEach(walk);
  };
  for (const dir of ['weekly', 'workouts']) {
    const base = new URL('../data/' + dir + '/', import.meta.url);
    for (const file of await readdir(base)) if (file.endsWith('.json')) walk(JSON.parse(await readFile(new URL(file, base))));
  }
  const example = await readFile(new URL('../docs/workouts-example.csv', import.meta.url), 'utf8');
  for (const day of Object.values(parseTab('workouts', example, catalog))) walk(day);
  // Names programmed on the live TITAN Workouts tab that are not in the bundled program files.
  for (const [name, exerciseId] of [
    ['Reverse wrist curl', ''], ['Seated DB wrist curl', ''], ['Dead bug', ''], ['Reverse crunch', ''],
    ['Ab crunch machine', ''], ['Side plank', ''], ['Behind-the-body (Bayesian) cable curl', 'cable-curl'],
    ['Cable front raise', 'dumbbell-front-raise'], ['Cross-body single-arm cable extension', 'rope-tricep-pushdown'],
    ['Lying single-arm DB reverse fly', 'rear-delt-fly'], ['Seated cable external rotation', 'face-pull'],
    ['Seated Smith underhand shoulder press', 'seated-barbell-shoulder-press'],
    ['Smith wide-grip bent-over row', 'barbell-row'], ['Zottman curl', 'standing-ez-bar-curl'],
  ]) add(name, exerciseId);
  assert.ok(programmed.size > 25, 'programmed exercises were collected');

  const empty = [];
  for (const ex of programmed.values()) {
    if (genericLabels.has(normalize(ex.name))) continue;
    if (!movementSteps(ex, catalog).includes('<li>')) empty.push(ex.name + (ex.exerciseId ? ' (' + ex.exerciseId + ')' : ''));
  }
  assert.deepEqual(empty, [], 'programmed exercises whose Movement dialog shows no steps');

  // 3. Wrist curls: palms-up and reverse (palms-down) both show their own steps.
  const seated = movementSteps({ name: 'Seated DB wrist curl', exerciseId: '' }, catalog);
  assert.match(seated, /forearms on your thighs, palms facing up, wrists hanging past/);
  assert.match(seated, /extending your wrists/);
  assert.match(seated, /flexing only your wrists, keeping your forearms still/);
  const reverse = movementSteps({ name: 'Reverse wrist curl', exerciseId: '' }, catalog);
  assert.match(reverse, /palms facing down/);
  assert.match(reverse, /wrists hanging past the edge/);
  assert.match(reverse, /raising your knuckles/);
  assert.match(reverse, /forearms still/);

  // 4. A lift whose sheet ID points at a different movement never borrows that movement's steps.
  const cableFront = movementSteps({ name: 'Cable front raise', exerciseId: 'dumbbell-front-raise' }, catalog);
  assert.match(cableFront, /low dual cables/);
  assert.doesNotMatch(cableFront, /dumbbell in each hand/);
});

test('reverse wrist curl and uncataloged abs finishers have their own Free Exercise DB demos', async () => {
  const { movementExerciseId, movementSteps } = await import('../src/movement.js');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const files = new Set(Object.values(map).map(demo => demo.src));
  for (const [name, id] of [['Reverse wrist curl', 'reverse-wrist-curl'], ['Dead bug', 'dead-bug'],
    ['Reverse crunch', 'reverse-crunch'], ['Ab crunch machine', 'ab-crunch-machine']]) {
    const ex = { name, exerciseId: '' };
    assert.equal(movementExerciseId(ex, catalog), id, name);
    assert.equal(movementFor(ex, catalog, map, files).src, 'demos/library/' + id + '.gif', name);
    await readFile(new URL('../demos/library/' + id + '.gif', import.meta.url));
  }
  // The palms-up wrist curl keeps its own demo.
  assert.equal(movementFor({ name: 'Seated DB wrist curl', exerciseId: '' }, catalog, map, files).src,
    'demos/library/seated-dumbbell-wrist-curl.gif');
});

test('no programmed exercise shows another lift\'s movement demo or Watch form video', async () => {
  const { movementExerciseId, movementSteps } = await import('../src/movement.js');
  const { lookup, normalize } = await import('../src/model.js');
  const { coachingVideoFor, parseCoachingVideos } = await import('../src/coaching-videos.js');
  const { readdir } = await import('node:fs/promises');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const files = new Set(Object.values(map).map(demo => demo.src));
  const exercises = catalog.exercises;

  const programmed = new Map();
  const add = (name, exerciseId, laterality) => {
    if (name?.trim()) programmed.set(name.trim() + '|' + (exerciseId || ''), { name: name.trim(), exerciseId: exerciseId || '', laterality });
  };
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (typeof node.name === 'string' && ('exerciseId' in node || 'sets' in node || 'reps' in node)) add(node.name, node.exerciseId, node.laterality);
    Object.values(node).forEach(walk);
  };
  for (const dir of ['weekly', 'workouts']) {
    const base = new URL('../data/' + dir + '/', import.meta.url);
    for (const file of await readdir(base)) if (file.endsWith('.json')) walk(JSON.parse(await readFile(new URL(file, base))));
  }
  const example = await readFile(new URL('../docs/workouts-example.csv', import.meta.url), 'utf8');
  for (const day of Object.values(parseTab('workouts', example, catalog))) walk(day);
  // Names programmed on the live TITAN Workouts tab, with the Exercise ID the sheet gives them.
  const live = [
    ['Behind-the-body (Bayesian) cable curl', 'cable-curl', 'unilateral'],
    ['Cable front raise', 'dumbbell-front-raise', 'bilateral'],
    ['Cross-body single-arm cable extension', 'rope-tricep-pushdown', 'unilateral'],
    ['Lying single-arm DB reverse fly', 'rear-delt-fly', 'unilateral'],
    ['Seated cable external rotation', 'face-pull', 'bilateral'],
    ['Seated Smith underhand shoulder press', 'seated-barbell-shoulder-press', 'bilateral'],
    ['Smith wide-grip bent-over row', 'barbell-row', 'bilateral'],
    ['Side plank', '', 'unilateral'],
    ['Reverse wrist curl', '', 'bilateral'],
    ['Zottman curl', 'standing-ez-bar-curl', 'bilateral'],
  ];
  for (const [name, exerciseId, laterality] of live) add(name, exerciseId, laterality);

  // Coaching Videos rows for every catalog entry, so a fallback to another lift's video is visible.
  const videos = parseCoachingVideos(
    'Exercise ID,Video URL,Title,Source\n' + Object.keys(exercises)
      .map((id, i) => `${id},https://www.youtube.com/watch?v=${String(i).padStart(8, '0')}abc,${id},test`).join('\n'),
    catalog,
  );

  const wrong = [];
  for (const ex of programmed.values()) {
    const named = lookup({ name: ex.name }, catalog).id;
    const shown = movementExerciseId(ex, catalog);
    const demo = movementFor(ex, catalog, map, files);
    const placeholder = demo.src === demo.fallback;
    if (Object.hasOwn(exercises, named)) {
      // The name is its own catalog exercise: show that demo, or the placeholder if it has none.
      if (shown !== named) wrong.push(`${ex.name}: shows ${shown}, expected ${named}`);
      else if (exercises[named].demoPending ? !placeholder : placeholder) wrong.push(`${ex.name}: demo ${demo.src}`);
    } else if (ex.exerciseId && Object.hasOwn(exercises, ex.exerciseId)) {
      // Not cataloged by name: the sheet ID's demo is only acceptable if it is the same movement,
      // which needs an alias or lookup entry. Otherwise the demo must be hidden.
      if (!placeholder) wrong.push(`${ex.name}: uncataloged name shows ${shown} (${demo.src})`);
    }
    const video = coachingVideoFor(ex, catalog, videos);
    if (video && !(Object.hasOwn(exercises, named) && video.title === named) &&
        !(!Object.hasOwn(exercises, named) && placeholder && video.title === shown))
      wrong.push(`${ex.name}: Watch form plays ${video.title}`);
  }
  assert.deepEqual(wrong, [], 'programmed exercises showing another lift\'s demo or video');

  // Each of the eight lifts: its own verified demo, or hidden.
  const expected = {
    'Behind-the-body (Bayesian) cable curl|cable-curl': 'demos/library/bayesian-cable-curl.gif',
    'Cable front raise|dumbbell-front-raise': 'demos/library/cable-front-raise.gif',
    'Lying single-arm DB reverse fly|rear-delt-fly': 'demos/library/lying-single-arm-db-reverse-fly.gif',
    'Smith wide-grip bent-over row|barbell-row': 'demos/library/smith-wide-grip-bent-over-row.gif',
    'Side plank|': 'demos/library/side-plank.gif',
    'Cross-body single-arm cable extension|rope-tricep-pushdown': null,
    'Seated cable external rotation|face-pull': null,
    'Seated Smith underhand shoulder press|seated-barbell-shoulder-press': null,
  };
  for (const [key, src] of Object.entries(expected)) {
    const ex = programmed.get(key);
    const demo = movementFor(ex, catalog, map, files);
    if (src) assert.equal(demo.src, src, ex.name);
    else {
      assert.equal(demo.src, demo.fallback, ex.name + ' is hidden');
      assert.equal(demo.caption, 'Equipment placeholder · Demo pending.', ex.name);
    }
    assert.match(movementSteps(ex, catalog), /<li>/, ex.name + ' keeps its steps');
  }
  // The lifts that lent their IDs keep their own demos.
  for (const [name, id] of [['Cable curl', 'cable-curl'], ['Dumbbell front raise', 'dumbbell-front-raise'],
    ['Rope tricep pushdown', 'rope-tricep-pushdown'], ['Seated rear delt fly (2 grips)', 'rear-delt-fly'],
    ['Face pull', 'face-pull'], ['Seated barbell shoulder press', 'seated-barbell-shoulder-press'], ['Barbell row', 'barbell-row']]) {
    assert.equal(movementFor({ name, exerciseId: id }, catalog, map, files).src, map[id].src, name);
  }
});
