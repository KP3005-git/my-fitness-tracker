import { fieldKey, records, save, readSessions, readWeekendRuns } from './storage.js';
import { detailsOf, isAbsKey, sameSetDetails, summarizeSets, toLocalRow } from './model.js';
import { isWeekend, runId, runPayload, validateRun } from './weekend-runs.js';

const runKey = date => fieldKey(date, 'weekendRun');
const settingsKey = fieldKey('settings', 'sheetWriter');
const jobKey = (date, id) => fieldKey(date, 'writeback', id);
const setId = (date, lift, number) => 'titan:' + JSON.stringify([date, lift, number]);
const originKey = (date, lift, number) => fieldKey(date, 'setOrigin', lift, number);
const writeId = (date, lift, number) => records.get(originKey(date, lift, number)) || setId(date, lift, number);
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
  const id = writeId(date, liftKey, Number(index) + 1);
  const key = jobKey(date, id);
  const current = records.get(key);
  if (current) return [];
  return [[key, { state: 'pending', readyAt: Date.now() + 2500 }]];
}

const sameSet = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const needsSync = ({ job, payload }) => job.state !== 'synced' || !sameSet(job.payload, payload);
const eligibleAt = ({ job, payload }) =>
  (sameSet(job.payload, payload) && job.retryAt) || job.readyAt || 0;

function setPayload(row, set, id, previous) {
  const original = previous && !previous.removed ? previous : row;
  return {
    id,
    date: row.date,
    day: original.day,
    exercise: row.exerciseEdited ? row.exercise : original.exercise,
    weight: set.weightLb,
    weightNote: original.weightNote || '',
    reps: set.reps ?? 'R: ' + set.right + ' / L: ' + set.left,
    notes: [row.swappedFrom && 'swapped from ' + row.swappedFrom,
      set.acceptedNotes, row.notes, set.rightNote && 'Right: ' + set.rightNote, set.leftNote && 'Left: ' + set.leftNote]
      .filter(Boolean).join(' | '),
  };
}

// Store the run and its writeback enrollment together, including offline deletions.
export function saveWeekendRun(date, run) {
  if (!isWeekend(date)) throw new Error('Choose a Saturday or Sunday.');
  const value = run == null ? null : validateRun(date, run.distance, run.time, run.notes);
  const key = jobKey(date, runId(date));
  const previous = records.get(key);
  save([[runKey(date), value], [key, {
    ...previous, state: 'pending', removeRequested: !value, readyAt: Date.now(),
  }]]);
  scheduleSync();
}

// Hydrate accepted runs and tombstones. Pending device edits keep priority,
// but advance their observed revision so the next write can supersede the sheet.
export function reconcileWeekendRuns(runs) {
  const updates = [];
  for (const remote of runs) {
    const { date, revision = 0 } = remote;
    const key = jobKey(date, runId(date)), job = records.get(key);
    const local = records.get(runKey(date));
    const value = remote.removed ? null : validateRun(date, remote.distance, remote.time, remote.notes);
    const payload = runPayload(date, value);
    const desired = runPayload(date, local);
    if (job && revision < Math.max(job.revision || 0, job.seenRevision || 0)) continue;
    if (job && needsSync({ job, payload: desired }) && !sameSet(desired, payload)) {
      if (revision > Math.max(job.revision || 0, job.seenRevision || 0))
        updates.push([key, { ...job, seenRevision: revision }]);
      continue;
    }
    if (job?.state === 'synced' && revision === job.revision) continue;
    updates.push([runKey(date), value], [key, { state: 'synced', payload, revision }]);
  }
  if (updates.length) save(updates);
}

function jobs(sessions = readSessions()) {
  const result = new Map();
  for (const [key, job] of records) {
    const [date, group, id] = JSON.parse(key);
    if (group === 'writeback' && (job?.payload || job?.removeRequested))
      result.set(key, { key, date, job, payload: { id, date, removed: true } });
  }
  for (const [date, run] of readWeekendRuns()) {
    const id = runId(date), key = jobKey(date, id), job = records.get(key);
    if (job) result.set(key, { key, date, job, payload: runPayload(date, run) });
  }
  for (const [date, session] of sessions) {
    for (const lift of session.lifts.values()) {
      const row = toLocalRow(date, '', lift);
      if (!row) continue;
      for (const set of row.setDetails) {
        const id = writeId(date, lift.meta.key, set.set);
        const key = jobKey(date, id),
          job = records.get(key);
        if (!job || !completeSet(set)) continue;
        result.set(key, { key, date, job, payload: setPayload(row, set, id, job.payload) });
      }
    }
  }
  return result;
}

function origins() {
  const result = new Map();
  for (const [field, id] of records) {
    const [, group, lift] = JSON.parse(field);
    if (group === 'setOrigin' && id) result.set(id, lift);
  }
  return result;
}

// Project the sheet's immutable Set IDs onto today's lift keys and hide queued removals.
export function currentLog(entries) {
  const queue = jobs();
  const aliases = origins(), groups = new Map(), rows = [];
  for (const entry of entries) {
    if (!entry.key) { rows.push(entry); continue; }
    for (const set of detailsOf(entry)) {
      const id = setId(entry.date, entry.key, set.set);
      const item = queue.get(jobKey(entry.date, id));
      if (item?.payload.removed &&
          !(item.job.state === 'synced' && (entry.setWrites?.[set.set]?.revision || 0) > item.job.revision))
        continue;
      const key = aliases.get(id) || entry.key;
      const groupKey = fieldKey(entry.date, key);
      if (!groups.has(groupKey)) groups.set(groupKey, { ...entry, key, setDetails: [] });
      groups.get(groupKey).setDetails.push(set);
    }
  }
  for (const group of groups.values())
    rows.push({ ...group, ...summarizeSets(group.setDetails, !Array.isArray(group.reps)) });
  return rows;
}

const completeSet = (set) => set.reps != null || (set.right != null && set.left != null);

function logSets(entries) {
  return new Map(entries.filter(row => row.key).flatMap(row => detailsOf(row).map(set => [
    setId(row.date, row.key, set.set), { row, set, ...row.setWrites?.[set.set] },
  ])));
}

// An explicit swap also edits tracker-owned Log sets from another device.
// Preserve each accepted set's values and revision. A local draft or deletion wins.
export function enrollSwapSets(date, plan, lift, history) {
  const updates = [];
  const local = lift && toLocalRow(date, '', lift);
  for (const set of local?.setDetails || []) updates.push(...enrollSet(date, plan.key, set.set - 1));
  const logged = history.find(row => row.date === date && row.key === plan.key && row.setWrites);
  if (!logged) return updates;
  for (const set of detailsOf(logged)) {
    const slot = String(set.set - 1);
    const accepted = logged.setWrites[set.set];
    const id = writeId(date, plan.key, set.set);
    const key = jobKey(date, id);
    if (!accepted || !completeSet(set) || records.get(key) || lift?.slots[slot]) continue;
    const notes = accepted.notes || '';
    const marker = 'swapped from ' + plan.name;
    const userNotes = notes === marker ? '' : notes.startsWith(marker + ' | ')
      ? notes.slice(marker.length + 3) : notes;
    const fields = { weight: set.weightLb ?? '', reps: set.reps, right: set.right, left: set.left,
      acceptedNotes: userNotes };
    for (const [field, value] of Object.entries(fields)) {
      if (value != null) updates.push([fieldKey(date, 'lift', plan.key, field, slot), String(value)]);
    }
    const payload = setPayload({ ...logged, notes, weightNote: accepted.weightNote }, set, id);
    updates.push([key, { state: 'synced', payload, revision: accepted.revision }]);
  }
  return updates;
}

function moveLift(date, lift, target, destination, observed) {
  const from = lift.meta.key, to = target.key;
  const row = toLocalRow(date, '', lift), existing = destination && toLocalRow(date, '', destination);
  const oldSets = new Map((row?.setDetails || []).map(set => [set.set, set]));
  const newSets = new Map((existing?.setDetails || []).map(set => [set.set, set]));
  for (const [number, set] of oldSets) {
    if (newSets.has(number) && !sameSetDetails(set, newSets.get(number))) return;
  }
  const fields = [];
  const numbers = new Set();
  for (const [key, value] of records) {
    const [day, group, item, field, slot] = JSON.parse(key);
    if (day !== date || value == null) continue;
    if (group === 'writeback') {
      const [, , number] = JSON.parse(item.slice(6));
      if (writeId(date, from, number) === item) numbers.add(number);
    }
    if (item !== from) continue;
    if (group === 'setOrigin') numbers.add(field);
    if (group !== 'lift') continue;
    if (slot != null) numbers.add(Number(slot) + 1);
    const next = fieldKey(date, 'lift', to, field, slot ?? null);
    // Preserve both inputs if two independently edited lift entries disagree.
    const current = field === 'meta' ? destination?.meta : records.get(next);
    if (field !== 'meta' && current != null && current !== '' && value !== '' &&
        String(current) !== String(value)) return;
    if (field === 'meta') {
      fields.push([fieldKey(date, 'lift', to, 'meta'), { ...lift.meta, ...current, ...target }]);
    } else if (current == null || current === '') {
      fields.push([next, value]);
    }
    fields.push([key, null]);
  }
  for (const number of numbers) {
    const oldId = writeId(date, from, number), newId = writeId(date, to, number);
    const oldKey = jobKey(date, oldId), newKey = jobKey(date, newId);
    const oldJob = records.get(oldKey), newJob = records.get(newKey);
    if (oldId !== newId && oldSets.has(number) && (newJob?.removeRequested || newJob?.payload?.removed))
      return;
    const oldKnown = oldJob?.payload || oldJob?.removeRequested || observed.has(oldId) ||
      oldId !== setId(date, from, number);
    const newKnown = newJob?.payload || newJob?.removeRequested || observed.has(newId) ||
      newId !== setId(date, to, number);
    if (oldId !== newId && oldKnown && newKnown) return;
    const id = oldKnown ? oldId : newId;
    fields.push([originKey(date, from, number), null]);
    fields.push([originKey(date, to, number), id === setId(date, to, number) ? null : id]);
    if (oldJob && oldKey !== jobKey(date, id)) {
      if (!newJob) fields.push([newKey, oldJob]);
      fields.push([oldKey, null]);
    } else if (newJob && newId !== id) {
      fields.push([newKey, null]);
    }
    const old = oldSets.get(number), slot = String(number - 1);
    if (old && !newSets.has(number) && lift.slots[slot].weight === undefined)
      fields.push([fieldKey(date, 'lift', to, 'weight', slot), old.weightLb ?? '']);
  }
  save(fields);
  return true;
}

const sameExercise = (a, b) => a.exerciseId === b.exerciseId && isAbsKey(a.key) === isAbsKey(b.key);

function matchingLog(row, entry) {
  if (!entry.key || row.date !== entry.date || !sameExercise(row, entry)) return false;
  const logged = new Map(detailsOf(entry).map(set => [set.set, set]));
  const overlap = row.setDetails.filter(set => logged.has(set.set));
  return overlap.length > 0 && overlap.every(set => sameSetDetails(set, logged.get(set.set)));
}

function linkLogRows(day, lifts, entries, observed, programmedKeys) {
  const rows = lifts.map(lift => toLocalRow(day, '', lift)).filter(Boolean);
  for (const row of rows) {
    // Equal reps and loads under the replacement name could belong to another
    // lift. A swap keeps the enrolled ID or an already established origin.
    if (row.exerciseEdited) continue;
    const matches = entries.filter(entry =>
      !(programmedKeys.has(row.key) && programmedKeys.has(entry.key)) && matchingLog(row, entry));
    // The existing key is authoritative. Use matching sets only to unambiguously link an older key.
    if (entries.some(entry => entry.key === row.key) || matches.length !== 1) continue;
    const [entry] = matches;
    if (rows.some(other => other !== row && (other.key === entry.key || matchingLog(other, entry)))) continue;
    const aliases = origins(), updates = [];
    let conflict = false;
    for (const set of detailsOf(entry)) {
      const id = setId(day, entry.key, set.set);
      const origin = writeId(day, row.key, set.set);
      const key = jobKey(day, origin), job = records.get(key);
      if (id === origin) continue;
      const targetJob = records.get(jobKey(day, id));
      if (job?.payload || job?.removeRequested || observed.has(origin) || aliases.has(id) ||
          targetJob?.removeRequested || targetJob?.payload?.removed) {
        conflict = true;
        break;
      }
      updates.push([originKey(day, row.key, set.set), id]);
      if (job) {
        const next = jobKey(day, id);
        if (!records.get(next)) updates.push([next, job]);
        updates.push([key, null]);
      }
    }
    if (!conflict && updates.length) save(updates);
  }
}

export function reconcileEntries(date, program, entries) {
  const moved = new Map();
  const observed = logSets(entries);
  const logByDate = new Map();
  for (const entry of entries) {
    if (!logByDate.has(entry.date)) logByDate.set(entry.date, []);
    logByDate.get(entry.date).push(entry);
  }
  for (const [day, session] of readSessions()) {
    const lifts = [...session.lifts.values()].filter(lift => lift.meta);
    const planned = day === date ? program : [];
    const programmedKeys = new Set(planned.map(item => item.key));
    const log = logByDate.get(day) || [];
    let stored = session.lifts;
    for (const lift of lifts) {
      const { key, laterality } = lift.meta;
      if (programmedKeys.has(key)) continue;
      const row = toLocalRow(day, '', lift);
      const candidates = planned.filter(item => sameExercise(item, lift.meta) && item.laterality === (laterality || 'bilateral'));
      if (!candidates.length) continue;
      const alternatives = lifts.filter(item => sameExercise(item.meta, lift.meta) && !programmedKeys.has(item.meta.key));
      const matches = row ? log.filter(entry => matchingLog(row, entry)) : [];
      const target = candidates.length === 1 && alternatives.length === 1 ? candidates[0] :
        matches.length === 1 && alternatives.length === 1 ? candidates.find(item => item.key === matches[0].key) : null;
      if (target && moveLift(day, lift, target, stored.get(target.key), observed)) {
        moved.set(key, target.key);
        stored = readSessions().get(day).lifts;
      }
    }
    linkLogRows(day, [...stored.values()], log, observed, programmedKeys);
  }

  const updates = [];
  for (const [day, session] of readSessions()) {
    for (const lift of session.lifts.values()) {
      const row = toLocalRow(day, '', lift);
      for (const set of row?.setDetails || []) {
        if (!completeSet(set)) continue;
        const id = writeId(day, row.key, set.set);
        const logged = observed.get(id);
        if (!logged || (!row.exerciseEdited && logged.row.exerciseId !== row.exerciseId)) continue;
        const key = jobKey(day, id), job = records.get(key);
        const revision = Math.max(logged.revision || 0, job?.revision || 0);
        const payload = setPayload(row, set, id, job?.payload);
        const matches = (!row.exerciseEdited || logged.row.exercise === payload.exercise) &&
          sameSetDetails(set, logged.set) &&
          (logged.notes ?? logged.row.notes ?? '') === payload.notes &&
          (logged.weightNote ?? logged.row.weightNote ?? '') === payload.weightNote;
        if (job?.removeRequested || job?.payload?.removed) continue;
        const confirmsRevision = !job?.revision || logged.revision >= job.revision ||
          (!logged.revision && sameSet(job.payload, payload));
        if (matches && confirmsRevision) {
          if (job?.state !== 'synced' || !sameSet(job.payload, payload) || job.revision !== revision)
            updates.push([key, { state: 'synced', payload, revision }]);
        } else if (job && revision > Math.max(job.revision || 0, job.seenRevision || 0)) {
          updates.push([key, { ...job, seenRevision: revision }]);
        }
      }
    }
  }
  if (updates.length) save(updates);
  return moved;
}

export function deletion(date, entries, { lift, set, wholeWorkout }) {
  const fields = [], removals = new Map();
  const aliases = origins();
  const inScope = (key, number) => wholeWorkout || (lift === key && (set == null || set === number));
  for (const [key, value] of records) {
    const [day, group, item, , slot] = JSON.parse(key);
    if (day !== date || value == null) continue;
    if (group === 'weekendRun' && wholeWorkout) fields.push([key, null]);
    if (group === 'lift' && inScope(item, slot == null ? null : Number(slot) + 1))
      fields.push([key, null]);
    if (group === 'writeback') {
      const [, origin, number] = JSON.parse(item.slice(6));
      if (inScope(aliases.get(item) || origin, number) &&
          (value.state !== 'synced' || !value.payload?.removed))
        removals.set(item, Math.max(value.revision || 0, value.seenRevision || 0));
    }
  }
  for (const [id, logged] of logSets(entries)) {
    if (logged.row.date !== date || !inScope(aliases.get(id) || logged.row.key, logged.set.set)) continue;
    const job = records.get(jobKey(date, id));
    if (job?.state === 'synced' && job.payload?.removed && (logged.revision || 0) <= job.revision) continue;
    removals.set(id, Math.max(removals.get(id) || 0, logged.revision || 0, job?.revision || 0));
  }
  return {
    hasEntries: fields.length > 0 || removals.size > 0,
    marksLog: removals.size > 0,
    apply() {
      for (const [id, revision] of removals) {
        const key = jobKey(date, id);
        const job = records.get(key);
        fields.push([key, { state: 'pending', ...job, removeRequested: true, seenRevision: revision,
          ...(job?.payload?.removed && revision > job.revision ? { state: 'pending' } : {}) }]);
      }
      save(fields);
      scheduleSync();
    },
  };
}

export function onDeleteConfirmation(dialog, apply) {
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'delete') apply();
  }, { once: true });
}

export function hasSessionSync(date) {
  return [...jobs().values()].some((item) => item.date === date);
}

export function liftIsSynced(row) {
  return detailsOf(row).every(set => {
    const id = writeId(row.date, row.key, set.set);
    const job = records.get(jobKey(row.date, id));
    return job?.state === 'synced' && sameSet(job.payload, setPayload(row, set, id, job.payload));
  });
}

export function sessionSyncStatus(date) {
  const sessions = readSessions(), queue = jobs(sessions);
  const items = [...queue.values()].filter((item) => item.date === date);
  const counts = { pending: 0, synced: 0, failed: 0, changed: 0 };
  for (const { job, payload } of items) {
    if (job.state === 'synced' && !sameSet(payload, job.payload)) counts.changed++;
    else counts[job.state === 'sending' ? 'pending' : job.state]++;
  }
  let local = 0;
  for (const lift of sessions.get(date)?.lifts.values() || []) {
    const row = toLocalRow(date, '', lift);
    for (const set of row?.setDetails || []) {
      const item = queue.get(jobKey(date, writeId(date, row.key, set.set)));
      if (!item || item.payload.removed) local++;
    }
  }
  const summary = [...Object.entries(counts), ['on device', local]]
    .filter(([, n]) => n)
    .map(([k, n]) => n + ' ' + (k === 'changed' ? 'edited · pending sync' : k))
    .join(' · ');
  if (!navigator.onLine && counts.pending + counts.failed + counts.changed)
    return summary + ' · Offline, queued for reconnect';
  if (counts.failed) return summary + ' · Check sync settings. Retry is automatic.';
  if (!syncSettings().url && counts.changed + counts.pending) return summary + ' · Set up sheet sync';
  return summary || (syncSettings().url ? 'Ready to sync logged sets' : 'Sheet sync is off');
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
    const revision = job.revision && job.revision >= (job.seenRevision || 0) && sameSet(job.payload, payload)
      ? job.revision
      : Math.max(Date.now(), Math.max(job.revision || 0, job.seenRevision || 0) + 1);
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
