import test from 'node:test';
import assert from 'node:assert/strict';
import { today } from '../src/model.js';

test('the Avatar hash opens the profile and History links to it with a compact summary', {timeout: 3000}, async t => {
  const elements = new Map(['#nav', '#page', '#banners', '#dialog', '.dock-toggle'].map(selector =>
    [selector, Object.assign(new EventTarget(), {innerHTML: '', setAttribute() {}})]));
  const location = {hash: '#avatar'};
  const window = Object.assign(new EventTarget(), {scrollTo() {}});
  const document = Object.assign(new EventTarget(), {
    baseURI: 'http://tracker.test/',
    documentElement: {classList: {toggle() {}, remove() {}}},
    querySelector: selector => elements.get(selector),
  });
  const opened = new Promise(resolve => {
    Object.defineProperty(document, 'title', {
      set(title) { this.pageTitle = title; resolve(); },
    });
  });

  for (const [key, value] of Object.entries({
    location, window, document, scrollY: 0, navigator: {onLine: true},
    BroadcastChannel: undefined, matchMedia: () => new EventTarget(),
    requestAnimationFrame: callback => callback(),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'setInterval', () => {});
  t.mock.method(globalThis, 'fetch', async url => {
    if (new URL(url).searchParams.get('sheet') === 'Avatar') {
      return new Response('Date,Strength,Size,Level,XP,Bodyweight lb,Age,Notes,Stage,Source\n' +
        today() + ',29,61,10,50,210,26,,,titan');
    }
    return new Response(null, {status: 404});
  });

  await import('../src/app.js');
  await opened;
  const nav = elements.get('#nav');
  const page = elements.get('#page');
  assert.equal(document.pageTitle, 'Avatar · My Fitness Tracker');
  assert.match(nav.innerHTML, /href="#avatar" aria-current="page"/);
  assert.match(page.innerHTML, /stage-built\.webp/);
  assert.match(page.innerHTML, /25% toward Built King/);
  assert.match(page.innerHTML, /XP to next level · 50/);

  location.hash = '#history';
  window.dispatchEvent(new Event('hashchange'));
  assert.equal(document.pageTitle, 'History · My Fitness Tracker');
  assert.match(page.innerHTML, /<a class="panel training-summary" href="#avatar">/);
  assert.match(page.innerHTML, /Level 10/);
  assert.match(page.innerHTML, /Strength 29 · Size 61/);
  assert.doesNotMatch(page.innerHTML, /training-portrait|training-profile|<progress/);
});
