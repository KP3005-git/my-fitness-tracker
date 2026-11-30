import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarStages, progressAvatar, selectAvatarStage } from '../src/progress-avatar.js';
import { loadAvatarSheets } from '../src/avatar-sheet.js';

test('five default portraits start at the configured progress thresholds', () => {
  const expected = ['lean', 'lean-built', 'built', 'built-king', 'king'];
  assert.equal(avatarStages.length, expected.length);

  for (const [index, name] of expected.entries()) {
    const { current, next, blend } = selectAvatarStage(index * 20);
    assert.equal(current.image, 'assets/avatar/stage-' + name + '.webp');
    assert.equal(next, avatarStages[index + 1]);
    assert.equal(blend, 0);
  }

  assert.deepEqual(selectAvatarStage(45), {
    current: avatarStages[2], next: avatarStages[3], blend: 0.25,
  });
  assert.ok(selectAvatarStage(59.9).blend > 0.99);
  assert.equal(selectAvatarStage(100).current, avatarStages[4]);
});

test('Avatar shows progress between portrait stages from the weighted Strength and Size blend', () => {
  const date = '2026-11-26';
  const row = {date, strength:29, size:61, level:10, xp:50};
  const display = (config, scores = row) => progressAvatar([], date, undefined, {rows:[scores], config});
  const defaultPortrait = display();
  assert.match(defaultPortrait, /stage-built\.webp/);
  assert.match(defaultPortrait, /stage-built-king\.webp[^>]*opacity:0\.25"/);
  assert.match(defaultPortrait, /Strength · 29<progress value="29"/);
  assert.match(defaultPortrait, /Size · 61<progress value="61"/);
  assert.match(defaultPortrait, /Level 10/);
  assert.match(defaultPortrait, /XP to next level · 50<progress value="50"/);
  assert.match(defaultPortrait, /Portrait stage <strong>Built<\/strong>/);
  assert.match(defaultPortrait, /25% toward Built King/);

  const config = {stageStrengthWeight: 3, stageSizeWeight: 1};
  assert.match(display(config), /stage-lean-built\.webp/);
  assert.match(display(config), /stage-built\.webp[^>]*opacity:0\.85"/);
  assert.match(display(config), /85% toward Built/);
  assert.equal(display({stageStrengthWeight: -1, stageSizeWeight: Infinity}), defaultPortrait);
  assert.equal(display({stageStrengthWeight: 0, stageSizeWeight: 0}), defaultPortrait);

  const finalPortrait = display(undefined, {...row, strength: 80, size: 90});
  assert.match(finalPortrait, /stage-king\.webp/);
  assert.match(finalPortrait, /Final portrait stage reached/);
  assert.doesNotMatch(finalPortrait, /% toward/);
});

test('blending also works with the three original portraits and custom thresholds', () => {
  const [lean, , built, , king] = avatarStages;
  const fallback = [lean, built, king];
  assert.deepEqual(selectAvatarStage(30, fallback), { current: lean, next: built, blend: 0.75 });
  assert.deepEqual(selectAvatarStage(60, fallback), { current: built, next: king, blend: 0.5 });
  assert.deepEqual(selectAvatarStage(80, fallback), { current: king, next: undefined, blend: 0 });

  const final = { ...king, minSize: 95 };
  assert.deepEqual(selectAvatarStage(51, [lean, { ...built, minSize: 7 }, final]), {
    current: { ...built, minSize: 7 }, next: final, blend: 0.5,
  });
  assert.deepEqual(selectAvatarStage(50, [lean]), { current: lean, next: undefined, blend: 0 });
});

test('sheet data is read by name, cached, and used as written until stale', async t => {
  const avatar = [
    'Date,Strength,Size,Level,XP,Bodyweight lb,Age,Notes,Stage,Source',
    '2026-11-26,32,61,14,50,210,26,,built,titan',
    '2026-12-02,100,100,20,99,210,26,,lean,titan',
    '2026-11-25,26,12,3,52,210,26,,,titan',
    '2026-11-26,42.6,45,17,73.5,210,26,<strong>Level reset</strong>,king,titan',
    '2026-11-28,101,0,1,0,210,26,,,titan',
  ].join('\n');
  const csv = {
    'Avatar': avatar,
    'Avatar Config': 'Key,Value,Notes\nstaleDays,4,\nbodyweightLb,190,\nstageStrengthWeight,3,\nstageSizeWeight,1,\nunknown,123,',
    'Avatar Standards': [
      'Exercise ID,Name,Kind,Beginner,Novice,Intermediate,Advanced,Elite,Weight,In Strength,Notes',
      'bench-press,Bench,barbell,100,150,200,250,300,1,Y,',
      'hack-squat,Hack squat,barbell,100,150,200,250,300,1,Y,',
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
  assert.deepEqual(feeds.config, {staleDays:4, bodyweightLb:190, stageStrengthWeight:3, stageSizeWeight:1});
  assert.equal(feeds.standards[1].weight, 0);
  const history = [{date:'2026-10-01', exerciseId:'bench-press', weightLb:165, reps:[8]}];
  const display = (date, data = feeds, entries = history) => progressAvatar(entries, date, undefined, data);
  const fresh = display('2026-11-30');
  assert.match(fresh, /Strength · 43<progress value="42.6"/);
  assert.match(fresh, /Size · 45/);
  assert.match(fresh, /Level 17/);
  assert.match(fresh, /XP to next level · 74<progress value="73.5"/);
  assert.match(fresh, /stage-king\.webp/);
  assert.match(fresh, /Portrait stage <strong>King<\/strong>/);
  assert.match(fresh, /The Avatar sheet locks the portrait to this stage/);
  assert.match(fresh, /&lt;strong&gt;Level reset&lt;\/strong&gt;/);
  assert.doesNotMatch(fresh, /training-portrait-next|stale|% toward/);
  assert.equal(display('2026-11-29'), fresh);

  const stale = display('2026-12-01');
  assert.match(stale, /Sheet score is stale/);
  assert.doesNotMatch(stale, /stage-king\.webp|Level 17|Level reset/);
  assert.match(stale, /Strength · 40/);
  assert.match(display('2026-12-01', feeds, []), /Sheet score is stale/);

  connection.onLine = false;
  assert.deepEqual(await loadAvatarSheets(), feeds);
  assert.equal(request.mock.callCount(), 3);

  connection.onLine = true;
  request.mock.mockImplementation(async url => {
    const name = new URL(url).searchParams.get('sheet');
    if (name === 'Avatar') return new Response(avatar.split('\n')[0]);
    if (name === 'Avatar Config') return new Response(null, {status:404});
    return new Response('<html>Wrong tab</html>');
  });
  const missing = await loadAvatarSheets();
  assert.deepEqual(missing, {rows:[], config:null, standards:null});
  assert.equal(display('2026-10-01', missing), progressAvatar(history, '2026-10-01'));
  assert.match(display('2026-10-01', missing), /Strength · 30/);
  assert.match(display('2026-10-01', missing), /Strength uses a default bodyweight of 210 lb/);
  assert.match(display('2026-10-01', {...missing, deviceBodyweightLb:190}), /Strength · 40/);
  assert.match(display('2026-10-01', {...missing, config:{bodyweightLb:210}, deviceBodyweightLb:190}), /Strength · 30/);
  assert.match(display('2026-10-01', missing, []), /Log your first set/);
});
