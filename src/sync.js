import { fieldKey, records, save, readSessions } from './storage.js';
import { toLocalRow } from './model.js';

const settingsKey = fieldKey('settings', 'sheetWriter');
const jobKey = (date, id) => fieldKey(date, 'writeback', id);
export const syncSettings = () => records.get(settingsKey) || { url: '', key: '' };

export function configureSync(url, key) {
  url = url.trim();
  key = key.trim();
  if (url || key) {
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || !key)
      throw new Error('Enter the Google Apps Script /exec URL and its shared key.');
  }
  save([[settingsKey, { url, key }]]);
  scheduleSync();
}

// Enroll the slot in the same device transaction as its first edit. Earlier
// device history may already have been imported manually and is left alone.
export function enrollSet(date, liftKey, index) {
  const id = 'titan:' + JSON.stringify([date, liftKey, Number(index) + 1]);
  const key = jobKey(date, id);
  const current = records.get(key);
  if (current?.payload) return [];
  return [[key, { state: 'pending', readyAt: Date.now() + 2500 }]];
}

function jobs() {
  const sessions = readSessions(),
    result = [];
  for (const [date, session] of sessions) {
    for (const lift of session.lifts.values()) {
      const row = toLocalRow(date, '', lift);
      if (!row) continue;
      for (const set of row.setDetails) {
        const id = 'titan:' + JSON.stringify([date, lift.meta.key, set.set]);
        const key = jobKey(date, id),
          job = records.get(key);
        if (!job || (set.reps === null && (set.right === null || set.left === null))) continue;
        const notes = [
          row.notes,
          set.rightNote && 'Right: ' + set.rightNote,
          set.leftNote && 'Left: ' + set.leftNote,
        ]
          .filter(Boolean)
          .join(' | ');
        const payload = {
          id,
          date,
          day: row.day,
          exercise: row.exercise,
          weight: set.weightLb,
          weightNote: row.weightNote || '',
          reps: set.reps ?? 'R: ' + set.right + ' / L: ' + set.left,
          notes,
        };
        result.push({ key, date, job, payload });
      }
    }
  }
  // A response can be lost after the server commits. Retry the original
  // snapshot even if the user cleared the slot while the request was in flight.
  const present = new Set(result.map((item) => item.key));
  for (const [key, job] of records) {
    const [date, group] = JSON.parse(key);
    if (group === 'writeback' && job?.payload && !present.has(key))
      result.push({ key, date, job, payload: null });
  }
  return result;
}

export function sessionSyncStatus(date) {
  const items = jobs().filter((item) => item.date === date);
  const counts = { pending: 0, synced: 0, failed: 0, changed: 0 };
  for (const { job, payload } of items) {
    if (job.state === 'synced' && JSON.stringify(payload) !== JSON.stringify(job.payload)) counts.changed++;
    else counts[job.state === 'sending' ? 'pending' : job.state]++;
  }
  const summary = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([k, n]) => n + ' ' + (k === 'changed' ? 'edited after sync' : k))
    .join(' · ');
  if (counts.changed) return summary + ' · Share corrections with TITAN.';
  if (counts.failed) return summary + ' · Check sync settings. Retry is automatic.';
  if (!syncSettings().url) return summary ? summary + ' · Set up sheet sync' : 'Sheet sync is off';
  return summary || 'Ready to sync logged sets';
}

let timer,
  running = false,
  rerun = false;
let refresh = () => {};
export function startSync(onStatus) {
  refresh = onStatus;
  scheduleSync();
}
export function scheduleSync(delay = 0) {
  clearTimeout(timer);
  timer = setTimeout(drain, delay);
}

async function drain() {
  if (running) {
    rerun = true;
    return;
  }
  if (!navigator.onLine || !syncSettings().url) return;
  running = true;
  let next = Infinity;
  try {
    for (const { key, job, payload } of jobs()) {
      if (records.get(key) !== job || job.state === 'synced') continue;
      const settings = syncSettings();
      if (!settings.url || !navigator.onLine) break;
      const wait = (job.retryAt || job.readyAt || 0) - Date.now();
      if (wait > 0) {
        next = Math.min(next, wait);
        continue;
      }
      const body = job.payload || payload;
      // Freeze the exact append before the first POST, including across reloads.
      save([[key, { ...job, state: 'sending', payload: body }]]);
      refresh();
      try {
        const response = await fetch(settings.url, {
          method: 'POST',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ key: settings.key, set: body }),
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) throw new Error('Sync failed');
        const ack = await response.json();
        if (!ack.ok || ack.id !== body.id) throw new Error('Set not acknowledged');
        save([[key, { state: 'synced', payload: body }]]);
      } catch {
        const attempts = (job.attempts || 0) + 1;
        const retry = Math.min(300000, 2000 * 2 ** Math.min(attempts - 1, 8));
        save([[key, { state: 'failed', payload: body, attempts, retryAt: Date.now() + retry }]]);
        next = Math.min(next, retry);
      }
      refresh();
    }
  } finally {
    running = false;
    if (rerun) {
      rerun = false;
      scheduleSync();
    } else if (Number.isFinite(next)) scheduleSync(next);
  }
}
