import { fieldKey, records, save, readSessions } from './storage.js';
import { detailsOf, summarizeSets, toLocalRow } from './model.js';

const settingsKey = fieldKey('settings', 'sheetWriter');
const jobKey = (date, id) => fieldKey(date, 'writeback', id);
const setId = (date, lift, number) => 'titan:' + JSON.stringify([date, lift, number]);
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
  const id = setId(date, liftKey, Number(index) + 1);
  const key = jobKey(date, id);
  const current = records.get(key);
  if (current?.payload) return [];
  return [[key, { state: 'pending', readyAt: Date.now() + 2500 }]];
}

const sameSet = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const needsSync = ({ job, payload }) => job.state !== 'synced' || !sameSet(job.payload, payload);
const eligibleAt = ({ job, payload }) =>
  (sameSet(job.payload, payload) && job.retryAt) || job.readyAt || 0;

function jobs() {
  const result = new Map();
  for (const [key, job] of records) {
    const [date, group, id] = JSON.parse(key);
    if (group === 'writeback' && job?.payload)
      result.set(key, { key, date, job, payload: { id, date, removed: true } });
  }
  const sessions = readSessions();
  for (const [date, session] of sessions) {
    for (const lift of session.lifts.values()) {
      const row = toLocalRow(date, '', lift);
      if (!row) continue;
      for (const set of row.setDetails) {
        const id = setId(date, lift.meta.key, set.set);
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
        result.set(key, { key, date, job, payload });
      }
    }
  }
  return result;
}

// Mask locally cleared sets while the last fetched Log still contains them.
export function currentLog(entries) {
  const queue = jobs();
  return entries.flatMap((entry) => {
    if (!entry.key) return [entry];
    const sets = detailsOf(entry);
    const active = sets.filter(({ set }) =>
      !queue.get(jobKey(entry.date, setId(entry.date, entry.key, set)))?.payload.removed,
    );
    if (active.length === sets.length) return [entry];
    return active.length ? [{ ...entry, ...summarizeSets(active, !Array.isArray(entry.reps)) }] : [];
  });
}

export function hasSessionSync(date) {
  return [...jobs().values()].some((item) => item.date === date);
}

export function sessionSyncStatus(date) {
  const items = [...jobs().values()].filter((item) => item.date === date);
  const counts = { pending: 0, synced: 0, failed: 0, changed: 0 };
  for (const { job, payload } of items) {
    if (job.state === 'synced' && !sameSet(payload, job.payload)) counts.changed++;
    else counts[job.state === 'sending' ? 'pending' : job.state]++;
  }
  const summary = Object.entries(counts)
    .filter(([, n]) => n)
    .map(([k, n]) => n + ' ' + (k === 'changed' ? 'edited · pending sync' : k))
    .join(' · ');
  if (counts.failed) return summary + ' · Check sync settings. Retry is automatic.';
  if (!syncSettings().url) return summary ? summary + ' · Set up sheet sync' : 'Sheet sync is off';
  return summary || 'Ready to sync logged sets';
}

let timer, running, queueVersion = 0;
let refresh = () => {};
export function startSync(onStatus) {
  refresh = onStatus;
  scheduleSync();
}
export function scheduleSync(delay = 0) {
  queueVersion++;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (running) {
      await running;
      scheduleSync();
    } else {
      await run();
    }
  }, delay);
}

export async function syncNow(date) {
  while (running) await running;
  if (!syncSettings().url) return 'Set up sheet sync first.';
  if (!navigator.onLine) return 'Offline · queued for reconnect.';
  const { synced, failed } = await run({ force: true, date });
  return [synced && synced + ' synced', failed && failed + ' failed'].filter(Boolean).join(' · ') ||
    'No sets to sync.';
}

function run(options) {
  running = drain(options).finally(() => { running = undefined; });
  return running;
}

async function drain({ force = false, date } = {}) {
  const result = { synced: 0, failed: 0 };
  if (!navigator.onLine || !syncSettings().url) return result;
  let queue = jobs(), version = queueVersion;
  for (const key of queue.keys()) {
    if (version !== queueVersion) {
      queue = jobs();
      version = queueVersion;
    }
    const item = queue.get(key);
    if (!item) continue;
    const { job, payload } = item;
    if ((date && item.date !== date) || records.get(key) !== job || !needsSync(item)) continue;
    const settings = syncSettings();
    if (!settings.url || !navigator.onLine) break;
    if (!force && eligibleAt(item) > Date.now()) continue;

    // Retry unchanged operations with the same revision. A newer revision
    // protects an edit from an earlier request arriving late at the sheet.
    const revision = job.revision && sameSet(job.payload, payload)
      ? job.revision
      : Math.max(Date.now(), (job.revision || 0) + 1);
    const sending = { ...job, state: 'sending', payload, revision };
    save([[key, sending]]);
    refresh();
    try {
      const response = await fetch(settings.url, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ key: settings.key, set: payload, revision }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error('Sync failed');
      const ack = await response.json();
      if (!ack.ok || ack.id !== payload.id || ack.revision !== revision)
        throw new Error('Set not acknowledged');
      if (records.get(key) === sending)
        save([[key, { state: 'synced', payload, revision }]]);
      result.synced++;
    } catch {
      const attempts = (job.attempts || 0) + 1;
      const retry = Math.min(300000, 2000 * 2 ** Math.min(attempts - 1, 8));
      if (records.get(key) === sending)
        save([[key, { state: 'failed', payload, revision, attempts, retryAt: Date.now() + retry }]]);
      result.failed++;
    }
    refresh();
  }
  if (navigator.onLine && syncSettings().url) {
    const next = Math.min(...[...jobs().values()].filter(needsSync).map(eligibleAt));
    if (Number.isFinite(next)) scheduleSync(Math.max(0, next - Date.now()));
  }
  return result;
}
