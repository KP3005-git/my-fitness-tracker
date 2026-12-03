import { validDate } from './model.js';

export const XP_START_DATE = '2026-12-01';
export const xpForLevel = level => Math.round(500 * 1.1 ** (level - 1));

// Log dates are Indianapolis calendar dates. UTC arithmetic keeps weeks stable across DST.
const dayMs = 86400000;
const weekday = date => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
const mondayOf = date => Date.parse(date) - weekday(date) * dayMs;

function dailySessions(rows) {
  const days = new Map();
  for (const {date, exerciseId, sets} of rows) {
    if (!exerciseId) continue;
    const exercises = days.get(date) ?? new Map();
    days.set(date, exercises);
    const effort = exercises.get(exerciseId) ?? {weight: -1, reps: 0};
    exercises.set(exerciseId, effort);
    for (const set of sets) {
      const weight = set?.weightLb;
      const reps = set?.reps ?? ((set?.left || 0) + (set?.right || 0));
      if (!Number.isFinite(weight) || weight < 0 || !(reps > 0)) continue;
      if (weight > effort.weight) {
        effort.weight = weight;
        effort.reps = reps;
      } else if (weight === effort.weight) {
        effort.reps += reps;
      }
    }
  }
  return days;
}

export function avatarXP(rows, asOf, plannedExercises) {
  const days = dailySessions(rows);
  const records = new Map();
  const weeks = new Map();
  let totalXP = 0;

  for (const date of [...days.keys()].sort()) {
    const exercises = days.get(date);
    for (const [id, effort] of exercises) {
      if (effort.weight < 0) continue;
      const previous = records.get(id);
      // The first reported effort establishes the baseline for that exercise.
      if (!previous) records.set(id, effort);
      else if (effort.weight > previous.weight ||
          (effort.weight === previous.weight && effort.reps > previous.reps)) {
        records.set(id, effort);
        if (date >= XP_START_DATE) totalXP += 50;
      }
    }
    if (date < XP_START_DATE) continue;
    const planned = plannedExercises?.[date];
    const full = planned?.length && planned.every(ids => [ids].flat().some(id => exercises.has(id)));
    const week = mondayOf(date);
    const sessions = weeks.get(week) ?? {xp: 0, weekdays: 0};
    sessions.xp += full ? 125 : 100;
    sessions.weekdays += weekday(date) < 5 ? 1 : 0;
    weeks.set(week, sessions);
  }

  let multiplier = 10;
  let fullWeeks = 0;
  if (validDate(asOf)) {
    const currentWeek = mondayOf(asOf);
    for (let week = mondayOf(XP_START_DATE); week <= currentWeek; week += 7 * dayMs) {
      const sessions = weeks.get(week);
      totalXP += (sessions?.xp ?? 0) * multiplier / 10;
      // Completed weeks update the multiplier for the following Monday.
      if (week === currentWeek) break;
      const logged = sessions?.weekdays ?? 0;
      fullWeeks = logged === 5 ? fullWeeks + 1 : 0;
      if (fullWeeks >= 2) multiplier = Math.min(15, multiplier + 1);
      if (logged < 4) multiplier = 10;
    }
  }

  let level = 1, xp = totalXP, nextLevelXP = xpForLevel(level);
  while (xp >= nextLevelXP) {
    xp -= nextLevelXP;
    nextLevelXP = xpForLevel(++level);
  }
  return {level, xp, totalXP, nextLevelXP, streak: multiplier / 10};
}
