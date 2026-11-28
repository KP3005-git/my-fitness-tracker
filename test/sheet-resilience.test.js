import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTab, sheetFeed } from '../src/sheet.js';

const head = 'Date,Day,Exercise,Weight,Weight Note,Sets,Reps (per set),Hit Top of Range?,PR?,Notes';
const log = head + '\n2026-11-27,Arms,Curl,165 lb,,2,"8,7",,,\n2026-11-27,Arms,Press,230 / 240,,2,"8,6",,,';
const targets = 'Exercise,Next Weight,Target Sets x Reps,Rule';

test('row errors are isolated and pounds and mixed loads survive CSV import', () => {
  const quality = {};
  const result = parseTab(
    'log',
    log + '\ninvalid,Arms,Curl,20,,1,8,,,\n2026-11-28,Arms,Curl,20,,1,8,,,,extra',
    {},
    quality,
  );
  assert.equal(quality.skipped, 2);
  assert.equal(result.entries[0].weightLb, 165);
  assert.deepEqual(
    result.entries[1].setDetails.map((s) => s.weightLb),
    [230, 240],
  );
  const broken = head + '\n"unterminated\n' + log.slice(head.length + 1);
  assert.equal(parseTab('log', broken, {}, quality).entries.length, 2);
  assert.equal(quality.skipped, 1);
});

test('a bad Abs cell does not change or suppress valid rows on the same date', () => {
  const head = 'Date,Order,Exercise,Block ID,Block Type,Title,Abs';
  const csv =
    head +
    '\n2026-11-27,1,Press,p,exercise,Arms,\n2026-11-27,2,Curl,c,exercise,Wrong title,broken\n2026-11-27,3,Row,r,exercise,,';
  const quality = {};
  const day = parseTab('workouts', csv, {}, quality)['2026-11-27'];
  assert.equal(quality.skipped, 1);
  assert.equal(day.title, 'Arms');
  assert.deepEqual(
    day.blocks.map((b) => b.id),
    ['p', 'r'],
  );
});

test('empty tabs and lossy gviz cannot replace a populated cache', async (t) => {
  let csv = log,
    failExport = false;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (failExport && url.includes('/export?')) throw Error('Redirect unavailable');
    return new Response(csv);
  });
  const original = await sheetFeed('log', {});
  assert.equal(original.live, true);
  csv = head;
  const empty = await sheetFeed('log', {});
  assert.deepEqual(empty.data, original.data);
  assert.match(empty.warning, /no usable rows/);
  failExport = true;
  csv = head + '\n2026-11-27,Arms,Curl,,,,"8,7",,,';
  const partial = await sheetFeed('log', {});
  assert.deepEqual(partial.data, original.data);
  assert.match(partial.warning, /blank weight or set count/);
  csv = targets + '\nCurl,25 lb,2x8,\n,20,1x8,';
  const populated = await sheetFeed('targets', {});
  assert.match(populated.warning, /1 invalid row/);
  csv = '';
  assert.deepEqual((await sheetFeed('targets', {})).data, populated.data);
});
