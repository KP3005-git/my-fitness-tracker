import { showDate, validDate } from './model.js';
import { parseCSV, sheet } from './sheet.js';
import { cached, remember } from './storage.js';
import { icon } from './icons.js';

// Apple Health daily summaries. TITAN reads Kaelen's iPhone (read-only) and Forge appends one
// row per day to the "Health" tab of the same Google Sheet the tracker already reads.
export const healthMetrics = [
  {key: 'steps', column: 'steps', label: 'Steps', unit: '', icon: 'lift'},
  {key: 'activeKcal', column: 'active_energy_kcal', label: 'Active calories', unit: 'kcal', icon: 'warm'},
  {key: 'exerciseMin', column: 'exercise_min', label: 'Exercise', unit: 'min', icon: 'timer'},
  {key: 'restingHr', column: 'resting_hr_bpm', label: 'Resting heart rate', unit: 'bpm', icon: 'health'},
];

const cacheKey = 'sheet/' + sheet + '/health';
const tabUrl = 'https://docs.google.com/spreadsheets/d/' + sheet +
  '/gviz/tq?tqx=out:csv&headers=1&sheet=Health';
const zone = 'America/Indiana/Indianapolis';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);

function isoDate(value) {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const date = us ? [us[3], us[1].padStart(2, '0'), us[2].padStart(2, '0')].join('-') : value;
  return validDate(date) ? date : null;
}

// A blank, "-" or unreadable cell is a gap (null), never zero.
function metric(raw, key) {
  const text = String(raw ?? '').trim().replace(/,(?=\d{3}\b)/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || (key === 'restingHr' && value === 0)) return null;
  return value;
}

export function parseHealth(csv) {
  let rows;
  try { rows = parseCSV(csv, 'health'); } catch { return null; }
  // Google answers an unknown tab name with the first tab, so a real Health tab must carry a metric column.
  const head = csv.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0].split(',').map(name => name.replace(/"/g, '').trim());
  if (!healthMetrics.some(m => head.includes(m.column))) return null;
  const byDate = new Map();
  for (const row of rows) {
    const date = row && isoDate(row.date);
    if (!date) continue;
    const entry = {date, updatedAt: null};
    for (const m of healthMetrics) entry[m.key] = metric(row[m.column], m.key);
    const stamp = Date.parse(row.updated_at);
    if (Number.isFinite(stamp)) entry.updatedAt = stamp;
    byDate.set(date, entry); // a repeated date keeps the last row
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadHealth() {
  if (!navigator.onLine) {
    try { return (await cached(cacheKey)) ?? null; } catch { return null; }
  }
  let rows;
  try {
    const response = await fetch(tabUrl, {credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5500)});
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
    rows = parseHealth(await response.text());
  } catch { return null; }
  if (rows) {
    try { await remember(cacheKey, rows); } catch { /* The live data is still usable. */ }
  }
  return rows;
}

export function shiftDate(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// The last n days ending on "end", oldest first. A day with no row is {date, row: null}, not zeros.
export function healthWindow(rows, end, n = 7) {
  const byDate = new Map((rows || []).map(row => [row.date, row]));
  return Array.from({length: n}, (_, i) => {
    const date = shiftDate(end, i - n + 1);
    return {date, row: byDate.get(date) || null};
  });
}

export function lastSynced(rows) {
  const stamps = (rows || []).map(row => row.updatedAt).filter(Number.isFinite);
  return stamps.length ? Math.max(...stamps) : null;
}

export const hasHealthData = rows => !!rows?.some(row => healthMetrics.some(m => row[m.key] != null));

const number = value => Math.round(value).toLocaleString('en-US');

// Line segments for runs of consecutive readings, a dot for a lone reading, and nothing for a gap.
export function sparkline(values, label) {
  const w = 120, h = 36, pad = 4;
  const known = values.filter(v => v != null);
  if (!known.length) return '';
  const lo = Math.min(...known), hi = Math.max(...known), span = hi - lo || 1;
  const x = i => pad + i * (w - 2 * pad) / Math.max(values.length - 1, 1);
  const y = v => known.length === 1 || hi === lo ? h / 2 : h - pad - (v - lo) / span * (h - 2 * pad);
  const runs = [];
  values.forEach((v, i) => {
    if (v == null) return;
    if (i && values[i - 1] != null) runs.at(-1).push([x(i), y(v)]);
    else runs.push([[x(i), y(v)]]);
  });
  const fmt = n => n.toFixed(1);
  return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' +
    values.map((v, i) => v == null
      ? '<line class="spark-gap" x1="' + fmt(x(i)) + '" x2="' + fmt(x(i)) + '" y1="' + (h - 5) + '" y2="' + (h - 1) + '"/>'
      : '').join('') +
    runs.filter(run => run.length > 1).map(run =>
      '<polyline points="' + run.map(([px, py]) => fmt(px) + ',' + fmt(py)).join(' ') + '"/>').join('') +
    runs.map(run => run.at(-1)).map(([px, py]) => '<circle cx="' + fmt(px) + '" cy="' + fmt(py) + '" r="2.4"/>').join('') +
    '</svg>';
}

function valueText(row, m) {
  return row?.[m.key] == null ? null : number(row[m.key]) + (m.unit ? ' ' + m.unit : '');
}

function syncedText(rows, nowMs) {
  const stamp = lastSynced(rows);
  if (stamp == null) return 'Last synced unknown';
  const text = new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone,
  }).format(new Date(stamp));
  const stale = nowMs - stamp > 2 * 86400000;
  return 'Last synced ' + text + (stale ? ' · over 2 days ago' : '');
}

export function renderHealth(rows, {today, workoutDates = [], now = Date.now()}) {
  const head = '<div class="page-head"><div><h1>Apple Health</h1></div></div>';
  if (!hasHealthData(rows)) {
    return head + '<section class="panel empty health-empty"><h2>No Health data yet</h2>' +
      '<p>Steps, active calories, exercise minutes and resting heart rate show up here once TITAN’s daily Health summary reaches the tracker. Nothing is shown until then.</p></section>';
  }
  const window = healthWindow(rows, today);
  const tiles = healthMetrics.map(m => {
    const values = window.map(day => day.row?.[m.key] ?? null);
    const todayValue = valueText(window.at(-1).row, m);
    const latest = [...window].reverse().find(day => day.row?.[m.key] != null);
    const note = todayValue ? 'Today' : latest
      ? 'No reading today · ' + valueText(latest.row, m) + ' on ' + showDate(latest.date, {month: 'short', day: 'numeric'})
      : 'No reading in 7 days';
    const read = values.filter(v => v != null);
    const average = read.length ? number(read.reduce((a, b) => a + b, 0) / read.length) + (m.unit ? ' ' + m.unit : '') : null;
    return '<section class="panel health-tile" data-metric="' + m.key + '"><h2 class="panel-title">' + icon(m.icon) + esc(m.label) + '</h2>' +
      '<p class="health-value">' + (todayValue ? esc(todayValue) : '<span class="health-none">—</span>') + '</p>' +
      '<small class="health-note">' + esc(note) + '</small>' +
      sparkline(values, m.label + ', last 7 days' + (read.length < 7 ? ', with gaps for days without a reading' : '')) +
      '<small class="health-note">7-day average ' + (average ? esc(average) : '—') + '</small></section>';
  }).join('');
  const days = [...new Set(workoutDates)].sort().reverse().slice(0, 5);
  const byDate = new Map(rows.map(row => [row.date, row]));
  const workouts = days.length
    ? '<section class="panel health-workouts"><h2 class="panel-title">' + icon('today') + 'Workout days</h2><ul>' +
      days.map(day => {
        const row = byDate.get(day);
        const parts = healthMetrics.map(m => valueText(row, m) && esc(m.label.replace(' heart rate', ' HR') + ' ' + valueText(row, m))).filter(Boolean);
        return '<li data-date="' + day + '"><strong>' + esc(showDate(day, {weekday: 'short', month: 'short', day: 'numeric'})) +
          '</strong><span>' + (parts.length ? parts.join(' · ') : 'No Health data that day') + '</span></li>';
      }).join('') + '</ul></section>'
    : '';
  return head + '<p class="health-synced" role="status">' + esc(syncedText(rows, now)) + '</p>' +
    '<div class="health-grid">' + tiles + '</div>' + workouts +
    '<p class="health-foot">Read-only from Apple Health. A day with no reading is left blank, never counted as zero.</p>';
}
