import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { blocksFor } from '../src/model.js';
import { parseTab } from '../src/sheet.js';
import {
  coachingVideoFor, loadCoachingVideos, parseCoachingVideos, watchFormButton, youtubeVideoId,
} from '../src/coaching-videos.js';

const catalog = JSON.parse(await readFile(new URL('../data/exercises.json', import.meta.url)));
const header = 'Exercise ID,Video URL,Title,Source';
const short = 'https://www.youtube.com/shorts/PiJQPOiMua4?si=original';
const watch = 'https://www.youtube.com/watch?v=C-FWsRSLNQM&t=10';

test('extracts IDs from supported YouTube URLs', () => {
  for (const url of [
    short,
    'https://m.youtube.com/watch?v=PiJQPOiMua4',
    'https://youtu.be/PiJQPOiMua4?t=5',
    'https://youtube.com/embed/PiJQPOiMua4',
    'https://www.youtube-nocookie.com/embed/PiJQPOiMua4?playsinline=1',
  ]) assert.equal(youtubeVideoId(url), 'PiJQPOiMua4', url);
});

test('rejects malformed and untrusted video URLs', () => {
  for (const url of [
    '', 'bad URL', 'javascript:void(0)', 'https:///youtu.be/PiJQPOiMua4',
    'https://example.com/watch?v=PiJQPOiMua4',
    'https://youtube.com.evil.test/shorts/PiJQPOiMua4',
    'https://youtube.com@evil.test/shorts/PiJQPOiMua4',
    'https://evil.test@youtube.com/shorts/PiJQPOiMua4',
    'https://youtube.com:123/shorts/PiJQPOiMua4', 'https://youtube.com/watch?v=short',
    'https://youtu.be/PiJQPOiMua4/more', 'https://youtube.com/playlist?v=PiJQPOiMua4',
    'https://youtube-nocookie.com/watch?v=PiJQPOiMua4',
  ]) assert.equal(youtubeVideoId(url), null, url);
});

test('parses the locked tab, preserving original URLs and resolving aliases', () => {
  const csv = [
    header, '', 'Incline DB press,' + short + ',"Setup, grip and depth",TITAN',
    'bench-press,' + watch + ',Bench technique,Coach',
    'deadlift,https://example.com/deadlift,,', 'made-up-lift,' + short + ',,',
    ',,,', 'plank,,,',
  ].join('\n');
  assert.deepEqual([...parseCoachingVideos(csv, catalog)], [
    ['incline-dumbbell-press', {id:'PiJQPOiMua4', url:short, title:'Setup, grip and depth', source:'TITAN'}],
    ['bench-press', {id:'C-FWsRSLNQM', url:watch, title:'Bench technique', source:'Coach'}],
  ]);
  assert.equal(parseCoachingVideos(header, catalog).size, 0);
  assert.equal(parseCoachingVideos('Date,Exercise\n2026-11-30,Press', catalog).size, 0);
});

test('uses the Movement ID for mismatched DB press rows and hides buttons without a video', () => {
  const day = '2026-11-30';
  const hammer = 'hammer-strength-incline-press';
  const csv = 'Date,Order,Block ID,Block Type,Exercise,Exercise ID\n' +
    day + ',1,press,exercise,Incline DB press,' + hammer + '\n' +
    day + ',2,machine,exercise,Hammer Strength incline press,' + hammer;
  const [db, machine] = blocksFor(parseTab('workouts', csv, catalog)[day], catalog).map(b => b.items[0]);
  assert.equal(db.exerciseId, hammer);

  const machineOnly = parseCoachingVideos(header + '\n' + hammer + ',' + watch + ',,', catalog);
  assert.equal(watchFormButton(db, catalog, machineOnly, 0), '');
  assert.match(watchFormButton(machine, catalog, machineOnly, 1), /data-action="watch-form" data-i="1"[^>]*>Watch form/);

  const both = parseCoachingVideos(header + '\n' + hammer + ',' + watch +
    ',,\nincline-dumbbell-press,' + short + ',,', catalog);
  assert.equal(coachingVideoFor(db, catalog, both).url, short);
  assert.equal(coachingVideoFor(machine, catalog, both).url, watch);
  assert.equal(coachingVideoFor({name:'Incline DB press'}, catalog, both).url, short);
});

test('reads the named gviz tab and reuses the last parsed data on network failure', async t => {
  let online = true;
  Object.defineProperty(navigator, 'onLine', {get:() => online, configurable:true});
  t.after(() => delete navigator.onLine);
  let response = new Response('Missing tab', {status:404});
  const fetchTab = t.mock.method(globalThis, 'fetch', async () => {
    if (!response) throw Error('Network unavailable');
    return response;
  });
  assert.equal((await loadCoachingVideos(catalog)).size, 0);
  response = new Response(header + '\nbench-press,' + watch + ',,TITAN');
  const live = await loadCoachingVideos(catalog);
  assert.match(fetchTab.mock.calls[1].arguments[0], /\/gviz\/tq\?tqx=out:csv&headers=1&sheet=Coaching%20Videos$/);
  assert.equal(live.get('bench-press').url, watch);
  response = null;
  assert.deepEqual(await loadCoachingVideos(catalog), live);
  online = false;
  assert.deepEqual(await loadCoachingVideos(catalog), live);
  assert.equal(fetchTab.mock.callCount(), 3);
  online = true;
  response = new Response(header);
  assert.equal((await loadCoachingVideos(catalog)).size, 0);
  online = false;
  assert.equal((await loadCoachingVideos(catalog)).size, 0);
});
