import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCoachComments, parseCoachComments, recentCoachComments } from '../src/coach-comments.js';

const header = '"Date","Day","Comment","Author"\n';
const literal = '<b>PR</b> & "more"';
const csv = header + '2026-11-30,Chest,"<b>PR</b> & ""more""",TITAN\n';

test('coach comments match ISO dates and preserve plain text from CSV', () => {
  const comments = parseCoachComments(csv);
  assert.deepEqual(comments.get('2026-11-30'), {
    date: '2026-11-30', day: 'Chest', comment: literal, author: 'TITAN',
  });
  assert.equal(comments.get('2026-11-29'), undefined);
});

test('missing and garbled tabs are rejected', () => {
  for (const body of ['', '<!doctype html><html>', 'Date,Day,Exercise,Author\n', 'Date,Day,Comment\n']) {
    assert.equal(parseCoachComments(body), null);
  }
});

test('empty comments and invalid dates are skipped', () => {
  const comments = parseCoachComments(header +
    '2026-12-01,Back,"   ",TITAN\n2026-11-31,Chest,Impossible date,TITAN\n' +
    '11/30/2026,Chest,Wrong date format,TITAN\n');
  assert.equal(comments.size, 0);
});

test('recent coach comments contain at most five dates in newest-first order', () => {
  const days = [1, 6, 4, 3, 5, 2];
  const comments = parseCoachComments(header + days.map(day =>
    '2026-12-0' + day + ',Chest,Session note,TITAN').join('\n'));
  assert.deepEqual(recentCoachComments(comments).map(row => row.date),
    [6, 5, 4, 3, 2].map(day => '2026-12-0' + day));
});

function installGlobals(t, globals) {
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
}

test('coach comments read by tab name, cache offline, and hide on live failures', async t => {
  const navigator = {onLine: true};
  installGlobals(t, {navigator});
  let body = new Response(csv);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).search, '?tqx=out:csv&headers=1&sheet=Coach%20Comments');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.method ?? 'GET', 'GET');
    if (!body) throw new Error('Network unavailable');
    return body;
  });
  assert.equal((await loadCoachComments()).get('2026-11-30').comment, literal);
  navigator.onLine = false;
  assert.equal((await loadCoachComments()).get('2026-11-30').comment, literal);
  assert.equal(fetch.mock.callCount(), 1);
  navigator.onLine = true;
  body = new Response(csv, {headers: {'Content-Type': 'text/html'}});
  assert.equal(await loadCoachComments(), null);
  body = new Response(null, {status: 404});
  assert.equal(await loadCoachComments(), null);
  body = null;
  assert.equal(await loadCoachComments(), null);
});

test('Today and History show the matching comment as literal text', {timeout: 3000}, async t => {
  const elements = new Map(['#nav', '#page', '#banners', '#dialog', '#availability', '#timer', '.dock-toggle'].map(selector =>
    [selector, Object.assign(new EventTarget(), {innerHTML: '', setAttribute() {}})]));
  const location = {hash: '#today'};
  const window = Object.assign(new EventTarget(), {scrollTo() {}});
  const document = Object.assign(new EventTarget(), {
    baseURI: 'http://tracker.test/',
    documentElement: {classList: {toggle() {}, remove() {}}},
    querySelector: selector => elements.get(selector),
  });
  let onRender;
  const nextRender = () => new Promise(resolve => { onRender = resolve; });
  Object.defineProperty(document, 'title', {set() { onRender(); }});
  installGlobals(t, {
    location, window, document, scrollY: 0, navigator: {onLine: true},
    localStorage: {getItem: () => null, setItem() {}}, BroadcastChannel: undefined,
    matchMedia: () => new EventTarget(), requestAnimationFrame: callback => callback(),
  });
  t.mock.method(globalThis, 'setInterval', () => {});
  t.mock.timers.enable({apis: ['Date'], now: new Date('2026-11-30T12:00:00Z')});
  const catalog = await readFile(new URL('../data/exercises.json', import.meta.url), 'utf8');
  let commentFeed = csv;
  let plan = '2026-11-30,1,Bench press,bench,exercise';
  t.mock.method(globalThis, 'fetch', async url => {
    const {pathname, searchParams} = new URL(url);
    if (pathname === '/data/exercises.json') return new Response(catalog);
    switch (searchParams.get('sheet') || searchParams.get('gid')) {
      case 'Coach Comments': return new Response(commentFeed);
      case '261126': return new Response('Date,Order,Exercise,Block ID,Block Type\n' + plan);
      case '1048944897':
        return new Response('Date,Day,Exercise,Weight,Weight Note,Sets,Reps (per set),Hit Top of Range?,PR?,Notes\n' +
          '2026-11-30,Chest,Bench press,145,,1,8,,,');
      default: return new Response(null, {status: 404});
    }
  });

  const opened = nextRender();
  await import('../src/app.js');
  await opened;
  const page = elements.get('#page');
  const escaped = /<h2>Coach&#39;s Take<\/h2><p>&lt;b&gt;PR&lt;\/b&gt; &amp; &quot;more&quot;<\/p><p class="muted">TITAN<\/p>/;
  assert.match(page.innerHTML, escaped);
  assert.doesNotMatch(page.innerHTML, /<b>PR<\/b>/);

  location.hash = '#history';
  window.dispatchEvent(new Event('hashchange'));
  assert.match(page.innerHTML, escaped);
  assert.match(page.innerHTML, /<summary>Recent coach comments<\/summary>/);
  assert.doesNotMatch(page.innerHTML, /<b>PR<\/b>/);

  const refresh = async () => {
    const rendered = nextRender();
    window.dispatchEvent(new Event('online'));
    await rendered;
  };
  commentFeed = header + '2026-11-29,Back,Previous comment,TITAN';
  await refresh();
  assert.doesNotMatch(page.innerHTML, /Coach&#39;s Take/);
  location.hash = '#today';
  window.dispatchEvent(new Event('hashchange'));
  assert.match(page.innerHTML, /Coach&#39;s take lands after your workout/);

  commentFeed = header;
  await refresh();
  assert.doesNotMatch(page.innerHTML, /Coach&#39;s Take/);

  commentFeed = csv;
  t.mock.timers.setTime(new Date('2026-12-01T12:00:00Z').getTime());
  const tomorrow = nextRender();
  document.dispatchEvent(new Event('visibilitychange'));
  await tomorrow;
  assert.doesNotMatch(page.innerHTML, /Coach&#39;s Take/);
  plan += '\n2026-12-01,1,Bench press,bench,exercise';
  await refresh();
  assert.match(page.innerHTML, /Coach&#39;s take lands after your workout/);
});
