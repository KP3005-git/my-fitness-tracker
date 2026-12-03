import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { statChangesKey } from '../src/stat-changes.js';
import { tierFor } from '../src/training-stats.js';

test('the Avatar hash opens the profile and History links to it with a compact summary', {timeout: 3000}, async t => {
  const elements = new Map(['#nav', '#page', '#banners', '#dialog', '#availability', '.dock-toggle'].map(selector =>
    [selector, Object.assign(new EventTarget(), {innerHTML: '', setAttribute() {}})]));
  const location = {hash: '#avatar'};
  const window = Object.assign(new EventTarget(), {scrollTo() {}});
  const document = Object.assign(new EventTarget(), {
    baseURI: 'http://tracker.test/',
    documentElement: {classList: {toggle() {}, remove() {}}},
    querySelector: selector => elements.get(selector),
  });
  let onRender;
  const nextRender = () => new Promise(resolve => { onRender = resolve; });
  Object.defineProperty(document, 'title', {
    set(title) { this.pageTitle = title; onRender(); },
  });
  const storage = new Map();

  for (const [key, value] of Object.entries({
    location, window, document, scrollY: 0, navigator: {onLine: true},
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)},
    BroadcastChannel: undefined, matchMedia: () => new EventTarget(),
    requestAnimationFrame: callback => callback(),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'setInterval', () => {});
  t.mock.timers.enable({apis:['Date'], now:new Date('2026-12-01T12:00:00Z')});
  let waist = '36';
  let log = '2026-12-01,Chest,Bench press,165,,1,8,,,';
  let stage = '';
  const catalog = await readFile(new URL('../data/exercises.json', import.meta.url), 'utf8');
  t.mock.method(globalThis, 'fetch', async url => {
    const {pathname, searchParams:params} = new URL(url);
    if (pathname === '/data/exercises.json') return new Response(catalog);
    switch (params.get('sheet') || params.get('gid')) {
      case 'Avatar':
        return new Response('Date,Notes,Stage\n2026-11-26,,' + stage);
      case 'Avatar Config':
        return new Response('Key,Value\nbodyweightLb,210\nheightIn,74\nwaistIn,' + waist);
      case '1048944897':
        return new Response('Date,Day,Exercise,Weight,Weight Note,Sets,Reps (per set),Hit Top of Range?,PR?,Notes,Set ID\n' +
          '2026-11-30,Chest,Bench press,165,,1,8,,,\n' + log);
      case '261126':
        return new Response('Date,Order,Exercise,Block ID,Block Type,Abs\n' +
          '2026-12-01,1,Bench press,bench,exercise,"{""items"":[{""exerciseId"":""hanging-knee-raise"",""name"":""Knee raises"",""reps"":""10–15""},{""name"":""Plank"",""reps"":""30 sec""}]}"');
      default:
        return new Response(null, {status:404});
    }
  });

  const opened = nextRender();
  await import('../src/app.js');
  await opened;
  const nav = elements.get('#nav');
  const page = elements.get('#page');
  assert.equal(document.pageTitle, 'Avatar · My Fitness Tracker');
  assert.match(nav.innerHTML, /href="#avatar" aria-current="page"/);
  assert.match(page.innerHTML, /stage-strong\.webp/);
  assert.ok(page.innerHTML.includes('Strength · 49 · ' + tierFor(49).label));
  assert.match(page.innerHTML, /XP to next level · 100 \/ 500/);
  assert.match(page.innerHTML, /<progress aria-label="XP toward next level" value="100" max="500">/);
  assert.match(page.innerHTML, /Streak 1\.0x/);
  assert.doesNotMatch(page.innerHTML, /stat-change|Add waist/);

  location.hash = '#history';
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(document.pageTitle, 'History · My Fitness Tracker');
  assert.match(page.innerHTML, /<a class="panel training-summary" href="#avatar">/);
  assert.match(page.innerHTML, /Level 1<\/span>/);
  assert.match(page.innerHTML, /Strength 49 · Body 76/);
  assert.match(page.innerHTML, /XP 100 \/ 500/);
  assert.match(page.innerHTML, /<progress aria-label="XP toward next level" value="100" max="500">/);
  assert.match(page.innerHTML, /Streak 1\.0x/);
  assert.doesNotMatch(page.innerHTML, /training-portrait|training-profile/);

  const refresh = async () => {
    const rendered = nextRender();
    window.dispatchEvent(new Event('online'));
    await rendered;
  };
  waist = '';
  const absLog = (name, note, reps, key) =>
    '2026-12-01,Chest,' + name + ',,' + note + ',1,' + reps + ',,,,"' +
    ('titan:' + JSON.stringify(['2026-12-01', key, 1])).replaceAll('"', '""') + '"';
  log = '2026-12-01,Chest,Bench press,175,,1,8,,,\n' +
    absLog('Plank', 'seconds', 30, 'abs:plank') + '\n' +
    absLog('Knee raises', '', 12, 'abs:hanging-knee-raise');
  await refresh();
  assert.match(page.innerHTML, /Strength 53 <span[^>]*aria-label="up 4"/);
  assert.match(page.innerHTML, /Body 100 <span[^>]*aria-label="up 24"/);
  assert.match(page.innerHTML, /XP 175 <span[^>]*aria-label="up 75"/);
  assert.match(page.innerHTML, /Add waist for accuracy/);
  const snapshot = JSON.parse(storage.get(statChangesKey));
  assert.deepEqual(snapshot['avatar.strength'], {value:53, delta:4});
  assert.deepEqual(snapshot['avatar.body'], {value:100, delta:24});
  assert.deepEqual(snapshot['avatar.totalXP'], {value:175, delta:75});

  location.hash = '#avatar';
  window.dispatchEvent(new Event('hashchange'));
  assert.match(page.innerHTML, /Strength · 53 <span[^>]*aria-label="up 4"/);
  assert.ok(page.innerHTML.includes(' · ' + tierFor(53).label + '</span>'));
  assert.match(page.innerHTML, /<progress aria-label="XP toward next level" value="175" max="500">/);
  assert.match(page.innerHTML, /Add waist for accuracy/);

  stage = 'built';
  await refresh();
  assert.match(page.innerHTML, /locks the portrait/);
  assert.doesNotMatch(page.innerHTML, /% toward/);

  location.hash = '#today';
  window.dispatchEvent(new Event('hashchange'));
  const finisher = page.innerHTML.indexOf('<h2>Abs finisher</h2>');
  assert.ok(finisher > page.innerHTML.indexOf('aria-label="Bench press set 1 reps"'));
  const abs = page.innerHTML.slice(finisher);
  assert.equal([...abs.matchAll(/aria-label="Knee raises set \d+ reps"/g)].length, 3);
  assert.equal([...abs.matchAll(/aria-label="Plank set \d+ seconds"/g)].length, 3);
  assert.match(abs, /<span>Sec<\/span>/);
  assert.match(abs, /data-check="absDone"/);
});
