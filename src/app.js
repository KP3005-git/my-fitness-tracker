import { changeSwap, sessionExercise, swapChoices, undoSwap } from './exercise-swap.js';
import { platePlan, plateSizes } from './plates.js';
import { avatarSummary, progressAvatar } from './progress-avatar.js';
import { loadAvatarSheets } from './avatar-sheet.js';
import {
  today,
  showDate,
  validDate,
  blocksFor,
  absItems,
  isAbsKey,
  isPriority,
  lookup,
  range,
  clockText,
  numeric,
  toLocalRow,
  mergeHistory,
  detailsOf,
  lastLoggedWeight,
  volume,
  peak,
  repText,
  weightText,
  exportedLift,
  compact,
  csvText,
} from './model.js';
import { fieldKey, save, openStore, readSessions, readWeekendRuns, fetchFeed } from './storage.js';
import { movementFor, movementSteps } from './movement.js';
import { coachingVideoFor, loadCoachingVideos, watchFormButton } from './coaching-videos.js';
import { demoFiles, demoMap } from './demo-files.js';
import { icon } from './icons.js';
import { gymAttendance, monthWeeks, shiftMonth } from './gym-attendance.js';
import {
  configureSync, currentLog, deletion, enrollSet, hasSessionSync, liftIsSynced, onDeleteConfirmation,
  reconcileEntries, reconcileWeekendRuns, saveWeekendRun, scheduleSync, sessionSyncStatus, startSync, syncNow, syncSettings,
} from './sync.js';
import { isWeekend, runPace, splitWeekendRuns, earnsRunStar } from './weekend-runs.js';
import { sheetFeed } from './sheet.js';
import { mountMotivation } from './motivation.js';
import { restIndex, setQuoteOrder } from './set-quotes.js';
import { trainingPhoto } from './training-photo.js';
import { createStatChanges } from './stat-changes.js';
import { loadCoachComments, recentCoachComments } from './coach-comments.js';

const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const attrs = (action, extra = '') => 'type="button" data-action="' + action + '" ' + extra;
const button = (action, label, ico, classes = '', extra = '') =>
  '<button ' +
  attrs(action, extra) +
  ' class="' +
  classes +
  '">' +
  (ico ? icon(ico) : '') +
  label +
  '</button>';
const title = (label, ico) => '<h2 class="panel-title">' + icon(ico) + esc(label) + '</h2>';
const sampleDate = '2000-01-01';
const shortDate = (d) => showDate(d, { month: 'short', day: 'numeric' });
let date = today(),
  followToday = true,
  feed = {},
  program = null,
  blocks = [],
  lifts = [],
  sessions,
  history = [],
  selectedLift = '',
  expanded = new Set(),
  serial = 0,
  ready = false;
let notices = [],
  deviceNotice = '',
  exportDate = '',
  exportingHistory = false;
let pendingUpdate = null;
let attendanceMonth = null;
const logEntries = () => feed.log?.entries || [];
let activeTimer = null,
  audioContext,
  tick,
  toastTimeout;
const knownDemos = new Set(demoFiles);
const startStatDisplay = createStatChanges();

const navPages = ['today', 'history', 'avatar', 'targets', 'motivation'];
function route() {
  const page = location.hash.slice(1);
  return page === 'attribution' || navPages.includes(page) ? page : 'today';
}
const daySession = (d = date) => sessions?.get(d) || { lifts: new Map(), check: {}, soreness: new Map() };
const splitAt = (d) =>
  (d === date && program?.split) ||
  daySession(d).check.split ||
  history.find((e) => e.date === d)?.day ||
  (['Sat', 'Sun'].includes(showDate(d, { weekday: 'short' })) ? 'cardio' : 'rest');
function recompute() {
  sessions = readSessions();
  const locals = [];
  for (const [d, s] of sessions)
    for (const item of s.lifts.values()) {
      const row = toLocalRow(d, '', item);
      if (row) locals.push(row);
    }
  history = mergeHistory(currentLog(logEntries()), locals);
}
let sheetStatus = '', latest = null;
function displayBanners() {
  const messages = [...new Set([deviceNotice, ...notices].filter(Boolean))]
    .map((s) => '<p>' + esc(s) + '</p>')
    .join('');
  const sample = route() === 'today' && latest && date !== latest.date
    ? button('open-latest', esc(latest.label), 'today', 'secondary sample-banner')
    : '';
  $('#banners').innerHTML = messages + sample + (sheetStatus ? '<small class="sheet-status">' + esc(sheetStatus) + '</small>' : '');
}
function tell(s) {
  if ($('#dialog').open && $('#dialog-status')) {
    $('#dialog-status').textContent = s;
    return;
  }
  $('#toast').textContent = s;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => $('#toast').classList.remove('visible'), 3600);
}
function setupProgram(reset, reconcile = false) {
  blocks = blocksFor(program, feed.exercises);
  const abs = absItems(program?.abs, feed.exercises);
  const planned = [...blocks.flatMap(b => b.items), ...abs];
  if (reconcile) {
    for (const [oldKey, newKey] of reconcileEntries(date, planned, logEntries()))
      if (expanded.delete(oldKey)) expanded.add(newKey);
    recompute();
  }
  const stored = daySession().lifts;
  const keys = new Set(planned.map(item => item.key));
  const extra = [...stored.values()].filter((s) => s.meta && !keys.has(s.meta.key)).map((s) => s.meta);
  const extraLifts = extra.filter(ex => !isAbsKey(ex.key));
  if (extraLifts.length) blocks.push({ group: true, type: 'Additional lifts', items: extraLifts });
  const finishers = [...abs, ...extra.filter(ex => isAbsKey(ex.key))];
  if (finishers.length) blocks.push({ group: true, type: 'abs', items: finishers });
  for (const block of blocks) {
    block.items = block.items.map(ex =>
      sessionExercise({ ...ex, extra: !keys.has(ex.key) }, stored.get(ex.key)));
  }
  lifts = blocks.flatMap((b) => b.items);
  if (reset) expanded = new Set([lifts[0], ...finishers].filter(Boolean).map(ex => ex.key));
}
async function loadDay(reset = true) {
  const token = ++serial,
    d = date;
  const avatarSheets = loadAvatarSheets();
  const coachComments = loadCoachComments();
  const specs = [
    ['workout', 'data/workouts/' + d + '.json'],
    ['exercises', 'data/exercises.json'],
    ['targets', 'data/targets.json'],
    ['log', 'data/log.json'],
    ['meta', 'data/meta.json'],
    ['dates', 'data/dates.json'],
  ];
  const results = await Promise.all(specs.map(([k, p]) => fetchFeed(k, p, d)));
  if (token !== serial) return;
  const [[plans, log, targets], avatar, coachingVideos, comments] = await Promise.all([
    Promise.all(['workouts','log','targets'].map(kind =>
      sheetFeed(kind, results[1].data || {}, {log:results[3].data,targets:results[2].data}[kind]))),
    avatarSheets,
    loadCoachingVideos(results[1].data || {}),
    coachComments,
  ]);
  if (token !== serial) return;
  const sheetDate = Object.keys(plans?.data || {}).sort().at(-1);
  const repoDate = (results[5].data?.dates || []).filter(v => v !== sampleDate).sort().at(-1);
  const latestDate = sheetDate || repoDate || results[4].data?.latestWorkoutDate;
  let latestWorkout = plans?.data[latestDate] || (latestDate === d && results[0].data);
  if (repoDate && !latestWorkout && !sheetDate)
    latestWorkout = (await fetchFeed('workout','data/workouts/' + repoDate + '.json',repoDate)).data;
  if (plans?.data[d]) results[0] = {data: plans.data[d]};
  if (plans) results[5] = {data: {schemaVersion:1, dates:[...new Set([
    ...(results[5].data?.dates || []), ...Object.keys(plans.data)])].sort().reverse()}};
  const normalizedLog = splitWeekendRuns(log?.data || results[3].data);
  const xpHistory = log && log.source !== 'file' ? normalizedLog.entries : [];
  results[3] = { ...(log ? {} : results[3]), data: normalizedLog };
  if (targets) results[2] = {data:targets.data};
  let weekly = null;
  if (!results[0].data && d === today()) {
    // This reference week supplies a valid schema-v1 date for each template.
    const weekday = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const key = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'][weekday];
    const referenceDate = '2000-01-0' + (weekday + 3);
    weekly = await fetchFeed('workout', 'data/weekly/' + key + '.json', referenceDate);
  }
  if (token !== serial) return;
  const apply = () => {
    if (token !== serial) return;
    feed = Object.fromEntries(specs.map(([k], i) => [k, results[i].data]));
    reconcileWeekendRuns(feed.log.weekendRuns);
    const catalog = feed.exercises || {};
    const plannedExercises = Object.fromEntries(Object.entries(plans?.data || {}).map(([day, workout]) => [
      day, [
        // Log rows are keyed by exercise name, so accept the name match or the sheet's Exercise ID.
        ...blocksFor(workout, catalog).flatMap(block => block.items.map(item =>
          [item.exerciseId, lookup({name:item.name}, catalog).id])),
        ...absItems(workout.abs, catalog).map(item => [item.exerciseId, lookup({name:item.name}, catalog).id]),
      ],
    ]));
    feed.avatar = {...avatar, plannedExercises, xpHistory};
    feed.coachingVideos = coachingVideos;
    feed.coachComments = comments;
    program = feed.workout || (weekly?.data ? { ...weekly.data, date: d } : null);
    latest = validDate(latestDate) ? {date:latestDate,label:
      latestWorkout || latestDate !== feed.meta?.latestWorkoutDate || !feed.meta?.message
        ? [showDate(latestDate,{weekday:'short',month:'short',day:'numeric'}),latestWorkout?.title || latestWorkout?.split].filter(Boolean).join(' · ')
        : feed.meta.message} : null;
    setupProgram(reset, true);
    const hasWorkout = program || lifts.length;
    notices = [...results, weekly].map((r,i) =>
      hasWorkout && (i === 0 || i === results.length) && r?.unavailable ? '' : r?.notice).filter(Boolean);
    for (const tab of [plans,log,targets]) if (tab?.warning) notices.push(tab.warning);
    const tabs = [plans,log,targets].filter(t => t && t.source !== 'file');
    const live = tabs.filter(tab => tab.live);
    const time = tabs.length && new Date(Math.min(...tabs.map(tab => tab.at))).toLocaleString([], {
      month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    sheetStatus = !tabs.length ? 'Using tracker files · Sheet unavailable' :
      live.length === 3 ? 'Synced from sheet at ' + time :
      !live.length && tabs.length === 3 ? 'Cached sheet data from ' + time :
      'Partial sheet sync · ' + [plans,log,targets].map((t,i) =>
        ['Workouts','Log','Targets'][i] + ': ' + (t?.live ? 'live' : t && t.source !== 'file' ? 'cached' : 'tracker file')).join(' · ');
    ready = true;
    render();
    scheduleSync();
  };
  if (!reset && (document.activeElement?.matches('input,textarea,select,#weekend-run-form button') || $('#dialog').open))
    pendingUpdate = apply;
  else {
    pendingUpdate = null;
    apply();
  }
}
function setupNavigation() {
  const root = document.documentElement;
  const mobile = matchMedia('(max-width: 899px)');
  const toggle = $('.dock-toggle');
  function collapse(value) {
    root.classList.toggle('dock-collapsed', value);
    toggle.setAttribute('aria-expanded', String(!value));
    toggle.title = value ? 'Expand sidebar' : 'Collapse sidebar';
    toggle.setAttribute('aria-label', toggle.title);
  }
  try { collapse(localStorage.getItem('tracker.dock.collapsed') === '1'); } catch { collapse(false); }
  toggle.addEventListener('click', () => {
    const value = !root.classList.contains('dock-collapsed');
    collapse(value);
    try { localStorage.setItem('tracker.dock.collapsed', value ? '1' : '0'); } catch {}
  });

  let previous = scrollY, distance = 0;
  function reveal() {
    root.classList.remove('dock-hidden');
    previous = scrollY;
    distance = 0;
  }
  mobile.addEventListener('change', reveal);
  window.addEventListener('hashchange', reveal);
  $('#nav').addEventListener('focusin', reveal);
  window.addEventListener('scroll', () => {
    if (!mobile.matches) return;
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const y = Math.min(max, Math.max(0, scrollY));
    const delta = y - previous;
    previous = y;
    if (y <= 8) return reveal();
    if (!delta) return;
    if (Math.sign(delta) !== Math.sign(distance)) distance = 0;
    distance += delta;
    if (distance >= 12) root.classList.add('dock-hidden');
    if (distance <= -72) reveal();
  }, { passive: true });
}

function renderNav() {
  $('#nav').innerHTML = navPages
    .map(
      (k) =>
        '<a title="' + k[0].toUpperCase() + k.slice(1) + '" href="#' +
        k +
        '" ' +
        (route() === k ? 'aria-current="page"' : '') +
        '>' +
        icon(k) +
        '<span>' +
        k[0].toUpperCase() +
        k.slice(1) +
        '</span></a>',
    )
    .join('');
}
function render() {
  renderNav();
  displayBanners();
  if (!ready) return;
  const page = route();
  if (page === 'motivation' && $('#page .motivation')) return;
  const {indicator, save} = startStatDisplay();
  $('#page').innerHTML =
    page === 'history'
      ? historyView(indicator)
      : page === 'avatar'
        ? renderAvatar(progressAvatar, indicator)
        : page === 'targets'
          ? targetsView(indicator)
          : page === 'attribution'
            ? creditsView()
            : page === 'motivation' ? '<article class="motivation"></article>' : workoutView(indicator);
  if (!document.hidden) save();
  if (page === 'motivation') mountMotivation($('#page .motivation'));
  document.title =
    { today: 'Workout', history: 'History', avatar: 'Avatar', targets: 'Next Targets', motivation: 'Motivation', attribution: 'Attribution' }[page] +
    ' · My Fitness Tracker';
  if (page === 'history') requestAnimationFrame(drawCharts);
  if (page === 'today') updateProgress();
}
function demoInfo(ex) {
  return movementFor(ex, feed.exercises, demoMap, knownDemos);
}
const dateButton = () =>
  button(
    'dates',
    showDate(date, { weekday: 'long', month: 'short', day: 'numeric' }),
    'today',
    'date-btn',
    'aria-label="Choose workout date"',
  ).replace('</button>', icon('down') + '</button>');
const titanPhoto = new URL('../assets/titan.png', import.meta.url).href;

function coachMessage(label, message, prominent = false) {
  return '<section class="coach-message' + (prominent ? ' coach-intro' : '') + '">' +
    '<img class="coach-avatar" src="' + esc(titanPhoto) + '" alt="' +
    (prominent ? 'TITAN, your strength coach' : '') + '">' +
    '<div><h2>' + esc(label) + '</h2>' + message + '</div></section>';
}

function coachText(message) {
  return '<p>' + esc(message) + '</p>';
}

function coachCommentText(row) {
  return coachText(row.comment) + (row.author ? '<p class="muted">' + esc(row.author) + '</p>' : '');
}

function coachTake(day, waiting = false) {
  const row = feed.coachComments?.get(day);
  if (row) return coachMessage("Coach's Take", coachCommentText(row));
  return waiting && feed.coachComments?.size
    ? coachMessage("Coach's Take", coachText("Coach's take lands after your workout"))
    : '';
}

function recentCoachTakes() {
  const rows = recentCoachComments(feed.coachComments);
  if (!rows.length) return '';
  return '<details class="panel recent-coach-comments"><summary>Recent coach comments</summary><ul>' +
    rows.map(row => '<li><h3>' +
      esc(showDate(row.date, {month: 'short', day: 'numeric', year: 'numeric'})) +
      (row.day ? ' · ' + esc(row.day) : '') + '</h3>' + coachCommentText(row) + '</li>').join('') +
    '</ul></details>';
}

function workoutView(indicator) {
  const heading = program?.title || (lifts.length ? 'Logged workout' : 'Rest day');
  const photo = trainingPhoto(program, lifts);
  const hero =
    '<section class="hero training-photo" style="--photo:url(' + new URL('../assets/training/' + photo + '.webp', import.meta.url).href + ')"><div class="hero-body">' +
    dateButton() +
    '<h1>' +
    esc(heading) +
    '</h1><div class="hero-meta">' +
    (program?.location ? '<span>' + icon('pin') + esc(program.location) + '</span>' : '') +
    (program?.estimatedMinutes != null
      ? '<span>' + icon('time') + esc(program.estimatedMinutes) + ' min</span>'
      : '') +
    '<span>' +
    icon('lift') +
    lifts.length +
    ' exercise' +
    (lifts.length === 1 ? '' : 's') +
    '</span></div></div></section>';
  const directive = coachMessage('TITAN · Your coach', coachText(program?.coachNote ||
    (lifts.length
      ? 'Kaelen, stick to the prescribed reps and log your working sets so I can track your progress.'
      : 'Kaelen, give recovery the same attention as your working sets.')) +
    (program?.progressionRule
      ? '<p><strong>Progression</strong> · ' + esc(program.progressionRule) + '</p>'
      : ''), true);
  const quote = program?.quote;
  const dailyQuote = String(quote?.text ?? '').trim()
    ? coachMessage('Daily quote', '<blockquote>' + esc(quote.text) + '</blockquote>' +
      coachText(String(quote.author ?? '').trim() || 'TITAN'))
    : '';
  const plan =
    '<section class="plan"><div class="section-head"><h2>Workout plan</h2>' +
    button('delete-day', 'Delete workout', 'trash', 'text-btn delete-control',
      'data-date="' + esc(date) + '" id="delete-today" hidden') + '</div>' +
    (!program
      ? '<div class="panel rest-state"><h3>' +
        (lifts.length ? 'Logged lifts' : 'No lifting programmed') +
        '</h3><p>' +
        (lifts.length ? 'Your previous set entries are available below.' : 'Cardio + abs, or rest.') +
        '</p>' +
        button('dates', 'Choose a workout', 'today', 'secondary') +
        '</div>'
      : '') +
    blocks
      .map(
        (b) =>
          (b.group
            ? b.type === 'abs'
              ? '<section class="group"><div class="section-head"><h2>Abs finisher</h2></div>'
              : '<section class="group"><div class="group-head">' +
                icon('layers') +
                '<strong>' +
                esc(b.type) +
                '</strong>' +
                (b.rounds != null ? '<span>' + esc(b.rounds) + ' rounds</span>' : '') +
                (b.restSec != null ? '<span>' + clockText(b.restSec) + ' rest</span>' : '') +
                '</div>'
            : '') +
          b.items.map((ex) => exerciseCard(ex, lifts.indexOf(ex), indicator)).join('') +
          (b.group ? '</section>' : ''),
      )
      .join('') +
    checkinView() +
    '</section>';
  const rail =
    '<aside class="rail"><section class="panel progress-panel">' +
    title('Sets I’m tracking', 'chart') +
    '<div class="progress-line"><div><strong id="completed">0</strong><span> / <b id="planned">—</b> sets logged</span></div><span class="percent" id="percent"></span></div><div class="save-note">' +
    icon('shield') +
    '<span id="workout-save-state"></span></div></section>' +
    (program?.warmup
      ? '<section class="panel warm-panel"><div class="panel-row">' +
        title('Warm-up', 'warm') +
        (program.warmup.durationMin != null
          ? '<span class="pill">' + program.warmup.durationMin + ' min</span>'
          : '') +
        '</div><p>' +
        esc(program.warmup.instructions) +
        '</p></section>'
      : '') +
    '</aside>';
  const brief = program?.warmup
    ? '<details class="guidance mobile-brief"><summary>' + icon('warm') +
      'Warm-up' + icon('down') + '</summary><p>' +
      (program.warmup.durationMin != null ? '<b>' + program.warmup.durationMin + ' min</b> · ' : '') +
      esc(program.warmup.instructions) + '</p></details>'
    : '';
  const chip = '<div class="progress-chip" aria-live="polite"></div>';
  const sync = syncLine(date, true);
  return hero + chip + sync + directive + coachTake(date, date === today() && !!feed.workout) +
    dailyQuote + brief + weekendRunView() + '<div class="workout-layout">' + plan + rail + '</div>';
}
function weekendRunView() {
  if (!isWeekend(date)) return '';
  const run = readWeekendRuns().get(date);
  const pace = runPace(run?.distance, run?.time);
  return '<section class="panel weekend-run" aria-labelledby="run-title">' +
    '<h2 class="panel-title" id="run-title">Weekend run</h2>' +
    '<p>Run at least 1 mile to earn a ★ on your attendance calendar.</p>' +
    '<form id="weekend-run-form" novalidate>' +
    '<div class="run-fields"><label>Distance (mi)<input name="distance" inputmode="decimal" required aria-describedby="run-error" ' +
    'placeholder="1.5" value="' + esc(run?.distance) + '"></label>' +
    '<label>Time (optional, mm:ss)<input name="time" inputmode="text" aria-describedby="run-error" placeholder="14:15" value="' +
    esc(run?.time) + '"></label></div>' +
    '<p id="run-pace" aria-live="polite">' + (pace ? 'Pace · ' + pace + ' min/mi' : '') + '</p>' +
    '<label>Notes (optional)<textarea name="notes" maxlength="16000" placeholder="Hills, treadmill…">' +
    esc(run?.notes) + '</textarea></label>' +
    '<p id="run-error" role="alert"></p>' +
    '<div class="run-actions"><button class="primary" type="submit">' + (run ? 'Save changes' : 'Log run') + '</button>' +
    (run ? button('delete-run', 'Delete run', 'trash', 'secondary delete-control') : '') + '</div>' +
    (run ? '<p class="run-saved">' + (earnsRunStar(run) ? '★ ' : '') + 'Saved · ' + esc(run.distance) + ' mi</p>' : '') +
    '</form></section>';
}

function setSlotCount(ex, log) {
  return Math.min(1000, Math.max(
    isAbsKey(ex.key) ? ex.sets : ex.sets || 1,
    Number(log?.extraSets) || 0,
    ...Object.keys(log?.slots || {}).map((n) => Number(n) + 1),
  ));
}
function exerciseCard(ex, i, indicator) {
  const log = daySession().lifts.get(ex.key) || { slots: {} },
    on = expanded.has(ex.key),
    uni = ex.laterality === 'unilateral',
    hasTimer = ex.restSec > 0,
    abs = isAbsKey(ex.key),
    timed = abs && ex.weightNote === 'seconds';
  const cardClass = 'lift-card' + (isPriority(ex, feed.exercises) ? ' is-priority' : '') + (on ? ' open' : '');
  const article = '<article class="' + cardClass + '">';
  const prescription = abs ? ex.reps ?? '—' : range(ex);
  const number = String(i + 1).padStart(2, '0');
  const tags = [
    ex.sets != null ? ex.sets + ' sets' : 'Sets open',
    abs ? prescription : prescription + ' reps',
    abs ? 'Optional load' : ex.weightLb == null ? 'Choose load' : ex.weightLb + ' lb',
  ];
  const loadKey = ex.planned ? [date, ex.key, ex.exerciseId] : [date, ex.key];
  const loadChange = indicator('today.weight:' + JSON.stringify(loadKey), ex.weightLb);
  const index = 'data-i="' + i + '"';
  const swap = abs ? '' : button('swap', 'Swap', 'swap', 'swap-btn', index + ' aria-haspopup="dialog"');
  const marker = ex.planned
    ? '<div class="swap-marker"><span>Swapped from ' + esc(ex.planned.name) + '</span>' +
      button('undo-swap', 'Undo swap', '', 'text-btn', index) + '</div>'
    : '';
  const header =
    '<div class="lift-title"><button ' +
    attrs('toggle', 'data-i="' + i + '" aria-expanded="' + on + '" aria-controls="lift-' + i + '"') +
    ' class="lift-head"><span class="lift-num">' +
    number +
    '</span><span class="lift-name"><strong>' +
    esc(ex.name) +
    '</strong><span>' +
    esc(tags.join('  ·  ')) + loadChange +
    '</span></span><span class="chev">' +
    icon(on ? 'up' : 'down') +
    '</span></button>' + swap + '</div>' + marker;
  const cue = ex.cues || (!abs && ex.weightNote) || ex.goal ||
    (abs ? 'Leave load blank for bodyweight.' : 'Log the weight and reps you complete so I can track this lift.');
  const directive = coachMessage('TITAN · Lift directive', coachText(cue) +
    (ex.rir == null ? '' : coachText('Reps in reserve · ' + ex.rir)));
  const removeLift = ex.extra
    ? button('delete-lift', 'Delete lift', 'trash', 'text-btn delete-control delete-lift',
        'data-i="' + i + '" aria-label="Delete ' + esc(ex.name) + ' lift"')
    : '';
  if (!on) return article + header + directive + removeLift + '</article>';
  const stats = [
    ['Weight', ex.weightLb == null ? 'Open' : ex.weightLb, ex.weightLb == null ? '' : 'lb'],
    [timed ? 'Sets × time' : 'Sets × reps', (ex.sets ?? '—') + ' × ' + prescription, ''],
    ['Rest', ex.restSec == null ? '—' : clockText(ex.restSec), ''],
    ['RIR', ex.rir ?? '—', ''],
  ];
  const previous = history.findLast((r) => r.date < date && r.exerciseId === ex.exerciseId && isAbsKey(r.key) === abs);
  const previousLoad = previous && lastLoggedWeight(previous);
  const gridClass = (uni ? ' uni' : '') + (hasTimer ? ' has-timer' : '');
  const last = ex.lastSession || (previous ? weightText(previous) + ' lb · ' + repText(previous) : '—');
  const info = [
    ['Load note', ex.weightNote],
    ['Cues', ex.cues],
    ['Last session', last],
    ['Goal', ex.goal || '—'],
    ['Swap', ex.swap || '—'],
  ].filter(([, v]) => v);
  const fields = (field, slot, label, inputmode, value) => {
    const name = esc(ex.name + ' set ' + (slot + 1) + ' ' + label);
    const stepButton = (direction, symbol, verb) =>
      button('step-set', symbol, '', 'step-btn', 'data-direction="' + direction + '" aria-label="' + verb + ' ' + name + '"');
    return '<div class="set-field"><div class="stepper">' +
    '<input type="text" inputmode="' +
    inputmode +
    '" autocomplete="off" data-i="' +
    i +
    '" data-field="' +
    field +
    '" data-slot="' +
    slot +
    '" aria-label="' +
    name +
    '" placeholder="—" value="' +
    esc(value) +
    '">' +
    stepButton(-1, '−', 'Decrease') +
    stepButton(1, '+', 'Increase') +
    '</div></div>';
  };
  const slots = Array.from({ length: setSlotCount(ex, log) }, (_, s) => s);
  const rows = slots.map((s) => {
    const input = log.slots[s] || {};
    return (
      '<div class="set-row' +
      gridClass +
      '"><div class="set-mark"><span class="set-index" data-set="' +
      i +
      '-' +
      s +
      '">' +
      String(s + 1).padStart(2, '0') +
      '</span>' +
      button('delete-set', '', 'trash', 'delete-icon delete-control',
        'data-i="' + i + '" data-slot="' + s + '" aria-label="Delete ' + esc(ex.name) +
        ' set ' + (s + 1) + '" hidden') + '</div>' +
      fields('weight', s, 'weight in pounds', 'decimal', input.weight ?? (abs ? null : previousLoad ?? ex.weightLb)) +
      (uni
        ? fields('right', s, 'right reps', 'numeric', input.right) +
          fields('left', s, 'left reps', 'numeric', input.left)
        : fields('reps', s, timed ? 'seconds' : 'reps', 'numeric', input.reps)) +
      (hasTimer
        ? button(
            'rest',
            icon('timer') + '<span class="rest-word">Rest</span>',
            '',
            'rest-btn',
            'data-i="' +
              i +
              '" aria-label="Start ' +
              ex.restSec +
              ' second rest after set ' +
              (s + 1) +
              '"',
          )
        : '') +
      '</div>'
    );
  }).join('');
  const movement = demoInfo(ex);
  const sideNotes = uni
    ? '<details class="guidance side-notes"><summary>Side notes (optional)</summary>' +
      slots.map((slot) =>
        '<fieldset class="note-grid"><legend>Set ' + (slot + 1) + '</legend>' +
        ['right', 'left'].map((side) =>
          '<label>' + side + '<input data-i="' + i +
          '" data-slot="' + slot + '" data-field="' + side + 'Note" value="' +
          esc(log.slots[slot]?.[side + 'Note']) + '"></label>',
        ).join('') + '</fieldset>',
      ).join('') + '</details>'
    : '';
  return (
    article +
    header + directive + removeLift +
    '<div class="set-quote-slot" aria-live="polite"><aside class="set-quote" hidden><img src="' +
    esc(titanPhoto) + '" alt="" width="28" height="28"><div><small>Between sets · TITAN</small>' +
    '<blockquote></blockquote></div></aside></div>' +
    '<div class="lift-body" id="lift-' +
    i +
    '"><div class="lift-details"><div class="prescription">' +
    '<div class="metrics">' +
    stats
      .map(
        ([label, v, u]) =>
          '<div><small>' + label + '</small><b>' + esc(v) + (u ? ' <em>' + u + '</em>' : '') + '</b></div>',
      )
      .join('') +
    '</div></div>' +
    (info.length
      ? '<details class="guidance"><summary>' +
        icon('note') +
        'Lift notes &amp; goal ' +
        icon('down') +
        '</summary><dl>' +
        info.map(([l, v]) => '<dt>' + l + '</dt><dd>' + esc(v) + '</dd>').join('') +
        '</dl></details>'
      : '') +
    (uni
      ? '<p class="side-cue">' +
        icon('flag') +
        '<span><b>Right side first</b>' +
        (ex.sideNote ? ' · ' + esc(ex.sideNote) : '') +
        '</span></p>'
      : ex.sideNote
        ? '<p class="side-cue">' + esc(ex.sideNote) + '</p>'
        : '') +
    '</div><div class="logger"><div class="logger-head"><div><h3>Set log</h3><span class="save-status" data-save="' +
    i +
    '"></span></div><div class="lift-media-actions">' +
    '<button type="button" class="secondary movement-btn" data-action="demo" data-i="' + i +
      '" aria-label="View movement for ' + esc(ex.name) + '"><img loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer" src="' +
      esc(movement.src) + '" data-fallback="' + movement.fallback + '"><span>' +
      (movement.src === movement.fallback ? 'Demo pending' : 'Movement') + '</span></button>' +
    watchFormButton(ex, feed.exercises, feed.coachingVideos, i) +
    '</div></div><div class="set-labels' +
    gridClass +
    '"><span>Set</span><span>Load (lb)</span>' +
    (uni ? '<span>Right</span><span>Left</span>' : timed ? '<span>Sec</span>' : '<span>Reps</span>') +
    (hasTimer ? '<span>Timer</span>' : '') +
    '</div>' +
    rows +
    button('plates', 'Plate calculator', '', 'text-btn', 'data-i="' + i + '"') +
    (ex.sets == null ? button('add-set', 'Add set', 'plus', 'text-btn', 'data-i="' + i + '"') : '') +
    sideNotes +
    '<details class="guidance log-notes"><summary>' +
    icon('note') +
    'Session notes ' +
    icon('down') +
    '</summary><label>Lift notes<textarea data-i="' +
    i +
    '" data-field="notes">' +
    esc(log.notes) +
    '</textarea></label><label>Hit top of range<select data-i="' +
    i +
    '" data-field="manualTop">' +
    ['auto', 'yes', 'no']
      .map(
        (v, n) =>
          '<option value="' +
          v +
          '" ' +
          ((log.manualTop || 'auto') === v ? 'selected' : '') +
          '>' +
          ['Calculate from sets', 'Yes', 'No'][n] +
          '</option>',
      )
      .join('') +
    '</select></label></details></div></div></article>'
  );
}
function checkinView() {
  const s = daySession(),
    a = program?.abs;
  return (
    '<section class="panel checkin">' +
    title('Session check-in', 'note') +
    (a
      ? '<label class="abs-check"><input type="checkbox" data-check="absDone" ' +
        (s.check.absDone ? 'checked' : '') +
        '><span>Abs complete</span></label>'
      : '') +
    '<label class="bw">Bodyweight (lb)<input type="text" inputmode="decimal" data-check="bodyweightLb" placeholder="—" value="' +
    esc(s.check.bodyweightLb) +
    '"></label><div class="panel-row"><h3>Soreness</h3>' +
    button('add-sore', 'Add entry', 'plus', 'text-btn') +
    '</div>' +
    [...s.soreness]
      .filter(([, v]) => !v.deleted)
      .map(
        ([id, v]) =>
          '<div class="sore" data-sore="' +
          esc(id) +
          '"><div class="note-grid"><label>Area<input list="areas" data-field="area" value="' +
          esc(v.area) +
          '" placeholder="e.g. shoulder"></label><label>Level (0–5)<select data-field="level"><option value="">Choose</option>' +
          Array.from(
            { length: 6 },
            (_, n) =>
              '<option ' + (String(v.level) === String(n) ? 'selected' : '') + '>' + n + '</option>',
          ).join('') +
          '</select></label></div><label>Notes<textarea data-field="notes">' +
          esc(v.notes) +
          '</textarea></label>' +
          button('remove-sore', 'Remove entry', '', 'text-btn') +
          '</div>',
      )
      .join('') +
    '<datalist id="areas">' +
    ['Knee', 'Neck', 'Back', 'Shoulders'].map((a) => '<option>' + a + '</option>').join('') +
    '</datalist><div class="check-share" hidden>' +
    button('export', 'Share to TITAN', 'share', 'primary') +
    '</div></section>'
  );
}
function updateProgress() {
  const drafts = daySession().lifts;
  const restCounts = lifts.map((ex) => ex.sets == null ? Infinity : Math.max(0, setSlotCount(ex, drafts.get(ex.key)) - 1));
  const quotes = setQuoteOrder(date);
  let total = 0,
    done = 0,
    unspecified = false;
  for (const [i, e] of lifts.entries()) {
    const draft = drafts.get(e.key) || { slots: {} },
      uni = e.laterality === 'unilateral';
    const complete = Object.entries(draft.slots).filter(([, s]) =>
      uni ? numeric(s.right) !== null && numeric(s.left) !== null : numeric(s.reps) !== null,
    );
    if (e.sets == null) unspecified = true;
    else total += e.sets;
    done += complete.length;
    const mark = document.querySelector('[data-save="' + i + '"]');
    if (mark) mark.textContent = complete.length + (e.sets != null ? ' / ' + e.sets : '') + ' logged';
    if (!mark) continue;
    const logged = new Set(complete.map(([slot]) => Number(slot)));
    const logger = mark.closest('.logger');
    const badges = logger.querySelectorAll('.set-index');
    const deleteButtons = logger.querySelectorAll('[data-action="delete-set"]');
    let gap = -1;
    badges.forEach((badge, slot) => {
      const finished = logged.has(slot);
      badge.classList.toggle('done', finished);
      const values = draft.slots[slot];
      deleteButtons[slot].hidden = !values || (uni
        ? numeric(values.right) === null && numeric(values.left) === null
        : numeric(values.reps) === null);
      const nextSet = slot + 1 < badges.length ? !logged.has(slot + 1) : e.sets == null;
      if (finished && nextSet) gap = slot;
    });
    const card = logger.closest('.lift-card').querySelector('.set-quote');
    const text = gap < 0 ? '' : quotes[restIndex(restCounts, i, gap) % quotes.length];
    const quote = card.querySelector('blockquote');
    if (quote.textContent !== text) quote.textContent = text;
    card.hidden = !text;
  }
  if (!$('#completed')) return;
  refreshSyncStatus();
  $('.check-share').hidden = done === 0;
  $('#completed').textContent = done;
  const planned = unspecified ? '—' : total;
  $('#planned').textContent = planned;
  const chip = $('.progress-chip');
  chip.textContent = done + ' / ' + planned + ' sets';
  const p = total && !unspecified ? Math.min(100, Math.round((100 * done) / total)) : 0;
  $('#percent').textContent = total && !unspecified ? p + '%' : '';
  $('#percent').style.setProperty('--completion', p + '%');
  chip.style.setProperty('--completion', p + '%');
}

function heading(name, action = '', line = '') {
  return '<div class="page-head"><div><h1>' + esc(name) + '</h1>' +
    (line ? '<p class="training-line">' + esc(line) + '</p>' : '') + '</div>' + action + '</div>';
}
function flags(e) {
  const labels = [
    e.pr?.includes('weight') && 'Weight PR',
    e.pr?.includes('rep') && 'Rep PR',
    e.pr === 'yes' && 'PR',
    e.hitTopOfRange && 'Hit top',
  ].filter(Boolean);
  return labels.map((s) => '<span class="flag">' + esc(s) + '</span>').join('');
}
function renderAvatar(view, indicator) {
  return view(feed.log?.entries || [], today(), undefined, feed.avatar, indicator);
}
function historyDeleteControls(row) {
  if (!daySession(row.date).lifts.size && !history.some(item => item.date === row.date && item.key)) return '';
  const day = 'data-date="' + esc(row.date) + '"';
  return '<details class="guidance history-delete"><summary>Delete entries</summary>' +
    (row.key ? detailsOf(row).map(({ set }) => button('delete-history-set', 'Delete set ' + set, 'trash',
      'text-btn delete-control', day + ' data-lift="' + esc(row.key) + '" data-set="' + set +
      '" data-name="' + esc(row.exercise || row.exerciseId) + '"')).join('') : '') +
    button('delete-day', 'Delete workout', 'trash', 'text-btn delete-control', day) + '</details>';
}
function attendanceView() {
  const now = today();
  const month = attendanceMonth || now.slice(0, 7);
  const name = showDate(month + '-01', { month: 'long', year: 'numeric' });
  const { current, best, missed, status, hasRunStar } = gymAttendance(history, now, readWeekendRuns().values());
  const labels = {
    run: 'Weekend run of at least 1 mile', gym: 'Workout logged', rest: 'Rest or optional training', missed: 'Missed training',
    upcoming: 'Upcoming', planned: 'Training today', untracked: 'Before tracking',
  };
  const stats = [[current, 'Current streak'], [best, 'Best streak'], [missed, 'Missed in a row']];
  const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return '<section class="panel attendance" aria-labelledby="attendance-title">' +
    '<h2 class="panel-title" id="attendance-title">' + icon('today') + 'Gym attendance</h2>' +
    '<dl class="attendance-stats">' + stats.map(([value, label]) =>
      '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>' +
    '<div class="attendance-month">' +
    button('attendance-month', '‹', '', 'icon-btn', 'aria-label="Previous month" data-offset="-1"') +
    '<h3 aria-live="polite">' + name + '</h3>' +
    button('attendance-month', '›', '', 'icon-btn', 'aria-label="Next month" data-offset="1"') + '</div>' +
    '<table class="attendance-calendar" aria-label="' + name + ' attendance"><thead><tr>' +
    weekdays.map(day => '<th scope="col" abbr="' + day + '">' + day.slice(0, 3) + '</th>').join('') +
    '</tr></thead><tbody>' + monthWeeks(month).map(week => '<tr>' + week.map(day => {
      if (!day) return '<td></td>';
      const state = status(day);
      return '<td><time class="attendance-day" datetime="' + day + '" data-attendance="' + state + '"' +
        (day === now ? ' aria-current="date"' : '') + '>' + Number(day.slice(-2)) +
        (hasRunStar(day) ? '<span class="attendance-star" aria-hidden="true">★</span>' : '') +
        '<span class="attendance-sr">, ' + labels[state] +
        (hasRunStar(day) && state !== 'run' ? ', ' + labels.run : '') + '</span></time></td>';
    }).join('') + '</tr>').join('') + '</tbody></table>' +
    '<ul class="attendance-legend">' + ['gym', 'run', 'rest', 'missed'].map(state =>
      '<li><span data-attendance="' + state + '" aria-hidden="true">' + (state === 'run' ? '★' : '') + '</span>' + labels[state] + '</li>').join('') +
    '</ul><p class="attendance-note">' + (best
      ? 'Rest and optional days keep streaks going. A workout on any day counts.'
      : 'Logged workouts will appear here automatically.') + '</p></section>';
}
function historyView(indicator) {
  const choices = new Map(history.map((e) => [e.exerciseId, e.exercise || e.exerciseId]));
  if (!choices.has(selectedLift)) selectedLift = history.at(-1)?.exerciseId || '';
  const rows = history.filter((e) => e.exerciseId === selectedLift).toReversed();
  const latestLoad = rows[0] ? peak(rows[0]) : null;
  const priorSession = rows.find((row) => row.date < rows[0].date && peak(row) != null);
  const priorLoad = priorSession ? peak(priorSession) : null;
  const loadUpdate = latestLoad == null ? '' : 'Last session, your heaviest set was ' + esc(latestLoad) + ' lb' +
    indicator('history.latestWeight:' + selectedLift, latestLoad) +
    esc(priorLoad != null && latestLoad > priorLoad ? ', up from ' + priorLoad + ' lb in your previous logged session.' : '.');
  const select =
    '<label class="filter">Exercise<select id="lift-filter">' +
    [...choices]
      .map(
        ([k, v]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (k === selectedLift ? 'selected' : '') +
          '>' +
          esc(v) +
          '</option>',
      )
      .join('') +
    '</select></label>';
  return (
    heading('Lift history', rows.length ? button('export-history', 'Export history', 'share', 'primary') : '') +
    attendanceView() +
    renderAvatar(avatarSummary, indicator) +
    coachMessage('TITAN · Progress review', coachText(!rows.length
      ? 'Log your first set, Kaelen, and I’ll start tracking your working weight and volume.'
      : 'I’m tracking your working weight and estimated volume for ' +
        choices.get(selectedLift) + ' across ' + rows.length + (rows.length === 1 ? ' session.' : ' sessions.')) +
      (loadUpdate ? '<p>' + loadUpdate + '</p>' : '')) +
    (!rows.length
      ? '<section class="panel empty"><h2>No logged lifts yet</h2><p>Your first logged set will appear here.</p>' +
        button('open-today', 'Open today’s workout', 'today', 'primary') + '</section>'
      : select + coachTake(rows[0].date) +
        '<div class="charts">' +
        [
          ['weight', 'Working weight', 'lb'],
          ['volume', 'Estimated volume', 'lb × reps'],
        ]
          .map(
            ([k, n, u]) =>
              '<section class="panel chart"><div class="panel-row">' +
              title(n, 'chart') +
              '<small>' +
              u +
              '</small></div><canvas id="chart-' +
              k +
              '" role="img" aria-label="' +
              n +
              ' by session date. Values appear in the session list below."></canvas></section>',
          )
          .join('') +
        '</div>' +
        '<div class="section-head"><h2>Sessions</h2><span>' +
        rows.length +
        '</span></div><div class="history-list">' +
        rows
          .map(
            (e) =>
              '<article class="panel session"><div class="panel-row"><strong>' +
              esc(showDate(e.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })) +
              '</strong><small>' +
              '<span data-history-sync="' + history.indexOf(e) + '">' + esc(historySyncText(e)) + '</span>' +
              '</small></div><h3>' +
              esc(e.exercise || e.exerciseId) +
              '</h3><div class="session-reps"><b>' +
              esc(weightText(e)) +
              ' <small>lb</small></b><span>' +
              esc(repText(e)) +
              (isAbsKey(e.key) && e.weightNote === 'seconds' ? ' sec' : ' reps') +
              '</span></div><div class="flags">' +
              flags(e) +
              '</div><p class="muted">Volume ' +
              (volume(e) == null ? '—' : volume(e).toLocaleString('en-US') + ' lb × reps') +
              '</p>' +
              (e.notes ? '<p>' + esc(e.notes) + '</p>' : '') +
              (e.local?.notes && e.local.notes !== e.notes ? '<p>' + esc(e.local.notes) + '</p>' : '') +
              detailsOf(e.local || e)
                .filter((s) => s.rightNote || s.leftNote)
                .map(
                  (s) =>
                    '<p>Set ' +
                    s.set +
                    ' · ' +
                    esc(
                      [s.rightNote && 'R: ' + s.rightNote, s.leftNote && 'L: ' + s.leftNote]
                        .filter(Boolean)
                        .join(' / '),
                    ) +
                    '</p>',
                )
                .join('') +
              button(
                'export-for',
                'Export session',
                'share',
                'text-btn',
                'data-date="' + esc(e.date) + '"',
              ) +
              historyDeleteControls(e) +
              (hasSessionSync(e.date) ? syncLine(e.date) : '') +
              '</article>',
          )
          .join('') +
        '</div>') +
    recentCoachTakes()
  );
}
function drawCharts() {
  const entries = history.filter((e) => e.exerciseId === selectedLift);
  for (const [key, metric] of [
    ['weight', peak],
    ['volume', volume],
  ]) {
    const canvas = $('#chart-' + key);
    if (!canvas) continue;
    const width = canvas.clientWidth,
      height = 155,
      scale = window.devicePixelRatio || 1;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const vals = entries.map(metric),
      known = vals.filter((v) => v != null);
    ctx.font = '12px system-ui';
    ctx.fillStyle = '#b9bbbe';
    if (!known.length) {
      ctx.fillText('No recorded load', 8, 76);
      continue;
    }
    const hi = Math.max(1, ...known),
      left = 53,
      right = width - 18,
      top = 17,
      bottom = 122;
    const times = entries.map((e) => Date.parse(e.date)),
      start = times[0],
      end = times.at(-1);
    const x = (i) =>
      start === end ? (left + right) / 2 : left + ((right - left) * (times[i] - start)) / (end - start);
    const y = (v) => bottom - ((bottom - top) * v) / hi;
    for (let n = 0; n < 3; n++) {
      const val = (hi * n) / 2;
      ctx.fillStyle = '#b9bbbe';
      ctx.fillText(Number(val.toFixed(1)).toLocaleString('en-US'), 0, y(val) + 4);
      ctx.strokeStyle = '#404245';
      ctx.beginPath();
      ctx.moveTo(left, y(val));
      ctx.lineTo(right, y(val));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.strokeStyle = '#4169e1';
    ctx.lineWidth = 2;
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      if (pen) ctx.lineTo(x(i), y(v));
      else ctx.moveTo(x(i), y(v));
      pen = true;
    });
    ctx.stroke();
    vals.forEach((v, i) => {
      if (v == null) return;
      ctx.fillStyle = '#91adff';
      ctx.beginPath();
      ctx.arc(x(i), y(v), 4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#b9bbbe';
    ctx.textAlign = start === end ? 'center' : 'left';
    ctx.fillText(shortDate(entries[0].date), x(0), 149);
    if (end !== start) {
      ctx.textAlign = 'right';
      ctx.fillText(shortDate(entries.at(-1).date), right, 149);
    }
  }
}
function targetPrescription(text, pattern, key, indicator) {
  const match = pattern.exec(text);
  if (!match) return esc(text);
  const [, prefix, first, separator, last, suffix] = match;
  const side = prefix.trim().toLowerCase();
  const valueKey = side ? key + '.' + side : key;
  const firstChange = indicator(valueKey, Number(first));
  if (last === undefined) return esc(text) + firstChange;
  const lastChange = indicator(valueKey + '.max', Number(last));
  const joiner = firstChange || lastChange ? ' ' + separator.trim() + ' ' : separator;
  return esc(prefix + first) + firstChange + esc(joiner + last) + lastChange + esc(suffix);
}

const targetWeightPattern = /^(\s*(?:(?:right|left)\s+)?)(\d+(?:\.\d+)?)(?:(\s*[-–—]\s*)(\d+(?:\.\d+)?))?(\s*lb\b.*|\s*)$/i;
const targetRepsPattern = /^(\s*)(\d+)(?:(\s*[-–—]\s*)(\d+))?(\s*(?:each (?:arm|side|leg))?\s*)$/i;

function targetReps(text, exerciseId, indicator) {
  const sides = /^(\d+)(\s+right;\s*left\s+)(\d+)(\s*[x×]\s*)(.+)$/i.exec(text);
  if (!sides) return targetPrescription(text, targetRepsPattern, 'targets.reps:' + exerciseId, indicator);
  const [, right, sideLabel, sets, times, left] = sides;
  return right + indicator('targets.rightReps:' + exerciseId, Number(right)) + esc(sideLabel) +
    sets + indicator('targets.leftSets:' + exerciseId, Number(sets)) + esc(times) +
    targetPrescription(left, targetRepsPattern, 'targets.leftReps:' + exerciseId, indicator);
}

function targetRecordedLoad(last, exerciseId, indicator) {
  const text = weightText(last);
  const loads = text.split('/');
  if (loads.length === 1) {
    return esc(text) + ' lb' + indicator('targets.lastWeight:' + exerciseId, numeric(text));
  }
  return loads.map((load, index) => esc(load) +
    indicator('targets.lastSetWeight:' + JSON.stringify([exerciseId, index + 1]), numeric(load))).join('/') + ' lb';
}

function targetsView(indicator) {
  const targets = feed.targets?.targets || [];
  return (
    heading('Next targets') +
    coachMessage('TITAN · Progression', coachText('Kaelen, use these targets for your next session. Log what you complete so I can see where to push next.')) +
    (feed.targets?.updated && validDate(feed.targets.updated)
      ? '<p class="muted">Updated ' +
        esc(showDate(feed.targets.updated, { month: 'long', day: 'numeric', year: 'numeric' })) +
        ' · TITAN</p>'
      : '') +
    '<div class="target-grid">' +
    targets
      .map((t) => {
        const last = history.findLast((e) => e.exerciseId === t.exerciseId && !isAbsKey(e.key));
        const weightKey = 'targets.weight:' + t.exerciseId;
        const weight = t.nextWeightText
          ? targetPrescription(t.nextWeightText, targetWeightPattern, weightKey, indicator)
          : esc(t.nextWeightLb ?? '—') + ' <span class="target-unit">lb</span>' + indicator(weightKey, t.nextWeightLb);
        const reps = targetReps(String(t.targetReps ?? '—'), t.exerciseId, indicator);
        return (
          '<article class="panel target">' +
          title(t.name || t.exerciseId, 'targets') +
          '<div class="target-load">' +
          weight +
          '</div><strong>' +
          esc(t.targetSets ?? '—') +
          indicator('targets.sets:' + t.exerciseId, t.targetSets) +
          ' × ' +
          reps +
          ' reps</strong>' +
          (t.rule ? coachMessage('TITAN · Next step', coachText(t.rule)) : '') +
          (last
            ? '<small>Last logged · ' +
              esc(shortDate(last.date)) +
              ' · ' +
              targetRecordedLoad(last, t.exerciseId, indicator) + ' · ' +
              esc(repText(last)) +
              '</small>'
            : '') +
          '</article>'
        );
      })
      .join('') +
    '</div>' +
    (!targets.length
      ? '<section class="panel empty"><h2>No targets posted yet</h2>' +
        button('open-sample', 'Try the sample workout', 'today', 'primary') + '</section>'
      : '')
  );
}
function creditsView() {
  return (
    heading('Attribution') +
    '<section class="panel credits"><h2>Exercise illustrations</h2><p>Bryl Lim created the workout-guide illustrations. Some first frames use work by Everkinetic. The app resizes the source poses and combines them into looping illustrations. These adaptations remain under Creative Commons Attribution-ShareAlike 4.0 International.</p><p><a href="https://github.com/bryllim/workout-guide">Bryl Lim · workout-guide</a> · <a href="https://github.com/everkinetic/data">Everkinetic</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p><h2>Gym clips</h2><p>The optional video library uses GymPlan clips from namnq’s workout-free-videos v2.0.0, released under CC0 1.0 Universal.</p><p><a href="https://github.com/namnq/workout-free-videos">Clip source</a> · <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a></p><h2>Starter artwork</h2><p>The animated equipment placeholders are original CC0 illustrations. Barlow Condensed by Jeremy Tribby is distributed under the SIL Open Font License.</p><p><a href="./demos/CREDITS.md">Per-exercise demo credits</a> · <a href="./demos/licenses/CC-BY-SA-4.0.txt">BY-SA license</a> · <a href="./demos/licenses/CC0-1.0.txt">CC0 dedication</a> · <a href="./assets/fonts/OFL.txt">Font license</a></p></section>'
  );
}
function dialog(name, body) {
  $('#dialog-body').innerHTML =
    '<div class="dialog-head"><h2 id="dialog-title">' +
    esc(name) +
    '</h2>' +
    button('close', '', 'close', 'icon-btn', 'aria-label="Close"') +
    '</div>' +
    body +
    '<p id="dialog-status" role="status"></p>';
  if (!$('#dialog').open) $('#dialog').showModal();
}
function finishSwap(ex) {
  $('#dialog').close();
  recompute();
  setupProgram(false);
  render();
  scheduleSync();
  const i = lifts.findIndex(item => item.key === ex.key);
  $('[data-action="swap"][data-i="' + i + '"]')?.focus({ preventScroll: true });
}

function swapDialog(ex) {
  const plan = ex.planned || ex;
  const headings = {
    recent: 'Your recent swaps', titan: 'TITAN suggests',
    muscle: 'Same muscle', library: 'Exercise library', results: 'Library results',
  };
  dialog('Swap exercise', '<p class="swap-current">' + esc(ex.name) + '</p>' +
    '<form id="swap-form"><input type="search" aria-label="Search exercises or enter a custom name" ' +
    'placeholder="Search or type a name" autocomplete="off" maxlength="160">' +
    '<button class="primary" disabled>Custom</button></form><div id="swap-list"></div>');
  const form = $('#swap-form');
  const search = form.querySelector('input');
  const list = $('#swap-list');
  function showChoices() {
    const choices = swapChoices(plan, feed.exercises, search.value);
    form.querySelector('button').disabled = !search.value.trim();
    list.innerHTML = Object.entries(choices).map(([group, names]) =>
      names.length ? '<h3>' + headings[group] + '</h3>' +
        names.map(name => '<button type="button" class="swap-choice">' + esc(name) +
          icon('swap') + '</button>').join('') : ''
    ).join('') || '<p>No library matches. Use Custom to log this name.</p>';
    list.scrollTop = 0;
  }
  function choose(name) {
    if (!name) return;
    changeSwap(date, { ...plan, split: splitAt(date) }, name, feed.exercises, history);
    finishSwap(ex);
  }
  search.oninput = showChoices;
  form.onsubmit = event => {
    event.preventDefault();
    choose(search.value.trim());
  };
  list.onclick = event => {
    const choice = event.target.closest('.swap-choice');
    if (choice) choose(choice.textContent);
  };
  showChoices();
  $('#dialog').scrollTop = 0;
}

function restoreExercise(ex) {
  const lift = daySession().lifts.get(ex.key);
  if (undoSwap(date, lift)) return finishSwap(ex);
  dialog('Undo swap?', '<p>Move the logged sets from ' + esc(ex.name) + ' back to ' +
    esc(ex.planned.name) + '? Your weights, reps and notes stay with the sets.</p>' +
    '<form method="dialog" class="delete-actions"><button class="secondary" autofocus>Cancel</button>' +
    '<button type="button" class="primary" id="confirm-swap">Undo swap</button></form>');
  $('#confirm-swap').onclick = () => {
    undoSwap(date, lift, true);
    finishSwap(ex);
  };
}

function deleteDialog(day, scope, name) {
  const removal = deletion(day, logEntries(), scope);
  if (!removal.hasEntries) return;
  const heading = scope.set ? 'Delete set ' + scope.set + '?' : scope.lift ? 'Delete lift?' : 'Delete workout?';
  const summary = scope.set ? 'Remove set ' + scope.set + ' from ' + name + '.' :
    scope.lift ? 'Remove all logged sets and notes for ' + name + '.' :
      'Remove logged lifts and lift notes' + (readWeekendRuns().has(day) ? ' and the weekend run' : '') + ' for ' + shortDate(day) + '. Your check-in stays.';
  dialog(heading, '<p>' + esc(summary) + '</p>' + (removal.marksLog ? '<p>' +
    (scope.set ? 'The matching Log row will be marked removed.' : 'Matching Log rows will be marked removed.') +
    '</p>' : '') +
    '<form method="dialog" class="delete-actions"><button class="secondary" value="cancel" autofocus>Cancel</button>' +
    '<button class="delete-confirm" value="delete">Delete</button></form>');
  onDeleteConfirmation($('#dialog'), () => {
    const confirmed = deletion(day, logEntries(), scope);
    if (confirmed.marksLog && !removal.marksLog) {
      deleteDialog(day, scope, name);
      return;
    }
    confirmed.apply();
    recompute();
    setupProgram(false);
    render();
    tell(scope.set ? 'Set deleted.' : scope.lift ? 'Lift deleted.' : 'Workout deleted.');
  });
}
function plateDialog(weight) {
  dialog('Plate calculator',
    '<label>Target including bar (lb)<input id="plate-target" type="number" step="any" inputmode="decimal"></label>' +
    '<label>Empty bar (lb)<input id="plate-bar" type="number" step="any" inputmode="decimal" value="45"></label>' +
    '<p>Plate sizes (lb) · ' + plateSizes.join(', ') + '</p><p id="plate-result" role="status"></p>');
  const target = $('#plate-target'), bar = $('#plate-bar');
  target.value = weight;
  function update() {
    const plan = platePlan(target.valueAsNumber, bar.valueAsNumber);
    const result = $('#plate-result');
    if (plan.error) {
      result.textContent = plan.error;
      return;
    }
    const load = plan.plates.map(({ count, size }) => count + ' × ' + size + ' lb').join(' + ');
    result.textContent = (plan.next == null ? '' : 'Closest loadable totals are ' + plan.total + ' and ' + plan.next + ' lb. ') +
      'For ' + plan.total + ' lb: ' + (load ? 'load ' + load + ' on each side.' : 'use the empty bar.');
  }
  target.oninput = bar.oninput = update;
  update();
}
function availableDates() {
  return [
    ...new Set(
      [
        today(),
        date,
        ...(feed.dates?.dates || []),
        feed.meta?.latestWorkoutDate,
        ...sessions.keys(),
        ...readWeekendRuns().keys(),
      ].filter(validDate),
    ),
  ]
    .sort()
    .reverse();
}
function datesDialog() {
  dialog(
    'Workout date',
    '<label>Choose date<input id="pick-date" type="date" value="' +
      date +
      '"></label><div class="date-list">' +
      availableDates()
        .map((d) =>
          button(
            'choose-date',
            d === sampleDate ? 'Sample workout' :
              esc(showDate(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })) +
                (d === today() ? ' · Today' : ''),
            d === date ? 'check' : 'today',
            'secondary',
            'data-date="' + d + '"',
          ),
        )
        .join('') +
      '</div>',
  );
}
function setDay(d) {
  if (!validDate(d)) return;
  $('#dialog').close();
  changeDay(d);
}
function changeDay(d) {
  date = d;
  followToday = d === today();
  pendingUpdate = null;
  ready = false;
  $('#page').innerHTML = '<p role="status">Opening workout…</p>';
  loadDay();
}
function flushUpdate() {
  setTimeout(() => {
    if (pendingUpdate && !$('#dialog').open && !document.activeElement?.matches('input,textarea,select,#weekend-run-form button')) {
      const update = pendingUpdate;
      pendingUpdate = null;
      update();
    }
  }, 0);
}
document.addEventListener('focusout', () => { flushUpdate(); scheduleSync(300); });
$('#dialog').addEventListener('close', flushUpdate);
function demoDialog(ex) {
  const d = demoInfo(ex);
  dialog(
    ex.name || ex.exerciseId,
    '<img class="enlarged" referrerpolicy="no-referrer" src="' +
      esc(d.src) +
      '" data-fallback="' +
      d.fallback +
      '" alt="' +
      esc(
        (d.src === d.fallback ? 'Equipment placeholder for ' : 'Demonstration of ') +
          (ex.name || ex.exerciseId),
      ) +
      '">' +
      movementSteps(ex, feed.exercises) +
      '<p class="muted demo-caption">' +
      esc(d.caption) +
      '</p><a href="#attribution" data-action="credits">Attribution</a>',
  );
}
function coachingVideoDialog(ex) {
  const video = coachingVideoFor(ex, feed.exercises, feed.coachingVideos);
  if (!video) return;
  const title = video.title || 'Watch form for ' + ex.name;
  const player = document.createElement('iframe');
  player.className = 'coaching-player';
  player.title = title;
  player.referrerPolicy = 'strict-origin-when-cross-origin';
  player.allow = 'encrypted-media; fullscreen; picture-in-picture';
  player.src = 'https://www.youtube-nocookie.com/embed/' + video.id + '?playsinline=1';
  dialog(title, '<a class="coaching-link" target="_blank" rel="noopener" href="' +
    esc(video.url) + '">Open on YouTube</a>');
  // Cross-origin player failures can look like successful iframe loads.
  // Keep the original link available even when the embedded player is blocked.
  if (navigator.onLine) $('.coaching-link').before(player);
  $('#dialog').addEventListener('close', () => player.remove(), {once:true});
}
function localExport(d, allHistory) {
  const s = daySession(d),
    onDate = history.filter((e) => e.date === d);
  const rows = allHistory ? onDate : onDate.filter((e) => e.source === 'device' || e.synced);
  const soreness = [...s.soreness.values()]
    .filter((v) => !v.deleted && (v.area || v.notes || numeric(v.level) != null))
    .map((v) => ({ area: v.area || '', level: numeric(v.level), notes: v.notes || '' }));
  return {
    rows,
    json: {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      workoutDate: d,
      split: splitAt(d),
      bodyweightLb: numeric(s.check.bodyweightLb),
      absDone: s.check.absDone ?? null,
      soreness,
      lifts: rows.map(exportedLift),
    },
  };
}
function exportDialog(d = date, allHistory = false) {
  exportDate = d;
  exportingHistory = allHistory;
  const { json } = localExport(d, allHistory),
    days = [...new Set([d, ...history.map((e) => e.date), ...sessions.keys()])].sort().reverse();
  const text = compact(json);
  dialog(
    'Share to TITAN',
    (allHistory
      ? '<label>Session<select id="export-date">' +
        days.map((day) => '<option ' + (d === day ? 'selected' : '') + '>' + day + '</option>').join('') +
        '</select></label>'
      : '') +
      '<label>Session summary<textarea class="summary" id="summary" readonly rows="' +
      Math.min(10, Math.max(3, text.split('\n').length + 1)) +
      '">' +
      esc(text) +
      '</textarea></label><div class="export-actions">' +
      button('copy', 'Copy text', 'copy', 'primary') +
      (navigator.share ? button('share-text', 'Share text', 'share', 'secondary') : '') +
      '</div><div class="export-actions">' +
      button('json', 'JSON', 'download', 'secondary') +
      button('csv', 'CSV', 'download', 'secondary') +
      (navigator.canShare ? button('share-json', 'Share JSON', 'share', 'secondary') : '') +
      (allHistory ? button('csv-all', 'Full history CSV', 'download', 'secondary') : '') +
      '</div>',
  );
}
function download(name, blob) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function doExport(action) {
  const { json, rows } = localExport(exportDate, exportingHistory),
    txt = compact(json),
    name = 'TITAN-' + exportDate;
  if (action === 'copy') {
    try {
      await navigator.clipboard.writeText(txt);
      tell('Session summary copied.');
    } catch {
      $('#summary').select();
      if (document.execCommand('copy')) tell('Session summary copied.');
      else tell('Select and copy the session summary.');
    }
  } else if (action === 'share-text') {
    await navigator.share({ text: txt });
  } else if (action === 'csv' || action === 'csv-all') {
    download(
      (action === 'csv-all' ? 'TITAN-history' : name) + '.csv',
      new Blob([csvText(action === 'csv-all' ? history : rows)], { type: 'text/csv;charset=utf-8' }),
    );
  } else {
    const file = new File([JSON.stringify(json, null, 2)], name + '.json', { type: 'application/json' });
    if (action === 'share-json' && navigator.canShare?.({ files: [file] }))
      await navigator.share({ files: [file] });
    else {
      download(file.name, file);
      if (action === 'share-json') tell('JSON downloaded for sharing.');
    }
  }
}
const syncingSessions = new Set();
function syncLine(session, todayView = false) {
  const scope = todayView ? '' : session;
  return '<div class="sync-line"><span data-sync-state="' + esc(session) + '" role="status">' +
    esc(sessionSyncStatus(session)) + '</span><div class="sync-actions">' +
    button('sync-now', 'Sync now', '', 'text-btn',
      'data-scope="' + esc(scope) + '"' + (syncingSessions.has(scope) ? ' disabled' : '')) +
    (todayView ? button('sync-settings', 'Sync settings', '', 'text-btn') : '') + '</div></div>';
}
function refreshSyncStatus() {
  for (const status of document.querySelectorAll('[data-sync-state]'))
    status.textContent = sessionSyncStatus(status.dataset.syncState);
  for (const control of document.querySelectorAll('[data-action="sync-now"]'))
    control.disabled = syncingSessions.has(control.dataset.scope);
  for (const status of document.querySelectorAll('[data-history-sync]')) {
    const row = history[status.dataset.historySync];
    if (row) status.textContent = historySyncText(row);
  }
  const progress = $('#workout-save-state');
  if (progress) {
    const local = [...daySession().lifts.values()].map(lift => toLocalRow(date, '', lift)).filter(Boolean);
    progress.textContent = !local.length ? 'No sets logged' :
      local.every(liftIsSynced) ? 'Synced with TITAN' : 'Unsynced sets saved on this device';
    $('#delete-today').hidden = !readWeekendRuns().has(date) && !daySession().lifts.size && !history.some(row => row.date === date && row.key);
  }
}
function historySyncText(row) {
  if (row.key && row.local) return liftIsSynced(row.local) ? 'Synced with TITAN' : 'On device';
  if (row.source === 'TITAN') return row.key || row.synced ? 'Synced with TITAN' : 'TITAN log';
  const local = daySession(row.date).lifts.get(row.key);
  const draft = local && toLocalRow(row.date, '', local);
  return liftIsSynced(draft || row) ? 'Synced with TITAN' : 'On device';
}
function syncDialog() {
  const {url,key} = syncSettings();
  dialog('Sheet sync', '<form id="sync-form"><p>Completed sets, lift notes, and weekend runs go to the Log tab. Anyone with access to the sheet can read them.</p>' +
    '<label>Apps Script web app URL<input id="sync-url" type="url" autocomplete="off" value="' + esc(url) + '"></label>' +
    '<label>Shared key<input id="sync-key" type="password" autocomplete="off" value="' + esc(key) + '"></label>' +
    '<p>Clear both fields to pause. Pending sets stay on this device.</p><button class="primary" type="submit">Save settings</button></form>');
}
document.addEventListener('submit', e => {
  if (e.target.id === 'weekend-run-form') {
    e.preventDefault();
    const fields = e.target.elements;
    try {
      saveWeekendRun(date, {
        distance: fields.distance.value, time: fields.time.value, notes: fields.notes.value,
      });
      render();
      tell('Weekend run saved.');
      flushUpdate();
    } catch (err) {
      $('#run-error').textContent = err.message;
      const invalid = err.message.includes('distance') ? fields.distance :
        err.message.includes('notes') ? fields.notes : fields.time;
      invalid.setAttribute('aria-invalid', 'true');
      invalid.focus();
    }
    return;
  }
  if (e.target.id !== 'sync-form') return;
  e.preventDefault();
  try {
    configureSync($('#sync-url').value,$('#sync-key').value);
    $('#dialog').close();
    refreshSyncStatus();
  } catch (err) { tell(err.message); }
});

async function keepScreenAwake(timer) {
  if (!timer || timer.finished || timer.lock || timer.requesting || document.hidden || !navigator.wakeLock) return;
  timer.requesting = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (activeTimer !== timer || timer.finished || document.hidden) { await lock.release(); return; }
    timer.lock = lock;
    $('#wake-status').textContent = 'Keeping screen awake';
    lock.addEventListener('release', () => {
      timer.lock = null;
      if (activeTimer === timer && !timer.finished) $('#wake-status').textContent = 'Keep the screen awake';
    });
  } catch { /* The elapsed-time countdown also works without a wake lock. */ }
  finally { timer.requesting = false; }
}
function releaseScreen(timer) {
  timer?.lock?.release().catch(() => {});
}
function timerPaint() {
  if (!activeTimer) {
    $('#timer').hidden = true;
    return;
  }
  const remaining = Math.max(0, Math.ceil((activeTimer.end - Date.now()) / 1000));
  $('#timer').hidden = false;
  $('#time-left').textContent = clockText(remaining);
  $('#timer-label').textContent = remaining ? 'Rest · ' + activeTimer.name : 'Rest complete';
  if (!remaining && !activeTimer.finished) {
    activeTimer.finished = true;
    releaseScreen(activeTimer);
    $('#wake-status').textContent = '';
    clearInterval(tick);
    $('#timer').classList.add('finished');
    navigator.vibrate?.([150, 80, 150]);
    if (audioContext?.state === 'running') {
      const osc = audioContext.createOscillator(),
        gain = audioContext.createGain();
      osc.connect(gain);
      gain.connect(audioContext.destination);
      osc.frequency.value = 740;
      gain.gain.setValueAtTime(0.1, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.32);
      osc.start();
      osc.stop(audioContext.currentTime + 0.33);
    }
  }
}
function startTimer(ex) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      audioContext ??= new AC();
      audioContext.resume().catch(() => {});
    }
  } catch {}
  clearInterval(tick);
  releaseScreen(activeTimer);
  activeTimer = { end: Date.now() + ex.restSec * 1000, name: ex.name };
  $('#timer').classList.remove('finished');
  $('#timer').innerHTML =
    icon('timer') +
    '<div><b id="timer-label" role="status"></b><small id="wake-status">Keep the screen awake</small></div><strong id="time-left" role="timer"></strong>' +
    button('stop-rest', '', 'close', 'icon-btn', 'aria-label="Dismiss rest timer"');
  timerPaint();
  tick = setInterval(timerPaint, 200);
  keepScreenAwake(activeTimer);
}
function writeLift(i, field, value, slot, defaultWeight) {
  const ex = lifts[i],
    local = daySession().lifts.get(ex.key),
    pairs = [];
  if (!local?.meta) pairs.push([fieldKey(date, 'lift', ex.key, 'meta'), { ...ex, split: splitAt(date) }]);
  if (defaultWeight !== undefined && local?.slots[slot]?.weight === undefined)
    pairs.push([fieldKey(date, 'lift', ex.key, 'weight', slot), defaultWeight]);
  pairs.push([fieldKey(date, 'lift', ex.key, field, slot ?? null), value]);
  if (slot != null) pairs.push(...enrollSet(date,ex.key,slot));
  save(pairs);
  scheduleSync(1000);
}
function handleInput(e) {
  if (e.target.closest('#weekend-run-form')) {
    const fields = e.target.form.elements;
    const pace = runPace(fields.distance.value, fields.time.value);
    $('#run-pace').textContent = pace ? 'Pace · ' + pace + ' min/mi' : '';
    $('#run-error').textContent = '';
    e.target.removeAttribute('aria-invalid');
    return;
  }
  const el = e.target,
    field = el.dataset.field,
    sore = el.closest('[data-sore]');
  if (el.dataset.check) {
    if (el.dataset.check === 'bodyweightLb' && !validInput(el, false)) return;
    save([
      [fieldKey(date, 'check', 'split'), splitAt(date)],
      [fieldKey(date, 'check', el.dataset.check), el.type === 'checkbox' ? el.checked : el.value],
    ]);
  } else if (field && sore) {
    const id = sore.dataset.sore;
    save([[fieldKey(date, 'sore', id, field), el.value]]);
    const combined = Object.values({ ...daySession().soreness.get(id), [field]: el.value }).join(' ');
    if (!daySession().check.reminder && /sharp pain|numbness/i.test(combined)) {
      save([[fieldKey(date, 'check', 'reminder'), true]]);
      tell('Stop and get it checked if pain is sharp or radiating.');
    }
  } else if (field && el.hasAttribute('data-i')) {
    if (['reps', 'right', 'left', 'weight'].includes(field) && !validInput(el, field !== 'weight')) return;
    const weight = ['reps', 'right', 'left'].includes(field) && el.value !== ''
      ? el.closest('.set-row').querySelector('[data-field="weight"]').value
      : undefined;
    writeLift(Number(el.dataset.i), field, el.value, el.dataset.slot, weight);
  } else return;
  recompute();
  updateProgress();
}
function validInput(el, integer) {
  const val = el.value;
  const ok =
    val === '' ||
    ((integer ? /^\d+$/ : /^(?:\d+(?:\.\d*)?|\.\d+)$/).test(val) && Number.isFinite(Number(val)));
  el.setCustomValidity(
    ok ? '' : integer ? 'Enter whole reps, zero or more.' : 'Enter a load of zero or more.',
  );
  el.setAttribute('aria-invalid', String(!ok));
  if (!ok) el.reportValidity();
  return ok;
}
document.addEventListener('input', handleInput);
document.addEventListener('change', (e) => {
  if (e.target.id === 'lift-filter') {
    selectedLift = e.target.value;
    render();
  }
  if (e.target.id === 'pick-date') setDay(e.target.value);
  if (e.target.id === 'export-date') exportDialog(e.target.value, true);
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('#nav a[href="#today"]') && date !== today()) {
    changeDay(today());
  }
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const act = btn.dataset.action,
    i = Number(btn.dataset.i),
    ex = lifts[i];
  try {
    switch (act) {
      case 'attendance-month': {
        const offset = btn.dataset.offset;
        attendanceMonth = shiftMonth(attendanceMonth || today().slice(0, 7), Number(offset));
        $('.attendance').outerHTML = attendanceView();
        $('.attendance [data-offset="' + offset + '"]').focus({ preventScroll: true });
        break;
      }
      case 'swap':
        swapDialog(ex);
        break;
      case 'undo-swap':
        restoreExercise(ex);
        break;
      case 'toggle': {
        const opening = !expanded.has(ex.key);
        if (opening) expanded.add(ex.key);
        else expanded.delete(ex.key);
        render();
        const toggle = document.querySelector('[data-action="toggle"][data-i="' + i + '"]');
        toggle?.focus({ preventScroll: true });
        if (opening && matchMedia('(max-width: 740px)').matches) {
          const logger = toggle.closest('.lift-card').querySelector('.logger');
          logger.scrollIntoView({ block: 'nearest' });
        }
        break;
      }
      case 'plates':
        plateDialog(btn.closest('.logger').querySelector('[data-field="weight"]').value);
        break;
      case 'demo':
        demoDialog(ex);
        break;
      case 'watch-form':
        coachingVideoDialog(ex);
        break;
      case 'delete-set':
        deleteDialog(date, { lift: ex.key, set: Number(btn.dataset.slot) + 1 }, ex.name);
        break;
      case 'delete-lift':
        deleteDialog(date, { lift: ex.key }, ex.name);
        break;
      case 'delete-run': {
        const day = date;
        dialog('Delete weekend run?', '<p>Remove the weekend run for ' + esc(shortDate(day)) +
          '.</p><form method="dialog" class="delete-actions"><button class="secondary" value="cancel" autofocus>Cancel</button>' +
          '<button class="delete-confirm" value="delete">Delete</button></form>');
        onDeleteConfirmation($('#dialog'), () => {
          saveWeekendRun(day, null);
          render();
          tell('Weekend run deleted.');
        });
        break;
      }
      case 'delete-day':
        deleteDialog(btn.dataset.date, { wholeWorkout: true });
        break;
      case 'delete-history-set':
        deleteDialog(btn.dataset.date, { lift: btn.dataset.lift, set: Number(btn.dataset.set) }, btn.dataset.name);
        break;
      case 'credits':
      case 'close':
        $('#dialog').close();
        break;
      case 'open-latest':
        location.hash = 'today';
        if (latest) changeDay(latest.date);
        break;
      case 'open-today':
      case 'open-sample':
        location.hash = 'today';
        changeDay(act === 'open-sample' ? sampleDate : today());
        window.scrollTo(0, 0);
        break;
      case 'sync-now': {
        const scope = btn.dataset.scope;
        syncingSessions.add(scope);
        refreshSyncStatus();
        try {
          tell(await syncNow(scope || undefined));
        } finally {
          syncingSessions.delete(scope);
          refreshSyncStatus();
        }
        break;
      }
      case 'sync-settings':
        syncDialog();
        break;
      case 'dates':
        datesDialog();
        break;
      case 'choose-date':
        setDay(btn.dataset.date);
        break;
      case 'step-set': {
        const input = btn.closest('.stepper').querySelector('input');
        const step = input.dataset.field === 'weight' ? 5 : 1;
        const value = (numeric(input.value) ?? 0) + step * Number(btn.dataset.direction);
        input.value = String(Math.max(0, Number(value.toFixed(10))));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        break;
      }
      case 'rest':
        startTimer(ex);
        break;
      case 'stop-rest':
        clearInterval(tick);
        releaseScreen(activeTimer);
        activeTimer = null;
        timerPaint();
        break;
      case 'add-set': {
        const s = daySession().lifts.get(ex.key);
        writeLift(
          i,
          'extraSets',
          Math.max(1, s?.extraSets || 0, ...Object.keys(s?.slots || {}).map((n) => Number(n) + 1)) + 1,
        );
        recompute();
        render();
        break;
      }
      case 'add-sore':
        save([[fieldKey(date, 'sore', crypto.randomUUID(), 'area'), '']]);
        recompute();
        render();
        document.querySelector('.sore:last-of-type input')?.focus();
        break;
      case 'remove-sore':
        save([[fieldKey(date, 'sore', btn.closest('[data-sore]').dataset.sore, 'deleted'), true]]);
        recompute();
        render();
        break;
      case 'export':
        exportDialog();
        break;
      case 'export-history':
        exportDialog(history.at(-1)?.date || date, true);
        break;
      case 'export-for':
        exportDialog(btn.dataset.date, true);
        break;
      default:
        await doExport(act);
    }
  } catch (err) {
    if (err.name !== 'AbortError') tell('That action could not finish. Try again.');
  }
});
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.dataset.fallback) {
      const fallback = img.dataset.fallback;
      delete img.dataset.fallback;
      img.src = './' + fallback;
      img.alt = 'Equipment placeholder';
      if (img.classList.contains('enlarged') && $('.demo-caption'))
        $('.demo-caption').textContent = 'Equipment placeholder · Demo pending.';
    }
  },
  true,
);
$('#dialog').addEventListener('click', (e) => {
  if (e.target === $('#dialog')) {
    const r = $('#dialog').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      $('#dialog').close();
  }
});
window.addEventListener('hashchange', () => {
  if ($('#dialog').open) $('#dialog').close();
  render();
  window.scrollTo(0, 0);
});
window.addEventListener('resize', () => {
  if (route() === 'history') drawCharts();
});
function setConnection() {
  $('#availability').textContent = !navigator.onLine
    ? 'Offline'
    : navigator.serviceWorker?.controller
      ? 'Offline ready'
      : 'Online';
}
window.addEventListener('online', () => {
  setConnection();
  scheduleSync();
  if (ready) loadDay(false);
});
window.addEventListener('offline', () => {
  setConnection();
  refreshSyncStatus();
});
for (const event of ['online', 'offline']) window.addEventListener(event, () => {
  const page = $('#page .motivation');
  if (page) mountMotivation(page);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) scheduleSync();
  else {
    timerPaint();
    keepScreenAwake(activeTimer);
    scheduleSync();
    if (ready && followToday && date !== today()) {
      changeDay(today());
    } else if (ready) loadDay(false);
  }
});
setInterval(() => {
  if (ready && followToday && !document.hidden && date !== today()) {
    changeDay(today());
  }
}, 30000);
async function init() {
  setupNavigation();
  renderNav();
  await openStore(
    (msg) => {
      deviceNotice = msg;
      displayBanners();
    },
    () => {
      if (ready) {
        recompute();
        if (document.activeElement?.matches('input,textarea,select,#weekend-run-form button')) updateProgress();
        else {
          setupProgram(false);
          render();
        }
      }
    },
  );
  setConnection();
  await loadDay();
  startSync(refreshSyncStatus);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', setConnection);
    try {
      await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      setConnection();
    } catch {
      deviceNotice = 'Offline installation is unavailable in this browser.';
      displayBanners();
    }
  }
}
init().catch(() => {
  deviceNotice = 'Unable to open the tracker. Reload to retry.';
  displayBanners();
});
