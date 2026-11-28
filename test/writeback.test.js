import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseTab } from '../src/sheet.js';
import { mergeHistory } from '../src/model.js';

const source = await readFile(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
const head = [
  'Day',
  'Date',
  'Exercise',
  'Sets',
  'Reps (per set)',
  'Weight',
  'Weight Note',
  'Hit Top of Range?',
  'PR?',
  'Notes',
  'Set digest',
  'Set ID',
];

test('Log writer requires the key, locks the append, acknowledges retries and preserves historical rows', () => {
  const key = 'test-only',
    records = [head, ['historical']],
    locks = { held: false };
  const tab = {
    getSheetId: () => 1048944897,
    getLastColumn: () => head.length,
    getLastRow: () => records.length,
    appendRow(row) {
      assert(locks.held);
      records.push(Array.from(row));
    },
    getRange(row, col) {
      return {
        getDisplayValues: () => [head],
        getDisplayValue: () => records[row - 1][col - 1],
        createTextFinder(id) {
          return {
            matchCase() {
              return this;
            },
            matchEntireCell() {
              return this;
            },
            useRegularExpression() {
              return this;
            },
            findNext() {
              const i = records.findIndex((r) => r[col - 1] === id);
              return i < 0 ? null : { getRow: () => i + 1 };
            },
          };
        },
      };
    },
  };
  const env = vm.createContext({
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => key }) },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          locks.held = true;
        },
        hasLock: () => locks.held,
        releaseLock: () => {
          locks.held = false;
        },
      }),
    },
    SpreadsheetApp: { openById: () => ({ getSheets: () => [tab] }), flush: () => assert(locks.held) },
    Utilities: {
      DigestAlgorithm: {},
      Charset: {},
      computeDigest: (_, v) => createHash('sha256').update(v).digest(),
      base64EncodeWebSafe: (b) => b.toString('base64url'),
    },
  });
  vm.runInContext(source, env);
  const date = '2030-01-04',
    lift = '["","press"]';
  const set = {
    id: 'titan:' + JSON.stringify([date, lift, 1]),
    date,
    day: 'Arms',
    exercise: 'Press',
    weight: 25,
    weightNote: '',
    reps: 10,
    notes: '=a note',
  };
  const send = (set, password = key) =>
    env.doPost({ postData: { contents: JSON.stringify({ key: password, set }) } });
  assert.equal(send(set, 'wrong').ok, false);
  assert.equal(records.length, 2);
  assert.equal(send(set).id, set.id);
  assert.equal(send(set).ok, true);
  assert.equal(send({ ...set, reps: 9 }).ok, false);
  assert.equal(records.length, 3);
  assert.deepEqual(records[1], ['historical']);
  assert.equal(records[2][9], "'=a note");
  assert.equal(locks.held, false);
  assert.equal(
    send({ ...set, id: 'titan:' + JSON.stringify([date, lift, 2]), reps: 8, weight: 30 }).ok,
    true,
  );
  const csv = [head, ...records.slice(2)]
    .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
    .join('\n');
  const [accepted] = parseTab('log', csv, {}).entries;
  assert.deepEqual(accepted.reps, [10, 8]);
  assert.deepEqual(
    accepted.setDetails.map((s) => s.weightLb),
    [25, 30],
  );
  const local = { ...accepted, source: 'device' };
  assert.equal(mergeHistory([accepted], [local]).length, 1);
  const partial = { ...accepted, setDetails: [accepted.setDetails[1]], reps: [8], sets: 1 };
  const combined = mergeHistory([accepted], [partial]);
  assert.equal(combined.length, 1);
  assert.deepEqual(combined[0].reps, [10, 8]);
});
