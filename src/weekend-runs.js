import { validDate, showDate } from './model.js';

export const WEEKEND_RUN = 'Weekend Run';

export function isWeekend(date) {
  return validDate(date) && [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay());
}

export function parseDistance(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  const text = String(value ?? '').trim();
  const distance = Number(text);
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number.isFinite(distance) && distance > 0
    ? distance : null;
}

export function parseRunTime(value) {
  const match = /^(\d+):([0-5]\d)$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

function minutesSeconds(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function runPace(distance, time) {
  const miles = parseDistance(distance), seconds = parseRunTime(time);
  if (miles === null || seconds === null) return '';
  const pace = Math.round(seconds / miles);
  return Number.isSafeInteger(pace) ? minutesSeconds(pace) : '';
}

export function validateRun(date, distance, time = '', notes = '') {
  if (!isWeekend(date)) throw new Error('Choose a Saturday or Sunday.');
  const miles = parseDistance(distance);
  if (miles === null) throw new Error('Enter a distance greater than zero in miles.');
  const elapsed = String(time ?? '').trim();
  if (elapsed && parseRunTime(elapsed) === null)
    throw new Error('Enter a positive time in mm:ss (seconds 00–59).');
  const note = String(notes ?? '');
  if (note.length > 16000) throw new Error('Keep notes to 16,000 characters or fewer.');
  return { date, distance: miles, time: elapsed, notes: note };
}

export const earnsRunStar = run => isWeekend(run.date) && parseDistance(run.distance) >= 1 && !run.removed;
export const runId = date => 'titan:' + JSON.stringify([date, WEEKEND_RUN, 1]);

export function runPayload(date, run) {
  const id = runId(date);
  if (!run) return { id, date, removed: true };
  return {
    id, date, day: showDate(date, { weekday: 'long' }), exercise: WEEKEND_RUN,
    weight: run.distance, weightNote: 'mi' + (run.time ? ' · ' + run.time : ''),
    reps: 1, notes: run.notes,
  };
}

export function isRunRow(row) {
  if (!row) return false;
  if (row.exercise === WEEKEND_RUN || row.key === WEEKEND_RUN) return true;
  if (typeof row.id !== 'string' || !row.id.startsWith('titan:')) return false;
  try {
    return JSON.parse(row.id.slice(6))[1] === WEEKEND_RUN;
  } catch {
    return false;
  }
}

// Convert legacy bundled/cached lift-shaped rows and current sheet rows at the feed boundary.
export function runFromRow(row) {
  if (!isWeekend(row.date)) throw new Error('Invalid weekend run date');
  const revision = Number.isSafeInteger(row.revision) && row.revision >= 0 ? row.revision : 0;
  if (row.sets === 0) return { date: row.date, removed: true, revision };
  const note = row.weightNote || '';
  const match = /^mi(?:\s*·\s*(.+))?$/.exec(note);
  if (!match) throw new Error('Invalid weekend run units');
  return { ...validateRun(row.date, row.weightLb, match[1] || '', row.notes || ''), revision };
}

export function splitWeekendRuns(log) {
  const entries = [], runs = new Map();
  function add(run) {
    const previous = runs.get(run.date);
    if (!previous || (run.revision || 0) >= (previous.revision || 0)) runs.set(run.date, run);
  }
  for (const row of log?.entries || []) {
    if (!isRunRow(row)) entries.push(row);
    else {
      try {
        add(runFromRow({ ...row, revision: row.setWrites?.[1]?.revision ?? row.setRevision ?? row.revision }));
      } catch { /* Invalid run rows must never enter lift history. */ }
    }
  }
  for (const run of Array.isArray(log?.weekendRuns) ? log.weekendRuns : []) {
    try {
      const revision = Number.isSafeInteger(run.revision) && run.revision >= 0 ? run.revision : 0;
      if (run.removed && isWeekend(run.date)) add({ date: run.date, removed: true, revision });
      else add({ ...validateRun(run.date, run.distance, run.time, run.notes), revision });
    } catch { /* Ignore malformed run data. */ }
  }
  return { ...log, entries, weekendRuns: [...runs.values()] };
}
