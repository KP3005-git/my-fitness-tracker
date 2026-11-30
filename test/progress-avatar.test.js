import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarStages, avatarSummary, progressAvatar, selectAvatarStage } from '../src/progress-avatar.js';
import { loadAvatarSheets } from '../src/avatar-sheet.js';

test('portrait stages start at 0, 25, 41, 61 and 80 with smooth progress between them', () => {
  const expected = ['lean', 'lean-built', 'built', 'built-king', 'king'];
  const thresholds = [0, 25, 41, 61, 80];
  assert.equal(avatarStages.length, expected.length);
  for (const [index, name] of expected.entries()) {
    const threshold = thresholds[index];
    const {current, next, blend} = selectAvatarStage(threshold);
    assert.equal(current.image, 'assets/avatar/stage-' + name + '.webp');
    assert.equal(next, avatarStages[index + 1]);
    assert.equal(blend, 0);
    if (index > 0) assert.equal(selectAvatarStage(threshold - 0.01).current, avatarStages[index - 1]);
  }
  assert.deepEqual(selectAvatarStage(46), {current:avatarStages[2], next:avatarStages[3], blend:0.25});
  assert.equal(selectAvatarStage(100).current, avatarStages[4]);
});

test('Avatar uses twice the Strength weight of Body and shows the BMI hint when waist is missing', () => {
  const date = '2026-11-26';
  const history = [{date, exerciseId:'bench-press', weightLb:112.5, reps:[10]}];
  const standards = [{exerciseId:'bench-press', tiers:[50, 100, 150, 200, 250], weight:1}];
  const config = {bodyweightLb:25 * 74 ** 2 / 703};
  const display = progressAvatar(history, date, undefined, {standards, config});
  assert.match(display, /Strength · 50/);
  assert.match(display, /Body · 100/);
  assert.match(display, /Portrait stage <strong>Built King<\/strong>/);
  assert.match(display, /30% toward King/);
  assert.match(display, /Add waist for accuracy/);
  assert.match(avatarSummary(history, date, undefined, {standards, config}), /Add waist for accuracy/);
  assert.match(progressAvatar([{...history[0], weightLb:1000}], date, undefined, {standards, config}),
    /Final portrait stage reached/);
});

test('custom stage sets still support portrait blending', () => {
  const [lean, , built, , king] = avatarStages;
  const final = {...king, minimum:95};
  const middle = {...built, minimum:7};
  assert.deepEqual(selectAvatarStage(51, [lean, middle, final]), {current:middle, next:final, blend:0.5});
  assert.deepEqual(selectAvatarStage(50, [lean]), {current:lean, next:undefined, blend:0});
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
  assert.match(view, /Portrait stage <strong>King<\/strong>/);
  assert.match(view, /The Avatar sheet locks the portrait to this stage/);
  assert.match(view, /&lt;strong&gt;Coach note&lt;\/strong&gt;/);
  assert.doesNotMatch(view, /training-portrait-next|stale|% toward|Add waist/);
  assert.match(display('2026-12-20'), /Portrait stage <strong>Lean<\/strong>/);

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
