import { detailsOf, validDate } from './model.js';

export const rules = {
  bodyweightLb: 210, age: 26, sex: 'male',
  windowDays: 28, weeklyVolume: 45000, weeklySessions: 4, volumeShare: 0.7,
  strengthGraceDays: 21, strengthDailyLoss: 0.003, sizeGraceDays: 56, sizeDailyLoss: 0.0015,
  pointsPerLevel: 5, minLiftsForStrength: 2, staleDays: 3,
};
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

export function trainingStats(history, asOf, {config, standards, bodyweightLb} = {}) {
  const rows = history.filter(r => r && validDate(r.date) && r.date <= asOf &&
    (Array.isArray(r.setDetails) || Array.isArray(r.reps) || (Array.isArray(r.reps?.left) && Array.isArray(r.reps?.right))));
  if (!rows.length) return null;
  const settings = {...rules, ...config};
  const hasSheetStandards = Boolean(standards?.length);
  const referenceLb = hasSheetStandards ? settings.bodyweightLb : rules.bodyweightLb;
  // Compare bodyweight ratios by putting e1RMs on the same basis as the tiers.
  const loadScale = referenceLb / (bodyweightLb ?? settings.bodyweightLb);
  const scoredLifts = new Map((hasSheetStandards ? standards : seedStandards)
    .filter(lift => lift.weight > 0).map(lift => [lift.exerciseId, lift]));
  const latest = rows.reduce((d, r) => r.date > d ? r.date : d, '');
  const idle = daysBetween(asOf, latest);
  const best = new Map(), sessions = new Set();
  let volume = 0;
  for (const row of rows) {
    if (daysBetween(latest, row.date) >= settings.windowDays) continue;
    sessions.add(row.date);
    const standard = scoredLifts.get(row.exerciseId);
    for (const set of detailsOf(row)) {
      if (!set || !(set.weightLb > 0)) continue;
      const reps = set.reps ?? ((set.left || 0) + (set.right || 0));
      if (!(reps > 0)) continue;
      volume += reps * set.weightLb;
      if (!standard) continue;
      // A per-side standard gets a per-side e1RM. Only Size sums the two sides' reps.
      const strengthReps = set.reps ?? Math.max(set.left || 0, set.right || 0);
      const max = epley(set.weightLb, strengthReps);
      if (max > (best.get(row.exerciseId) || 0)) best.set(row.exerciseId, max);
    }
  }
  let weightedScore = 0, totalWeight = 0;
  for (const [exerciseId, max] of best) {
    const {tiers, weight} = scoredLifts.get(exerciseId);
    weightedScore += weight * tierScore(max * loadScale, tiers);
    totalWeight += weight;
  }
  const weeks = settings.windowDays / 7;
  const strength = (totalWeight ? weightedScore / totalWeight : 0) *
    decay(idle, settings.strengthGraceDays, settings.strengthDailyLoss);
  const size = 100 * (Math.min(1, volume / (weeks * settings.weeklyVolume)) * settings.volumeShare +
    Math.min(1, sessions.size / (weeks * settings.weeklySessions)) * (1 - settings.volumeShare)) *
    decay(idle, settings.sizeGraceDays, settings.sizeDailyLoss);
  const points = (strength + size) / 2;
  return { strength, size, level: 1 + Math.floor(points / settings.pointsPerLevel),
    xp: Math.floor(100 * (points % settings.pointsPerLevel) / settings.pointsPerLevel),
    stage: Math.min(4, Math.floor(size / 20)) };
}
