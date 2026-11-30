import { detailsOf, validDate } from './model.js';

export const rules = {
  windowDays: 28, weeklyVolume: 45000, weeklySessions: 4, volumeShare: 0.7,
  strengthGrace: 21, strengthDailyLoss: 0.003, sizeGrace: 56, sizeDailyLoss: 0.0015,
  pointsPerLevel: 5, stages: 5,
  coreLb: {'barbell-incline-bench': 225, 'bench-press': 275, deadlift: 405, 'lat-pull-down': 220,
    'hack-squat': 405, 'leg-press': 540, 'seated-barbell-shoulder-press': 155, 'close-grip-bench-press': 225}
};
export const epley = (weight, reps) => weight > 0 && reps > 0 ? weight * (1 + reps / 30) : 0;
const dayNumber = date => Date.parse(date + 'T00:00:00Z') / 86400000;
const decay = (days, grace, loss) => (1 - loss) ** Math.max(0, days - grace);

export function trainingStats(history, asOf) {
  const rows = history.filter(r => r && validDate(r.date) && r.date <= asOf &&
    (Array.isArray(r.setDetails) || Array.isArray(r.reps) || (Array.isArray(r.reps?.left) && Array.isArray(r.reps?.right))));
  if (!rows.length) return null;
  const latest = rows.reduce((d, r) => r.date > d ? r.date : d, '');
  const idle = dayNumber(asOf) - dayNumber(latest);
  const best = new Map(), sessions = new Set();
  let volume = 0;
  for (const row of rows) {
    if (dayNumber(latest) - dayNumber(row.date) >= rules.windowDays) continue;
    sessions.add(row.date);
    for (const set of detailsOf(row)) {
      if (!set || !(set.weightLb > 0)) continue;
      const reps = set.reps ?? ((set.left || 0) + (set.right || 0));
      if (!(reps > 0)) continue;
      volume += reps * set.weightLb;
      const target = rules.coreLb[row.exerciseId];
      if (typeof target === 'number') best.set(row.exerciseId, Math.max(best.get(row.exerciseId) || 0,
        Math.min(1, epley(set.weightLb, reps) / target)));
    }
  }
  const weeks = rules.windowDays / 7;
  const strength = 100 * [...best.values()].reduce((a,b) => a + b, 0) / (best.size || 1) *
    decay(idle, rules.strengthGrace, rules.strengthDailyLoss);
  const size = 100 * (Math.min(1, volume / (weeks * rules.weeklyVolume)) * rules.volumeShare +
    Math.min(1, sessions.size / (weeks * rules.weeklySessions)) * (1 - rules.volumeShare)) *
    decay(idle, rules.sizeGrace, rules.sizeDailyLoss);
  const points = (strength + size) / 2;
  return { strength, size, level: 1 + Math.floor(points / rules.pointsPerLevel),
    xp: Math.floor(100 * (points % rules.pointsPerLevel) / rules.pointsPerLevel),
    stage: Math.min(rules.stages - 1, Math.floor(size * rules.stages / 100)) };
}
