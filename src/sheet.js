import { isAbsKey, lookup, validDate, validDocument, summarizeSets } from './model.js';
import { cached, remember } from './storage.js';
import { isRunRow, runFromRow, splitWeekendRuns } from './weekend-runs.js';

export const sheet = '19g00bi2iWNW5839rfUSRChroWvTohMUhAPt_TzBrm8w';
const tabs = { workouts: 261126, log: 1048944897, targets: 867416185 };
const required = {
  coachComments: ['Date', 'Day', 'Comment', 'Author'],
  coachingVideos: ['Exercise ID', 'Video URL', 'Title', 'Source'],
  motivation: ['URL', 'Type', 'Title', 'Active'],
  avatar: ['Date'],
  avatarConfig: ['Key', 'Value'],
  avatarStandards: ['Exercise ID', 'Kind', 'Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite', 'Weight', 'In Strength'],
  workouts: ['Date', 'Order', 'Exercise', 'Block ID', 'Block Type'],
  log: ['Date', 'Day', 'Exercise', 'Weight', 'Weight Note', 'Sets', 'Reps (per set)', 'Hit Top of Range?', 'PR?', 'Notes'],
  targets: ['Exercise', 'Next Weight', 'Target Sets x Reps', 'Rule'],
};

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function parseCSV(text, kind) {
  const rows = [];
  let row = [], cell = '', quoted = false, start = 0;
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    const invalidClose = c === '"' && !['"',',','\n',undefined].includes(text[i + 1]);
    if (quoted && (i === text.length || invalidClose)) {
      // An unterminated field can consume every following record. Drop its
      // physical line and resume at the next one when the CSV cannot close.
      rows.push(null);
      const nextLine = text.indexOf('\n', start);
      if (nextLine < 0) break;
      i = nextLine;
      start = i + 1;
      row = []; cell = ''; quoted = false;
    } else if (c === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n' || i === text.length)) {
      row.push(cell.trim());
      cell = '';
      if (c !== ',') { rows.push(row); row = []; start = i + 1; }
    } else cell += c;
  }
  const head = rows.shift();
  check(head && required[kind].every(name => head.includes(name)), 'Wrong tab or missing headers');
  return rows.filter(r => !r || r.some(Boolean)).map(r =>
    r && r.length <= head.length ? Object.fromEntries(head.map((name, i) => [name, r[i] || ''])) : null);
}

function num(s) {
  if (s == null || s === '') return null;
  check(/^\d+(?:\.\d+)?$/.test(s), 'Expected a nonnegative number');
  const value = Number(s);
  check(Number.isFinite(value), 'Number out of range');
  return value;
}
function loadNumber(value) {
  return num(value?.trim().replace(/\s*(?:lbs?|pounds?)(?:\s*per side)?\.?$/i, '').trim());
}
function dateOf(value) {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const date = us ? [us[3], us[1].padStart(2, '0'), us[2].padStart(2, '0')].join('-') : value;
  check(validDate(date), 'Invalid workout date');
  return date;
}
function exerciseId(name, catalog) {
  check(name.trim(), 'Missing exercise');
  return lookup({name}, catalog).id;
}
function logEntry(r, catalog) {
  const name = r.Exercise, note = r['Weight Note'], raw = r['Reps (per set)'];
  const counts = s => {
    if (!s) return [];
    return s.split(',').map(v => num(v.trim()));
  };
  const sides = /^R(?:ight)?\s*:?\s*([\d ,]+)\/\s*L(?:eft)?\s*:?\s*([\d ,]+)$/i.exec(raw);
  let reps = sides ? {right:counts(sides[1]),left:counts(sides[2])} :
    counts(raw.replace('(not reported)', '').replace(/ (?:each arm|\(assumed\))$/, ''));
  if (/each arm$/.test(raw)) reps = {right:reps,left:reps};
  if (Array.isArray(reps) && /^Single-leg extension \((RIGHT|LEFT)/i.test(name)) {
    reps = /RIGHT/i.test(name) ? {right:reps,left:[]} : {right:[],left:reps};
  }
  let loads = r.Weight.split('/').map(loadNumber);
  const top = r['Hit Top of Range?'], pr = r['PR?'].toLowerCase();
  const entry = {date:dateOf(r.Date), day:r.Day, exercise:name, exerciseId:exerciseId(name,catalog),
    sets:num(r.Sets.replace(/\s*sets?$/i, '')), reps, weightLb:loads[0], weightNote:note,
    hitTopOfRange:top ? /^(yes|true|1|y)\b/i.test(top) : null,
    pr:!pr || /^(no|false|baseline|0|n)$/.test(pr) ? null : /weight\+rep/.test(pr) ? 'weight+rep' :
      /weight/.test(pr) ? 'weight' : /^rep/.test(pr) ? 'rep' : 'yes',
    notes:[r.Notes,raw.includes('(assumed)') && 'Reps assumed in source.'].filter(Boolean).join(' | ')};
  const third = /set 3 at (\d+)\/side/i.exec(note);
  if (third) loads = [loads[0], loads[0], Number(third[1])];
  if (loads.length > 1) {
    if (loads.length === 2 && /last set/i.test(note) && Array.isArray(reps) && reps.length >= 2)
      loads = [...Array(reps.length-1).fill(loads[0]), loads[1]];
    check(Array.isArray(reps) && reps.length === loads.length, 'Missing per-set loads');
    entry.setDetails = loads.map((weightLb,i) => ({set:i+1,weightLb,reps:reps[i]}));
  }
  if (r['Set ID']?.startsWith('titan:')) {
    const [date,key,set] = JSON.parse(r['Set ID'].slice(6));
    check(date === entry.date && typeof key === 'string' && Number.isInteger(set) && set > 0, 'Invalid Set ID');
    entry.key = key;
    entry.setNumber = set;
    const revision = Number(/^(\d+):/.exec(r['Set digest'])?.[1]);
    entry.setRevision = Number.isSafeInteger(revision) ? revision : 0;
  }
  return entry;
}

function targets(rows, catalog) {
  const byId = new Map(), revised = new Set();
  for (const r of rows) {
    const name = r.Exercise.replace(/\s*\(updated [^)]+\)$/i, '');
    const id = exerciseId(name,catalog);
    if (name !== r.Exercise) revised.add(id);
    else if (revised.has(id)) continue;
    const text = r['Next Weight'], scalar = /^(\d+(?:\.\d+)?)(?:\s*lb\b|$)/i.exec(text);
    const rx = /^(\d+)\s*[x×]\s*(.+)$/i.exec(r['Target Sets x Reps']);
    byId.set(id,{exerciseId:id,name,nextWeightText:text,nextWeightLb:num(scalar?.[1]),
      targetSets:num(rx?.[1]),targetReps:rx?.[2] || r['Target Sets x Reps'] || null,rule:r.Rule});
  }
  return [...byId.values()];
}

function workoutRow(r, catalog) {
  const date = dateOf(r.Date), order = num(r.Order);
  check(Number.isInteger(order), 'Missing Order');
  const fields = {};
  for (const [key,col] of [['title','Title'],['split','Split'],['coachNote','Coach Note'],['progressionRule','Progression Rule']])
    if (r[col]) fields[key] = r[col];
  if (r.Quote) fields.quote = {text: r.Quote, author: r['Quote Author'] || ''};
  if (r.Minutes) fields.estimatedMinutes = num(r.Minutes);
  if (r['Warm-up'] || r['Warm-up Min']) fields.warmup = {instructions:r['Warm-up'],durationMin:num(r['Warm-up Min'])};
  if (r.Abs) fields.abs = JSON.parse(r.Abs);
  const id = r['Block ID'], type = r['Block Type'].toLowerCase();
  check(id && ['exercise','superset','circuit'].includes(type), 'Invalid block');
  const exercise = r['Exercise ID'] || exerciseId(r.Exercise,catalog);
  const item = {id:r['Item ID'] || (type === 'exercise' ? id : exercise), exerciseId:exercise, name:r.Exercise,
    sets:num(r.Sets), repMin:num(r['Rep Min']), repMax:num(r['Rep Max']), weightLb:loadNumber(r['Weight lb'])};
  for (const [key,col] of [['weightNote','Weight Note'],['laterality','Laterality'],['rir','RIR'],['cues','Cues'],['swap','Swap'],['alternatives','Alternatives'],['lastSession','Last Session'],['goal','Goal'],['demo','Demo']])
    if (r[col]) item[key] = r[col];
  const restSec = num(r['Rest Sec']);
  const block = type === 'exercise' ? {...item,type,restSec} : {id,type,rounds:num(r.Rounds),restSec,items:[item]};
  check(validDocument('workout',{schemaVersion:1,date,...fields,blocks:[block]},date), 'Invalid workout row');
  return {date, order, fields, id, block};
}

function workouts(rows, skipped) {
  const days = Object.create(null), groups = new Map(), orders = new Set();
  for (const {date,order,fields,id,block} of rows.sort((a,b) => a.order - b.order)) {
    const orderKey = JSON.stringify([date,order]), blockKey = JSON.stringify([date,id]);
    const group = groups.get(blockKey);
    if (orders.has(orderKey) || (group && (!block.items || group.type !== block.type ||
        group.items.some(x => x.id === block.items[0].id)))) {
      skipped();
      continue;
    }
    orders.add(orderKey);
    const day = days[date] ??= {schemaVersion:1,date,blocks:[]};
    Object.assign(day, fields);
    if (group) group.items.push(block.items[0]);
    else { groups.set(blockKey,block); day.blocks.push(block); }
  }
  return days;
}

export function parseTab(kind, text, catalog, quality = {}) {
  quality.skipped = 0;
  quality.missing = 0;
  quality.removed = 0;
  const skipped = () => quality.skipped++;
  const rows = [], weekendRuns = [];
  for (const row of parseCSV(text,kind)) {
    try {
      check(row, 'Malformed CSV row');
      if (kind === 'workouts') rows.push(workoutRow(row,catalog));
      else if (kind === 'log') {
        if (isRunRow({ exercise: row.Exercise, id: row['Set ID'] })) {
          const revision = Number(/^(\d+):/.exec(row['Set digest'])?.[1]);
          const run = runFromRow({
            date: dateOf(row.Date), sets: num(row.Sets), weightLb: row.Weight,
            weightNote: row['Weight Note'], notes: row.Notes, revision,
          });
          if (run.removed) quality.removed++;
          weekendRuns.push(run);
          continue;
        }
        if (row['Set ID']?.startsWith('titan:') && row.Sets === '0' && !row['Reps (per set)']) {
          quality.removed++;
          continue;
        }
        const entry = logEntry(row,catalog);
        if (!row.Sets || (!row.Weight && !isAbsKey(entry.key))) quality.missing++;
        check(validDocument('log',{schemaVersion:1,entries:[entry]}), 'Invalid log row');
        rows.push(entry);
      } else {
        exerciseId(row.Exercise.replace(/\s*\(updated [^)]+\)$/i, ''),catalog);
        rows.push(row);
      }
    } catch { skipped(); }
  }
  if (kind === 'workouts') return workouts(rows,skipped);
  if (kind === 'targets') return {schemaVersion:1,targets:targets(rows,catalog)};
  return {schemaVersion:1,entries:groupLoggedSets([...new Map(rows.map(e => [JSON.stringify(e),e])).values()]),
    ...(weekendRuns.length ? {weekendRuns: splitWeekendRuns({weekendRuns}).weekendRuns} : {})};
}

function groupLoggedSets(entries) {
  const result = [], groups = new Map();
  for (const row of entries) {
    if (!row.setNumber) { result.push(row); continue; }
    const id = JSON.stringify([row.date,row.key]);
    if (!groups.has(id)) {
      const group = {...row,setDetails:[],setWrites:{}};
      groups.set(id,group);
      result.push(group);
    }
    const group = groups.get(id);
    const uni = !Array.isArray(row.reps);
    group.setDetails.push({set:row.setNumber, weightLb:row.weightLb, reps:uni ? null : row.reps[0],
      right:uni ? row.reps.right[0] : null, left:uni ? row.reps.left[0] : null});
    group.setWrites[row.setNumber] = {revision:row.setRevision, notes:row.notes, weightNote:row.weightNote};
    if (row.notes) group.notes = row.notes;
  }
  for (const group of groups.values()) {
    Object.assign(group, summarizeSets(group.setDetails, !Array.isArray(group.reps)));
    delete group.setNumber;
    delete group.setRevision;
  }
  return result;
}

export async function sheetFeed(kind, catalog, bundled) {
  const key = 'sheet/' + sheet + '/' + kind;
  try {
    const base = 'https://docs.google.com/spreadsheets/d/' + sheet;
    const gid = tabs[kind];
    const options = () => ({credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5500)});
    const quality = {};
    let data, gviz = false;
    async function read(path) {
      const response = await fetch(base + path, options());
      check(response.ok && !response.headers.get('content-type')?.includes('text/html'), 'Sheet unavailable');
      const text = await response.text();
      if (kind !== 'workouts' && !text.trim()) {
        quality.skipped = quality.missing = 0;
        return kind === 'log' ? {schemaVersion:1,entries:[]} : {schemaVersion:1,targets:[]};
      }
      return parseTab(kind, text, catalog, quality);
    }
    try { data = await read('/export?format=csv&gid=' + gid); }
    catch {
      gviz = true;
      data = await read('/gviz/tq?tqx=out:csv&headers=1&gid=' + gid);
    }
    const warnings = [];
    const label = {workouts:'Workouts',log:'Log',targets:'Targets'}[kind];
    if (quality.skipped) warnings.push(label + ' skipped ' + quality.skipped + ' invalid row' + (quality.skipped === 1 ? '.' : 's.'));
    const incomplete = gviz && kind === 'log' && quality.missing > 0;
    if (incomplete) warnings.push('Google’s fallback Log feed has ' + quality.missing +
      (quality.missing === 1 ? ' row' : ' rows') + ' with a blank weight or set count.');
    const list = kind === 'log' ? 'entries' : kind === 'targets' ? 'targets' : null;
    const empty = list && !data[list].length && !data.weekendRuns?.length && !(quality.removed && !quality.skipped);
    if (empty || incomplete) {
      const old = await cached(key);
      if ((old?.data[list]?.length || old?.data.weekendRuns?.length) && (empty || !old.incomplete)) {
        warnings.push(empty ? label + ' returned no usable rows. Showing the saved copy.' : 'Showing the saved Log.');
        return {...old, warning:[old.warning, ...warnings].filter(Boolean).join(' ')};
      }
      if (empty && (bundled?.[list]?.length || bundled?.weekendRuns?.length)) {
        warnings.push(label + ' returned no usable rows. Showing the tracker file.');
        return {data:bundled,source:'file',warning:warnings.join(' ')};
      }
    }
    const value = {data,at:Date.now(),warning:warnings.join(' '),incomplete};
    await remember(key,value);
    return {...value,live:true};
  } catch {
    return (await cached(key)) || null;
  }
}
