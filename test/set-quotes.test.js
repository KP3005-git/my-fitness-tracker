import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { today } from '../src/model.js';
import { restIndex, setQuoteOrder } from '../src/set-quotes.js';

test('the workout date gives a stable permutation of the 20 between-sets quotes', () => {
  const order = setQuoteOrder('2026-11-30');
  assert.equal(order.length, 20);
  assert.equal(new Set(order).size, order.length);
  assert.ok(order.every(quote => quote.trim()));
  assert.deepEqual(order, setQuoteOrder('2026-11-30'));
  assert.notDeepEqual(order, setQuoteOrder('2026-12-01'));
});

test('rest indices cover a mixed workout without gaps or exercise-plus-slot collisions', () => {
  const counts = [3, 2, Infinity, 0, 4];
  const order = setQuoteOrder('2026-11-30');
  const rests = [];
  for (let slot = 0; slot < 12; slot++) {
    counts.forEach((count, lift) => {
      if (slot < count) rests.push(restIndex(counts, lift, slot));
    });
  }
  assert.deepEqual(rests, Array.from({length: 21}, (_, index) => index));
  const selected = rests.map(index => order[index % order.length]);
  assert.equal(new Set(selected.slice(0, 20)).size, 20);
  assert.equal(selected[20], selected[0]);
  assert.notEqual(restIndex(counts, 0, 1), restIndex(counts, 1, 0));
});

test('Today renders one cached daily quote and keeps independent rest quotes in the reserved slots', {timeout: 3000}, async t => {
  const elements = new Map(
    ['#nav', '#page', '#banners', '#dialog', '#availability', '.dock-toggle', '#completed',
      '#planned', '#percent', '.progress-chip', '.check-share'].map(selector => [
      selector, Object.assign(new EventTarget(), {innerHTML: '', setAttribute() {}, style: {setProperty() {}}}),
    ]),
  );
  const page = elements.get('#page');
  const cards = [0, 1].map(i => {
    const quote = {textContent: ''};
    const card = {hidden: true, querySelector: () => quote};
    const logger = {
      closest: () => ({querySelector: () => card}),
      querySelectorAll: () => Array.from({length: 3}, () => ({classList: {toggle() {}}})),
    };
    const mark = {closest: () => logger};
    return {quote, card, mark, i};
  });
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    baseURI: 'http://tracker.test/',
    documentElement: {classList: {toggle() {}, remove() {}}},
    querySelector(selector) {
      const found = cards.find(({i}) => selector === '[data-save="' + i + '"]' &&
        page.innerHTML.includes('class="lift-body" id="lift-' + i + '"'));
      return found?.mark ?? elements.get(selector);
    },
    querySelectorAll: () => [],
  });
  let onRender;
  const nextRender = () => new Promise(resolve => { onRender = resolve; });
  Object.defineProperty(document, 'title', {set() { onRender?.(); }});

  const storage = new Map();
  const navigator = {onLine: true};
  for (const [key, value] of Object.entries({
    location: {hash: '#today'}, window, document, scrollY: 0, navigator,
    localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)},
    BroadcastChannel: undefined, matchMedia: () => new EventTarget(),
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'setInterval', () => {});
  const daily = 'Set an example & keep going.';
  let dailyCell = daily;
  t.mock.method(globalThis, 'fetch', async url => {
    if (!navigator.onLine) throw Error('offline');
    if (new URL(url).pathname.endsWith("/data/exercises.json"))
      return Response.json({schemaVersion: 1, exercises: {}});
    if (new URL(url).searchParams.get('gid') !== '261126') return new Response(null, {status: 404});
    return new Response('Date,Order,Exercise,Block ID,Block Type,Sets,Quote,Quote Author\n' +
      today() + ',1,Curl,c,exercise,3,' + dailyCell + ',\n' + today() + ',2,Row,r,exercise,3,,');
  });

  function dispatch(type, target) {
    const event = new Event(type);
    Object.defineProperty(event, 'target', {value: target});
    document.dispatchEvent(event);
  }
  function log(i, slot, value = '8') {
    dispatch('input', {
      dataset: {field: 'reps', i, slot}, value,
      closest: selector => selector === '.set-row' ? {querySelector: () => ({value: '20'})} : null,
      hasAttribute: name => name === 'data-i',
      setCustomValidity() {},
      setAttribute() {},
    });
  }
  const refresh = async () => {
    const rendered = nextRender();
    window.dispatchEvent(new Event('online'));
    await rendered;
  };
  const assertDaily = () => {
    assert.equal(page.innerHTML.match(/<h2>Daily quote<\/h2>/g)?.length, 1);
    assert.equal(page.innerHTML.match(/Set an example &amp; keep going\./g)?.length, 1);
    assert.match(page.innerHTML, /<h2>Daily quote<\/h2><blockquote>[^<]+<\/blockquote><p>TITAN<\/p>/);
  };

  const opened = nextRender();
  await import('../src/app.js');
  await opened;
  dispatch('click', {
    closest: selector => selector === '[data-action]' ? {dataset: {action: 'toggle', i: 1}} : null,
  });
  assertDaily();
  assert.equal(page.innerHTML.match(/<\/section><div class="set-quote-slot"[^>]*><aside class="set-quote" hidden>.*?<\/aside><\/div><div class="lift-body"/g)?.length, 2);
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.set-quote-slot\s*\{[^}]*\bblock-size:\s*[\d.]+rem/);
  assert.ok(cards.every(({card}) => card.hidden));

  log(0, 0);
  const first = cards[0].quote.textContent;
  log(0, 1);
  log(1, 0);
  const active = cards.map(({quote}) => quote.textContent);
  assert.equal(new Set([first, ...active]).size, 3);
  assert.ok(active.every(text => setQuoteOrder(today()).includes(text)));
  assert.ok(cards.every(({card}) => !card.hidden));

  navigator.onLine = false;
  await refresh();
  assertDaily();
  assert.deepEqual(cards.map(({quote}) => quote.textContent), active);

  log(0, 2);
  assert.equal(cards[0].card.hidden, true);

  navigator.onLine = true;
  dailyCell = '';
  await refresh();
  assert.doesNotMatch(page.innerHTML, /<h2>Daily quote<\/h2>/);
  assert.equal(cards[1].card.hidden, false);
  assert.equal(cards[1].quote.textContent, active[1]);
});
