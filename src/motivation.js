import { cached, remember } from './storage.js';
import { parseCSV, sheet } from './sheet.js';
import { activeMedia } from './media-links.js';

const cacheKey = 'sheet/' + sheet + '/motivation';
const sections = [['walk-in', 'Walk-in'], ['pre-set', 'Before a hard set']];

async function library() {
  if (navigator.onLine) {
    try {
      const url = 'https://docs.google.com/spreadsheets/d/' + sheet +
        '/gviz/tq?tqx=out:csv&headers=1&sheet=Motivation%20Media';
      const res = await fetch(url, {credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(5500)});
      if (!res.ok) throw new Error('Sheet unavailable');
      const rows = parseCSV(await res.text(), 'motivation');
      await remember(cacheKey, rows);
      return {rows};
    } catch { /* The last successful list also works offline. */ }
  }
  const saved = await cached(cacheKey);
  if (Array.isArray(saved)) return {rows:saved, note:'Showing your saved list.'};
  let rows = [];
  try {
    const response = await fetch(new URL('../data/motivation.json', import.meta.url));
    if (response.ok) rows = await response.json();
  } catch { /* The setup instructions remain available without a seed. */ }
  return {rows, note:'Showing starter picks. Add clips in the Motivation Media tab of the TITAN Lift Log.'};
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function card(media) {
  const article = element('article', '', 'media-pick');
  article.append(element('p', media.provider, 'media-provider'), element('h3', media.title));
  if (!navigator.onLine) {
    article.append(element('p', 'Needs connection', 'media-status'));
    return article;
  }
  const actions = element('div', '', 'media-actions');
  const play = element('button', 'Load player', 'secondary');
  play.type = 'button';
  play.setAttribute('aria-label', 'Load player for ' + media.title);
  play.setAttribute('aria-expanded', 'false');
  const link = element('a', 'Open in app');
  link.href = media.link;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', 'Open ' + media.title + ' in ' + media.provider);
  actions.append(play, link);
  article.append(actions);
  play.addEventListener('click', () => {
    const previous = article.querySelector('iframe');
    if (previous) previous.remove();
    else {
      const frame = element('iframe', '', 'media-frame ' + media.format);
      frame.title = media.title + ' on ' + media.provider;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allow = 'encrypted-media; fullscreen; picture-in-picture';
      frame.src = media.player;
      article.append(frame);
    }
    play.textContent = previous ? 'Load player' : 'Close player';
    play.setAttribute('aria-label', play.textContent + ' for ' + media.title);
    play.setAttribute('aria-expanded', String(!previous));
  });
  return article;
}

function section(type, label, items) {
  const region = element('section', '', 'media-section');
  const header = element('div', '', 'media-heading');
  header.append(element('h2', label));
  const shuffle = element('button', 'Shuffle', 'secondary');
  shuffle.type = 'button';
  shuffle.setAttribute('aria-label', 'Shuffle ' + label);
  const picks = items.filter(item => item.type === type);
  shuffle.disabled = picks.length < 2;
  header.append(shuffle);
  const list = element('div', '', 'media-list');
  const status = element('span', '', 'sr-only');
  status.setAttribute('role', 'status');
  const draw = () => list.replaceChildren(...picks.map(card));
  shuffle.addEventListener('click', () => {
    const first = picks[0];
    for (let i = picks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [picks[i], picks[j]] = [picks[j], picks[i]];
    }
    if (picks[0] === first) picks.push(picks.shift());
    draw();
    status.textContent = 'First up: ' + picks[0].title;
  });
  draw();
  if (!picks.length) list.append(element('p', 'Add a ' + type + ' link to Motivation Media and set Active to Y.'));
  region.append(header, list, status);
  return region;
}

export async function mountMotivation(root) {
  const loading = element('p', 'Loading your picks…');
  loading.setAttribute('role', 'status');
  root.replaceChildren(element('h1', 'Motivation'), loading);
  const {rows, note} = await library();
  if (!loading.isConnected) return;
  const items = activeMedia(rows);
  loading.remove();
  if (note) root.append(element('p', note, 'media-status'));
  root.append(...sections.map(([type, label]) => section(type, label, items)));
}
