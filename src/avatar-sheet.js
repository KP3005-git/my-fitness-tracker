import { numeric, validDate } from './model.js';
import { stageWeightDefaults } from './progress-avatar.js';
import { parseCSV, sheet } from './sheet.js';
import { cached, remember } from './storage.js';
import { rules } from './training-stats.js';

function avatarRows(rows) {
  const byDate = new Map();
  for (const row of rows) {
    if (!validDate(row?.Date)) continue;
    byDate.set(row.Date, row);
  }
  const scores = [];
  for (const row of byDate.values()) {
    const strength = numeric(row.Strength), size = numeric(row.Size);
    const level = numeric(row.Level), xp = numeric(row.XP);
    if (strength == null || strength > 100 || size == null || size > 100 ||
        !Number.isInteger(level) || level < 1 || xp == null || xp > 99) continue;
    scores.push({
      date: row.Date, strength, size, level, xp,
      bodyweightLb: numeric(row['Bodyweight lb']) || null, age: numeric(row.Age),
      notes: row.Notes, stage: row.Stage, source: row.Source,
    });
  }
  return scores;
}

const positiveKeys = ['bodyweightLb', 'windowDays', 'weeklyVolume', 'weeklySessions', 'pointsPerLevel'];
const shareKeys = ['strengthDailyLoss', 'sizeDailyLoss', 'volumeShare'];
function avatarConfig(rows) {
  const config = {};
  for (const row of rows) {
    if (!row || !(Object.hasOwn(rules, row.Key) || Object.hasOwn(stageWeightDefaults, row.Key))) continue;
    const {Key: key, Value: raw} = row;
    if (key === 'sex') {
      if (raw) config.sex = raw;
      continue;
    }
    const value = numeric(raw);
    if (value == null || (positiveKeys.includes(key) && value === 0) ||
        (shareKeys.includes(key) && value > 1)) continue;
    config[key] = value;
  }
  return config;
}

const tierColumns = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
const machineSquats = ['hack-squat', 'leg-press', 'belt-squat'];
function avatarStandards(rows) {
  const lifts = new Map();
  for (const row of rows) {
    const exerciseId = row?.['Exercise ID'];
    if (!exerciseId) continue;
    const kind = row.Kind.toLowerCase();
    const tiers = tierColumns.map(column => numeric(row[column]));
    const usable = tiers.every((tier, i) => tier > (i === 0 ? 0 : tiers[i - 1]));
    const enabled = row['In Strength'].toUpperCase() === 'Y' &&
      (kind === 'machine' || (kind === 'barbell' && !machineSquats.includes(exerciseId)));
    lifts.set(exerciseId, {exerciseId, tiers, weight: usable && enabled ? numeric(row.Weight) || 0 : 0});
  }
  return [...lifts.values()];
}

async function readTab(kind, name, parse) {
  const cacheKey = 'sheet/' + sheet + '/' + kind;
  if (navigator.onLine) {
    const url = 'https://docs.google.com/spreadsheets/d/' + sheet +
      '/gviz/tq?tqx=out:csv&headers=1&sheet=' + encodeURIComponent(name);
    let response;
    try {
      response = await fetch(url, {credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(5500)});
    } catch { /* A network failure can use the offline copy. */ }
    if (response) {
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
      let data;
      try {
        data = parse(parseCSV(await response.text(), kind));
      } catch {
        return null;
      }
      try { await remember(cacheKey, data); } catch { /* The live data is still usable. */ }
      return data;
    }
  }
  try { return (await cached(cacheKey)) ?? null; } catch { return null; }
}

export async function loadAvatarSheets() {
  const [rows, config, standards] = await Promise.all([
    readTab('avatar', 'Avatar', avatarRows),
    readTab('avatarConfig', 'Avatar Config', avatarConfig),
    readTab('avatarStandards', 'Avatar Standards', avatarStandards),
  ]);
  return {rows, config, standards};
}
