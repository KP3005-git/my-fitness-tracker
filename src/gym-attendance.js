import { absItems, blocksFor, detailsOf, validDate } from './model.js';
import { earnsRunStar } from './weekend-runs.js';
import sun from '../data/weekly/sun.json' with { type: 'json' };
import mon from '../data/weekly/mon.json' with { type: 'json' };
import tue from '../data/weekly/tue.json' with { type: 'json' };
import wed from '../data/weekly/wed.json' with { type: 'json' };
import thu from '../data/weekly/thu.json' with { type: 'json' };
import fri from '../data/weekly/fri.json' with { type: 'json' };
import sat from '../data/weekly/sat.json' with { type: 'json' };

const weeklyTraining = [sun, mon, tue, wed, thu, fri, sat].map(
  plan => blocksFor(plan).length > 0 || absItems(plan.abs).length > 0,
);
const utcDate = date => new Date(date + 'T00:00:00Z');
const isoDate = date => date.toISOString().slice(0, 10);
const weekday = date => utcDate(date).getUTCDay();

export function shiftMonth(month, offset) {
  const date = utcDate(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + offset);
  return isoDate(date).slice(0, 7);
}

export function monthWeeks(month) {
  const first = month + '-01';
  const next = shiftMonth(month, 1) + '-01';
  const days = Array((weekday(first) + 6) % 7).fill(null);
  for (const date = utcDate(first); isoDate(date) < next; date.setUTCDate(date.getUTCDate() + 1))
    days.push(isoDate(date));
  while (days.length % 7) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
}

export function gymAttendance(history, today, runs = []) {
  const gymDays = new Set(history
    .filter(row => validDate(row.date) && row.date <= today && detailsOf(row).length)
    .map(row => row.date));
  const runDays = new Set([...runs].filter(run => run.date <= today && earnsRunStar(run)).map(run => run.date));
  const first = [...gymDays, ...runDays].sort()[0];

  function status(date) {
    if (gymDays.has(date)) return 'gym';
    if (runDays.has(date)) return 'run';
    if (date > today) return 'upcoming';
    if (!weeklyTraining[weekday(date)]) return 'rest';
    if (date === today) return 'planned';
    return first && date >= first ? 'missed' : 'untracked';
  }

  let current = 0, best = 0, missed = 0;
  if (first) {
    for (const date = utcDate(first); isoDate(date) <= today; date.setUTCDate(date.getUTCDate() + 1)) {
      switch (status(isoDate(date))) {
        case 'gym':
        case 'run':
          current++;
          best = Math.max(best, current);
          missed = 0;
          break;
        case 'missed':
          current = 0;
          missed++;
          break;
      }
    }
  }
  return { current, best, missed, status, hasRunStar: date => runDays.has(date) };
}
