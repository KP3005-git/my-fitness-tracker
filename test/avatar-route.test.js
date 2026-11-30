import test from 'node:test';
import assert from 'node:assert/strict';
import { today } from '../src/model.js';
import { statChangesKey } from '../src/stat-changes.js';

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
  let scores = '29,61,10,50,210,26,,,titan';
  t.mock.method(globalThis, 'fetch', async url => {
    if (new URL(url).searchParams.get('sheet') === 'Avatar') {
      return new Response('Date,Strength,Size,Level,XP,Bodyweight lb,Age,Notes,Stage,Source\n' +
        today() + ',' + scores);
    }
    return new Response(null, {status: 404});
  });

  const opened = nextRender();
  await import('../src/app.js');
  await opened;
  const nav = elements.get('#nav');
  const page = elements.get('#page');
  assert.equal(document.pageTitle, 'Avatar · My Fitness Tracker');
  assert.match(nav.innerHTML, /href="#avatar" aria-current="page"/);
  assert.match(page.innerHTML, /stage-built\.webp/);
  assert.match(page.innerHTML, /25% toward Built King/);
  assert.match(page.innerHTML, /XP to next level · 50/);
  assert.doesNotMatch(page.innerHTML, /stat-change/);

  location.hash = '#history';
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(document.pageTitle, 'History · My Fitness Tracker');
  assert.match(page.innerHTML, /<a class="panel training-summary" href="#avatar">/);
  assert.match(page.innerHTML, /Level 10/);
  assert.match(page.innerHTML, /Strength 29 · Size 61/);
  assert.match(page.innerHTML, /XP 50 · 25% toward Built King/);
  assert.doesNotMatch(page.innerHTML, /training-portrait|training-profile|<progress/);

  const refresh = async () => {
    const rendered = nextRender();
    window.dispatchEvent(new Event('online'));
    await rendered;
  };
  scores = '32,59,11,50.2,210,26,,,titan';
  await refresh();
  assert.match(page.innerHTML, /Level 11<\/span> <span[^>]*aria-label="up 1">▲ \+1/);
  assert.match(page.innerHTML, /Strength 32 <span[^>]*aria-label="up 3">▲ \+3/);
  assert.match(page.innerHTML, /Size 59 <span[^>]*aria-label="down 2">▼ −2/);
  assert.match(page.innerHTML, /XP 50 · 28% <span[^>]*aria-label="up 3">▲ \+3/);
  const snapshot = JSON.parse(storage.get(statChangesKey));
  assert.deepEqual(snapshot['avatar.strength'], {value: 32, delta: 3});
  assert.deepEqual(snapshot['avatar.xp'], {value: 50, delta: 0});

  location.hash = '#avatar';
  window.dispatchEvent(new Event('hashchange'));
  assert.match(page.innerHTML, /Strength · 32 <span[^>]*aria-label="up 3"/);
  assert.match(page.innerHTML, /XP to next level · 50<progress value="50.2"/);

  scores = '32,59,11,50.2,210,26,,built,titan';
  await refresh();
  assert.match(page.innerHTML, /locks the portrait/);
  assert.doesNotMatch(page.innerHTML, /% toward|28%/);
  assert.deepEqual(JSON.parse(storage.get(statChangesKey))['avatar.stageProgress'], {value: 28, delta: 3});
});
