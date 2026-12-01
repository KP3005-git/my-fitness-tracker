import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarStages, avatarSummary, progressAvatar, selectAvatarStage } from '../src/progress-avatar.js';
import { loadAvatarSheets } from '../src/avatar-sheet.js';
import { STRENGTH_TIERS, tierFor, nextTier } from '../src/training-stats.js';

const expectedStages = [
  ['rookie', 'Rookie', 0],
  ['lean', 'Lean', 10],
  ['lean-built', 'Lean-Built', 20],
  ['athletic', 'Athletic', 30],
  ['built', 'Built', 40],
  ['strong', 'Strong', 50],
  ['shredded', 'Shredded', 60],
  ['built-king', 'Built-King', 70],
  ['king', 'King', 80],
  ['titan', 'Titan', 90],
];

test('ten portrait bands use inclusive minima and preserve fractional progress', () => {
  assert.equal(avatarStages.length, expectedStages.length);
  for (const [index, [id, label, threshold]] of expectedStages.entries()) {
    const {current, next, blend} = selectAvatarStage(threshold);
    assert.deepEqual(current, {id, label, minimum:threshold, image:`assets/avatar/stage-${id}.webp`});
    assert.equal(next, avatarStages[index + 1]);
    assert.equal(blend, 0);
    if (index > 0) assert.equal(selectAvatarStage(threshold - 0.01).current, avatarStages[index - 1]);
  }
  const {current, next, blend} = selectAvatarStage(45.7);
  assert.equal(current.id, 'built');
  assert.equal(next.id, 'strong');
  assert.ok(Math.abs(blend - 0.57) < 1e-12);
  assert.equal(selectAvatarStage(100).current.id, 'titan');
});

test('Avatar uses twice the Strength weight of Body and shows the BMI hint when waist is missing', () => {
  const date = '2026-11-26';
  const history = [{date, exerciseId:'barbell-incline-bench', weightLb:112.5, reps:[10]}];
  const standards = [{exerciseId:'barbell-incline-bench', tiers:[50, 100, 150, 200, 250], weight:1}];
  const config = {bodyweightLb:25 * 74 ** 2 / 703};
  const display = progressAvatar(history, date, undefined, {standards, config});
  assert.match(display, /Strength · 50/);
  assert.match(display, /Body · 100/);
  assert.match(display, /Stage 7\/10, <strong>Shredded<\/strong>/);
  assert.match(display, /67% toward Built-King/);
  assert.match(display, /Add waist for accuracy/);
  const summary = avatarSummary(history, date, undefined, {standards, config});
  assert.match(summary, /Stage 7\/10, Shredded · 67% toward Built-King/);
  assert.match(summary, /Add waist for accuracy/);
  assert.match(progressAvatar([{...history[0], weightLb:1000}], date, undefined, {standards, config}),
    /Final portrait stage reached/);
});

test('a computed mid-band stage shows one portrait and progress toward the next stage', () => {
  const date = '2026-11-30';
  // 78.5 lb estimated 1RM gives 18.55 Strength. A Body score of 100 gives a stage score of 45.7.
  const history = [{date, exerciseId:'barbell-incline-bench', weightLb:58.875, reps:[10]}];
  const options = {
    config:{heightIn:74, waistIn:33},
    standards:[{exerciseId:'barbell-incline-bench', tiers:[50, 100, 150, 200, 250], weight:1}],
  };
  const display = progressAvatar(history, date, undefined, options);
  assert.match(display, /Stage 5\/10, <strong>Built<\/strong>/);
  assert.match(display, /src="\.\/assets\/avatar\/stage-built\.webp"/);
  assert.doesNotMatch(display, /training-portrait-next/);
  assert.equal([...display.matchAll(/<img\b/g)].length, 1);
  const progress = display.match(/57% toward Strong\s*<progress value="([^"]+)" max="1">/);
  assert.ok(progress);
  assert.ok(Math.abs(Number(progress[1]) - 0.57) < 1e-12);
  assert.match(avatarSummary(history, date, undefined, options), /Stage 5\/10, Built · 57% toward Strong/);
});

test('Avatar Strength shows the score and tier, eight proportional segments and the next-tier hint', () => {
  const date = '2026-11-30';
  const exerciseId = 'barbell-incline-bench';
  const standards = [{exerciseId, tiers:[50, 100, 150, 200, 250], weight:1}];
  const show = weightLb => progressAvatar([{date, exerciseId, weightLb, reps:[10]}], date, undefined, {standards});
  const score = 39;
  const current = tierFor(score);
  const next = nextTier(score);
  const display = show(96);
  assert.ok(display.includes('Strength · ' + score + ' · ' + current.label));
  assert.ok(display.includes('>' + (next.minimum - score) + ' to ' + next.label + '</span>'));
  const segments = [...display.matchAll(/class="training-strength-segment( is-current)?" style="--tier-width:(\d+)%;--tier-fill:([\d.]+)%"/g)];
  assert.equal(segments.length, STRENGTH_TIERS.length);
  for (const [index, tier] of STRENGTH_TIERS.entries()) {
    const width = (STRENGTH_TIERS[index + 1]?.minimum ?? 100) - tier.minimum;
    const [, active, segmentWidth, fill] = segments[index];
    assert.equal(Number(segmentWidth), width);
    assert.equal(Boolean(active), tier === current);
    assert.equal(Number(fill), Math.min(1, Math.max(0, (score - tier.minimum) / width)) * 100);
  }
  const elite = show(250);
  const top = STRENGTH_TIERS.at(-1).label;
  assert.ok(elite.includes('Strength · 100 · ' + top));
  assert.ok(elite.includes('>' + top + ' is the top tier.</span>'));
  assert.doesNotMatch(elite, /training-strength-hint">\d+ to /);
});

test('custom stage sets still report next-stage progress', () => {
  const [first] = avatarStages;
  const middle = {id:'custom-middle', minimum:7, image:'middle.webp'};
  const final = {id:'custom-final', minimum:95, image:'final.webp'};
  assert.deepEqual(selectAvatarStage(51, [first, middle, final]), {current:middle, next:final, blend:0.5});
  assert.deepEqual(selectAvatarStage(50, [first]), {current:first, next:undefined, blend:0});
  const display = progressAvatar([], '2026-11-26', [first, middle, final]);
  assert.match(display, /Stage 2\/3, <strong>Custom Middle<\/strong>/);
  assert.match(display, /toward Custom Final/);
});

test('sheet data is read by name and cached, with Notes and Stage retained independently of scores', async t => {
  const csv = {
    'Avatar': [
      'Date,Strength,Size,Level,XP,Bodyweight lb,Notes,Stage',
      '2026-11-25,26,12,3,52,300,,built',
      '2026-11-26,32,61,14,50,300,,built',
      '2026-11-26,101,,0,,300,<strong>Coach note</strong>,king',
      '2026-12-20,100,100,20,99,300,,lean',
    ].join('\n'),
    'Avatar Config': 'Key,Value\nstaleDays,4\nbodyweightLb,190\nheightIn,74\nwaistIn,36\nstageStrengthWeight,3\nunknown,123',
    'Avatar Standards': [
      'Exercise ID,Name,Kind,Beginner,Novice,Intermediate,Advanced,Elite,Weight,In Strength',
      'bench-press,Bench,barbell,100,150,200,250,300,1,Y',
      'hack-squat,Hack squat,barbell,100,150,200,250,300,1,Y',
      'leg-press,Leg press,machine,100,150,200,250,300,1,Y',
    ].join('\n'),
  };
  const requested = [];
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const connection = {onLine:true};
  Object.defineProperty(globalThis, 'navigator', {configurable:true, value:connection});
  t.after(() => Object.defineProperty(globalThis, 'navigator', navigatorDescriptor));
  const request = t.mock.method(globalThis, 'fetch', async url => {
    const params = new URL(url).searchParams;
    const name = params.get('sheet');
    assert.equal(params.has('gid'), false);
    assert.equal(params.get('tqx'), 'out:csv');
    assert.ok(Object.hasOwn(csv, name));
    requested.push(name);
    return new Response(csv[name]);
  });
  const feeds = await loadAvatarSheets();
  assert.deepEqual(requested.sort(), ['Avatar', 'Avatar Config', 'Avatar Standards']);
  assert.deepEqual(feeds.config, {bodyweightLb:190, heightIn:74, waistIn:36});
  assert.equal(feeds.standards[1].weight, 0);
  assert.equal(feeds.standards[2].weight, 1);
  const history = [{date:'2026-12-01', exerciseId:'bench-press', weightLb:165, reps:[8]}];
  const display = (date, data = feeds) => progressAvatar(history, date, undefined, data);
  const view = display('2026-12-15');
  assert.match(view, /Strength · 55/);
  assert.match(view, /Body · 76/);
  assert.match(view, /Level 1<\/span>/);
  assert.match(view, /XP to next level · 100 \/ 500/);
  assert.match(view, /Stage 9\/10, <strong>King<\/strong>/);
  assert.match(view, /The Avatar sheet locks the portrait to this stage/);
  assert.match(view, /&lt;strong&gt;Coach note&lt;\/strong&gt;/);
  assert.doesNotMatch(view, /stale|% toward|max="1"|Add waist/);
  assert.match(display('2026-12-20'), /Stage 2\/10, <strong>Lean<\/strong>/);

  connection.onLine = false;
  assert.deepEqual(await loadAvatarSheets(), feeds);
  assert.equal(request.mock.callCount(), 3);

  connection.onLine = true;
  request.mock.mockImplementation(async url => {
    const name = new URL(url).searchParams.get('sheet');
    if (name === 'Avatar') return new Response('Date,Notes,Stage\n2026-12-10,Unlocked,');
    if (name === 'Avatar Config') return new Response('Key,Value\nwaistIn,');
    return new Response('<html>Wrong tab</html>');
  });
  const missing = await loadAvatarSheets();
  assert.deepEqual(missing, {rows:[{date:'2026-12-10', notes:'Unlocked', stage:''}], config:{}, standards:null});
  assert.match(display('2026-12-15', missing), /Strength uses a default bodyweight of 210 lb/);
  assert.match(display('2026-12-15', missing), /Add waist for accuracy/);
  assert.doesNotMatch(display('2026-12-15', missing), /locks the portrait/);
});

test('sheet Stage accepts all ten IDs with mixed casing and spaces and ignores unknown or blank IDs', async t => {
  const date = '2026-11-30';
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable:true, value:{onLine:true}});
  t.after(() => Object.defineProperty(globalThis, 'navigator', navigatorDescriptor));
  let stageCell = '';
  t.mock.method(globalThis, 'fetch', async url => {
    const name = new URL(url).searchParams.get('sheet');
    return name === 'Avatar'
      ? new Response(`Date,Notes,Stage\n${date},,${stageCell}`)
      : new Response(null, {status:404});
  });
  for (const [index, [id, label]] of expectedStages.entries()) {
    stageCell = `"  ${id[0]}${id.slice(1).toUpperCase()}  "`;
    const feeds = await loadAvatarSheets();
    const display = progressAvatar([], date, undefined, feeds);
    assert.ok(display.includes(`Stage ${index + 1}/10, <strong>${label}</strong>`), id);
    assert.ok(display.includes(`src="./assets/avatar/stage-${id}.webp"`), id);
    assert.match(display, /The Avatar sheet locks the portrait/);
    assert.doesNotMatch(display, /% toward|max="1"/);
    assert.ok(avatarSummary([], date, undefined, feeds).includes(`Stage ${index + 1}/10, ${label}</small>`));
  }
  const computed = progressAvatar([], date);
  assert.match(computed, /% toward/);
  for (const cell of ['unknown', '""', '"   "']) {
    stageCell = cell;
    assert.equal(progressAvatar([], date, undefined, await loadAvatarSheets()), computed);
  }
});
