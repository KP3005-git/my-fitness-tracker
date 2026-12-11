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

test('catalog demos are unique, with a placeholder for the unverified side plank', async () => {
  const { readFile } = await import('node:fs/promises');
  const { access } = await import('node:fs/promises');
  const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
  const map = JSON.parse(await readFile(new URL('../data/demos.json', import.meta.url)));
  const ids = Object.keys(catalog.exercises).filter(id => id !== 'side-plank').sort();
  const demoIds = Object.keys(map).sort();
  assert.deepEqual(demoIds, ids, 'only side plank may be omitted from demos.json');
  const { demo, ...sidePlank } = catalog.exercises['side-plank'];
  assert.equal(demo, undefined);
  const preview = movementFor({ ...sidePlank, exerciseId: sidePlank.id }, catalog, map, new Set());
  assert.equal(preview.src, preview.fallback);
  assert.equal(preview.caption, 'Equipment placeholder · Demo pending.');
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
  const { movementExerciseId } = await import('../src/movement.js');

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

  // The real EZ-bar curl keeps its own demo, and lifts without steps show none.
  const ez = card('Standing EZ-bar curl', 'standing-ez-bar-curl');
  assert.equal(movementFor(ez, catalog, map, files).src, map['standing-ez-bar-curl'].src);
  assert.equal(movementSteps(ez, catalog), '');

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
