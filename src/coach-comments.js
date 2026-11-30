import { validDate } from './model.js';
import { parseCSV, sheet } from './sheet.js';
import { cached, remember } from './storage.js';

const cacheKey = 'sheet/' + sheet + '/coachComments';
const tabUrl = 'https://docs.google.com/spreadsheets/d/' + sheet +
  '/gviz/tq?tqx=out:csv&headers=1&sheet=Coach%20Comments';

export function parseCoachComments(csv) {
  let rows;
  try { rows = parseCSV(csv, 'coachComments'); } catch { return null; }
  const comments = new Map();
  for (const row of rows) {
    if (!row?.Comment || !validDate(row.Date)) continue;
    comments.set(row.Date, {date: row.Date, day: row.Day, comment: row.Comment, author: row.Author});
  }
  return comments;
}

export async function loadCoachComments() {
  if (!navigator.onLine) {
    try { return (await cached(cacheKey)) ?? null; } catch { return null; }
  }
  let comments;
  try {
    const response = await fetch(tabUrl, {credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5500)});
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
    comments = parseCoachComments(await response.text());
  } catch { return null; }
  if (comments) {
    try { await remember(cacheKey, comments); } catch { /* The live data is still usable. */ }
  }
  return comments;
}

export function recentCoachComments(comments) {
  return comments ? [...comments.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5) : [];
}
