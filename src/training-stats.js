import { detailsOf, isAbsKey, validDate } from './model.js';
import { avatarXP } from './avatar-xp.js';

export const rules = {
  bodyweightLb: 210, heightIn: 74, waistIn: null,
  windowDays: 28, strengthGraceDays: 21, strengthDailyLoss: 0.003,
};

export const STRENGTH_TIERS = [
  {minimum: 0, label: 'Untrained'},
  {minimum: 12, label: 'Beginner'},
  {minimum: 25, label: 'Novice I'},
  {minimum: 37, label: 'Novice II'},
  {minimum: 50, label: 'Intermediate I'},
  {minimum: 62, label: 'Intermediate II'},
  {minimum: 75, label: 'Advanced'},
  {minimum: 88, label: 'Elite'},
];

export function tierFor(score) {
  return STRENGTH_TIERS.findLast(tier => score >= tier.minimum);
}

export function nextTier(score) {
  return STRENGTH_TIERS.find(tier => score < tier.minimum);
}

const bodyweightAnchors = new Map([
  ['bench-press', [1, 1.5]],
  ['deadlift', [1.75, 2.5]],
  ['barbell-squat', [1.5, 2]],
]);
const seedStandards = [
  ['bench-press', [153, 199, 254, 315, 380], 1],
  ['barbell-incline-bench', [138, 179, 228, 283, 340], 1],
  ['deadlift', [239, 312, 398, 494, 596], 1],
  ['seated-barbell-shoulder-press', [91, 123, 163, 207, 254], 1],
  ['lat-pull-down', [121, 161, 210, 264, 322], 0.5],
  ['close-grip-bench-press', [], 0],
  ['hack-squat', [], 0],
  ['leg-press', [], 0],
].map(([exerciseId, tiers, weight]) => ({exerciseId, tiers, weight}));

export const epley = (weight, reps) => weight > 0 && reps > 0 ? weight * (1 + reps / 30) : 0;
export const daysBetween = (later, earlier) => (Date.parse(later) - Date.parse(earlier)) / 86400000;
const decay = (days, grace, loss) => (1 - loss) ** Math.max(0, days - grace);

function tierScore(max, tiers) {
  const loads = [0, ...tiers];
  const points = [0, 10, 25, 50, 75, 90];
  const upper = loads.findIndex((load, i) => i > 0 && max <= load);
  if (upper > 0) {
    const lower = upper - 1;
    const fraction = (max - loads[lower]) / (loads[upper] - loads[lower]);
    return points[lower] + fraction * (points[upper] - points[lower]);
  }
  const elite = tiers.at(-1);
  return Math.min(100, 90 + 10 * (max - elite) / (0.15 * elite));
}

function anchoredTiers(tiers, [intermediateRatio, advancedRatio], bodyweightLb) {
  const [beginner, novice, intermediate, advanced, elite] = tiers;
  const newIntermediate = bodyweightLb * intermediateRatio;
  const newAdvanced = bodyweightLb * advancedRatio;
  const lowerScale = newIntermediate / intermediate;
  return [beginner * lowerScale, novice * lowerScale, newIntermediate, newAdvanced,
    elite * (newAdvanced / advanced)];
}

const clampScore = score => Math.min(100, Math.max(0, score));
const positive = value => Number.isFinite(value) && value > 0;

export function bodyScore({bodyweightLb, heightIn, waistIn} = {}) {
  const height = positive(heightIn) ? heightIn : rules.heightIn;
  if (positive(waistIn)) {
    const ratio = waistIn / height;
    return clampScore(100 * (0.60 - ratio) / (0.60 - 0.45));
  }
  const weight = positive(bodyweightLb) ? bodyweightLb : rules.bodyweightLb;
  const bmi = 703 * weight / height ** 2;
  return clampScore(100 * Math.min((bmi - 18) / 4, (35 - bmi) / 8));
}

function loggedRows(history, asOf) {
  return history.filter(row => row && validDate(row.date) && row.date <= asOf &&
    (Array.isArray(row.setDetails) || Array.isArray(row.reps) ||
      (Array.isArray(row.reps?.left) && Array.isArray(row.reps?.right))))
    .map(row => ({date: row.date, exerciseId: row.exerciseId, key: row.key, sets: detailsOf(row), setCount: row.sets}))
    .filter(row => row.sets.length || row.setCount > 0);
}

function strengthScore(rows, asOf, settings, standards) {
  if (!rows.length) return 0;
  const hasSheetStandards = Boolean(standards?.length);
  const bodyweightLb = positive(settings.bodyweightLb) ? settings.bodyweightLb : rules.bodyweightLb;
  const loadScale = hasSheetStandards ? 1 : rules.bodyweightLb / bodyweightLb;
  const scoredLifts = new Map((hasSheetStandards ? standards : seedStandards)
    .filter(lift => lift.weight > 0).map(lift => [lift.exerciseId, lift]));
  const latest = rows.reduce((d, r) => r.date > d ? r.date : d, '');
  const idle = daysBetween(asOf, latest);
  const best = new Map();
  for (const row of rows) {
    if (daysBetween(latest, row.date) >= settings.windowDays || !scoredLifts.has(row.exerciseId)) continue;
    for (const set of row.sets) {
      if (!set) continue;
      // A per-side standard gets a per-side e1RM.
      const reps = set.reps ?? Math.max(set.left || 0, set.right || 0);
      const max = epley(set.weightLb, reps);
      if (max > (best.get(row.exerciseId) || 0)) best.set(row.exerciseId, max);
    }
  }
  let weightedScore = 0, totalWeight = 0;
  for (const [exerciseId, max] of best) {
    const {tiers, weight} = scoredLifts.get(exerciseId);
    const ratios = bodyweightAnchors.get(exerciseId);
    const score = ratios
      ? tierScore(max, anchoredTiers(tiers, ratios, bodyweightLb))
      : tierScore(max * loadScale, tiers);
    weightedScore += weight * score;
    totalWeight += weight;
  }
  return clampScore((totalWeight ? weightedScore / totalWeight : 0) *
    decay(idle, settings.strengthGraceDays, settings.strengthDailyLoss));
}

export function trainingStats(history, asOf, {config, standards, plannedExercises, xpHistory = history} = {}) {
  const settings = {...rules, ...config};
  const rows = loggedRows(history, asOf);
  const xpRows = xpHistory === history ? rows : loggedRows(xpHistory, asOf);
  return {
    ...avatarXP(xpRows, asOf, plannedExercises),
    strength: strengthScore(rows.filter(row => !isAbsKey(row.key)), asOf, settings, standards),
    body: bodyScore(settings),
    needsWaist: !positive(settings.waistIn),
  };
}
