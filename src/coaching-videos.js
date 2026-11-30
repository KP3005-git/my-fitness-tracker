import { lookup } from './model.js';
import { movementExerciseId } from './movement.js';
import { parseCSV, sheet } from './sheet.js';
import { cached, remember } from './storage.js';

const cacheKey = 'sheet/' + sheet + '/coachingVideos';
const tabUrl = 'https://docs.google.com/spreadsheets/d/' + sheet +
  '/gviz/tq?tqx=out:csv&headers=1&sheet=Coaching%20Videos';

export function youtubeVideoId(input) {
  if (typeof input !== 'string' || !/^https:\/\/[^/]/i.test(input) || /[\s\\]/.test(input)) return null;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  let id;
  if (url.hostname === 'youtu.be') id = path.slice(1);
  else if (['youtube.com', 'm.youtube.com'].includes(host)) {
    id = path === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|embed)\/([^/]+)$/.exec(path)?.[1];
  } else if (host === 'youtube-nocookie.com') id = /^\/embed\/([^/]+)$/.exec(path)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export function parseCoachingVideos(csv, catalog) {
  const videos = new Map();
  let rows;
  try { rows = parseCSV(csv, 'coachingVideos'); } catch { return videos; }
  for (const row of rows) {
    const name = row?.['Exercise ID'], url = row?.['Video URL'];
    const id = youtubeVideoId(url);
    if (!name || !id) continue;
    const exerciseId = lookup({exerciseId:name, name}, catalog).id;
    if (!Object.hasOwn(catalog?.exercises || {}, exerciseId) || videos.has(exerciseId)) continue;
    videos.set(exerciseId, {id, url, title:row.Title, source:row.Source});
  }
  return videos;
}

export async function loadCoachingVideos(catalog) {
  if (navigator.onLine) {
    let response;
    try {
      response = await fetch(tabUrl, {credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(5500)});
    } catch { /* A network failure can use the offline copy. */ }
    if (response) {
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return new Map();
      let videos;
      try { videos = parseCoachingVideos(await response.text(), catalog); }
      catch { videos = new Map(); }
      try { await remember(cacheKey, videos); } catch { /* The live data is still usable. */ }
      return videos;
    }
  }
  try { return (await cached(cacheKey)) ?? new Map(); } catch { return new Map(); }
}

export function coachingVideoFor(ex, catalog, videos) {
  return videos?.get(movementExerciseId(ex, catalog));
}

export function watchFormButton(ex, catalog, videos, index) {
  if (!coachingVideoFor(ex, catalog, videos)) return '';
  return '<button type="button" class="secondary watch-form-btn" data-action="watch-form" data-i="' +
    index + '" aria-haspopup="dialog">Watch form</button>';
}
