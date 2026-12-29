import { enrollSwapSets } from './sync.js';
import { fieldKey, readSessions, save } from './storage.js';
import { isAbsKey, lastLoggedWeight, lookup, normalize, toLocalRow } from './model.js';

const recentKey = plan => 'mft:swaps:' + (plan.exerciseId || normalize(plan.name));

function pastSwaps(plan) {
  try {
    const names = JSON.parse(localStorage.getItem(recentKey(plan)));
    if (Array.isArray(names)) return names.filter(name => typeof name === 'string' && name.trim());
  } catch {}
  return [];
}

function rememberSwap(plan, name) {
  const recent = pastSwaps(plan).filter(old => normalize(old) !== normalize(name));
  try {
    localStorage.setItem(recentKey(plan), JSON.stringify([name, ...recent]));
  } catch {} // Suggestions are optional even when device storage is full.
}

export function swapChoices(plan, catalog = {}, query = '') {
  const exercises = catalog.exercises || {};
  const library = Object.values(exercises);
  const source = lookup(plan, catalog);
  const muscle = source.primaryMuscle;
  const seen = new Set([normalize(plan.name), normalize(source.name)]);
  function distinct(names) {
    const choices = [];
    for (const name of names) {
      const key = normalize(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      choices.push(name);
    }
    return choices;
  }
  if (query.trim()) {
    const term = normalize(query);
    const aliases = Object.entries(catalog.lookup || {})
      .filter(([name]) => normalize(name).includes(term))
      .map(([, id]) => exercises[id]?.name).filter(Boolean);
    const matches = library.filter(ex => [ex.name, ...(ex.aliases || [])]
      .some(name => normalize(name).includes(term)));
    return { results: distinct([...matches.map(ex => ex.name), ...aliases]) };
  }
  const suggestions = [
    ...(plan.swap || '').replace(/^\s*swap\s*:/i, '').split(/[;,/]|\bor\b/i),
    ...(plan.alternatives || '').split(';'),
  ].map(s => s.trim()).filter(Boolean);
  return {
    recent: distinct(pastSwaps(plan)),
    titan: distinct(suggestions.map(name => lookup({ name }, catalog).name || name)),
    muscle: distinct(library.filter(ex => muscle && ex.primaryMuscle === muscle).map(ex => ex.name)),
    library: distinct(library.map(ex => ex.name)),
  };
}

// Keep the planned metadata for program reconciliation and the original set key.
export function sessionExercise(plan, lift) {
  const planned = { ...lift?.meta, ...plan };
  if (!lift?.swapTo) return planned;
  return {
    ...planned, ...lift.swapTo, planned,
    demoOverride: lift.swapTo.demo,
    weightNote: '', cues: '', goal: '', lastSession: '', sideNote: '',
  };
}

export function changeSwap(date, plan, name, catalog, history) {
  const metaKey = fieldKey(date, 'lift', plan.key, 'meta');
  const lift = readSessions().get(date)?.lifts.get(plan.key);
  const fields = enrollSwapSets(date, plan, lift, history);
  if (!lift?.meta) fields.push([metaKey, plan]);
  const ref = lookup({ name }, catalog);
  const replacement = ref.name || name;
  const normalizedName = normalize(replacement);
  const last = history.findLast(row => row.date < date && !isAbsKey(row.key) &&
    (row.exerciseId === ref.id || normalize(row.exercise) === normalizedName) &&
    lastLoggedWeight(row) != null);
  const weightLb = last && lastLoggedWeight(last);
  fields.push([fieldKey(date, 'lift', plan.key, 'swapTo'), {
    name: replacement, exerciseId: ref.id, demo: ref.demo, weightLb: weightLb ?? plan.weightLb,
  }]);
  save(fields);
  rememberSwap(plan, replacement);
}

export function undoSwap(date, lift, confirmed = false) {
  if (!confirmed && toLocalRow(date, '', lift)) return false;
  // An explicit undo overrides a previous writeback's exercise on every retry.
  save([[fieldKey(date, 'lift', lift.meta.key, 'swapTo'), false]]);
  return true;
}
