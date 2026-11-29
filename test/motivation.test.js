import test from 'node:test';
import assert from 'node:assert/strict';
import { activeMedia, mediaLink } from '../src/media-links.js';
import { sheetFeed } from '../src/sheet.js';

test('canonical player hosts and post paths are constrained to supported HTTPS providers', () => {
  for (const url of ['https://example.org/watch?v=12345678901','https://youtube.com.example.org/shorts/12345678901',
    'http://open.spotify.com/track/2jvHb9SHJDi8Ugky7tUzUb','https://vimeo.com/123', 'https://youtube.com:8000/shorts/12345678901'])
    assert.equal(mediaLink(url), null);
  const urls = [
    ['https://www.youtube.com/shorts/C-FWsRSLNQM?si=test','www.youtube-nocookie.com'],
    ['https://www.tiktok.com/@gymshark/video/7164838658061651206','www.tiktok.com'],
    ['https://open.spotify.com/track/2jvHb9SHJDi8Ugky7tUzUb','open.spotify.com'],
    ['https://www.instagram.com/reel/example/','www.instagram.com'],
    ['https://soundcloud.com/artist/track','w.soundcloud.com'],
  ];
  for (const [url, host] of urls) assert.equal(new URL(mediaLink(url).player).hostname, host);
  const row = {URL:urls[0][0], Type:'pre-set', Title:'Prep', Active:'Y'};
  assert.equal(activeMedia([null, {...row, Active:'N'}, {...row, Type:'other'}, row, row]).length, 1);
});

test('daily quote survives an offline read with its workout and is optional per date', async t => {
  const csv = 'Date,Order,Exercise,Block ID,Block Type,Quote,Quote Author\n' +
    '2030-04-02,1,Curl,c,exercise,"One set, then the next.",Coach\n' +
    '2030-04-02,2,Row,r,exercise,,\n2030-04-03,1,Press,p,exercise,,';
  let online = true;
  t.mock.method(globalThis, 'fetch', async () => {
    if (!online) throw Error('offline');
    return new Response(csv);
  });
  for (online of [true, false]) {
    const {data} = await sheetFeed('workouts', {});
    assert.deepEqual(data['2030-04-02'].quote, {text:'One set, then the next.', author:'Coach'});
    assert.equal(data['2030-04-03'].quote, undefined);
  }
});
