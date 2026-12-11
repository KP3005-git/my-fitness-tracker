import { lookup, normalize } from './model.js';

const dumbbellPresses = new Set([
  'dumbbell-bench-press',
  'incline-dumbbell-press',
  'seated-dumbbell-shoulder-press',
]);

export function movementExerciseId(ex, catalog) {
  const named = lookup({name:ex.name},catalog).id;
  const exercises = catalog?.exercises || {};
  let id = Object.hasOwn(exercises,named) ? named : ex.exerciseId;
  if (dumbbellPresses.has(named) && /\b(db|dumbbell)\b/.test(normalize(ex.name)) &&
      Object.hasOwn(exercises,ex.exerciseId)) {
    const given = exercises[ex.exerciseId];
    const incompatible = ex.exerciseId === 'iso-lateral-shoulder-press' ||
      /\b(machine|hammer strength|barbell)\b/.test(normalize(ex.exerciseId + ' ' + given.name));
    // Correct the media match only. The sheet ID still identifies the logged exercise.
    id = incompatible ? named : ex.exerciseId;
  }
  return id;
}

export function movementFor(ex, catalog, mapping, files) {
  const fallback = ex.laterality === 'unilateral' ? 'demos/placeholders/dumbbell.gif' : 'demos/placeholders/plates.gif';
  const override = ex.demoOverride?.trim() || '';
  const entry = key => Object.hasOwn(mapping,key) ? mapping[key] : null;
  const local = override.replace(/^\.?\/(?=demos\/)/,'');
  let matched = entry(override);
  if (!matched && files.has(local)) matched = Object.values(mapping).find(item => item.src === local) || {src:local};
  if (!matched && /^https:\/\//i.test(override)) {
    try { matched = {src:new URL(override).href,credit:'TITAN sheet override'}; } catch {}
  }
  matched ??= entry(movementExerciseId(ex, catalog));
  return {src:matched?.src || fallback, fallback,
    caption: matched ? [matched.credit,matched.license].filter(Boolean).join(' · ') || 'TITAN demo override.' :
      'Equipment placeholder · Demo pending.'};
}

// Steps belong to the movement the demo shows, which follows the exercise name
// when the sheet's Exercise ID points at a different lift.
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
export function movementSteps(ex, catalog) {
  const exercises = catalog?.exercises || {};
  const named = lookup({name: ex.name}, catalog).id;
  let steps;
  if (Object.hasOwn(exercises, named)) {
    // The name is a catalog exercise (or alias), so its own steps apply.
    steps = exercises[named].steps;
  } else {
    // The name is not cataloged. A guide keyed by the name covers lifts whose
    // sheet Exercise ID points at a different movement, so the fallback lift's
    // steps are never shown for them.
    const guide = catalog?.movementGuides?.[normalize(ex.name)];
    if (guide) steps = guide.steps;
    else if (ex.exerciseId && ex.exerciseId === named) steps = exercises[ex.exerciseId]?.steps;
  }
  if (!Array.isArray(steps) || !steps.length) return '';
  return '<ol class="movement-steps">' + steps.map((step) => '<li>' + escapeHtml(step) + '</li>').join('') + '</ol>';
}
