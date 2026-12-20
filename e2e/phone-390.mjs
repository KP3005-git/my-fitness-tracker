import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.env.PHONE_SHOTS || join(root, 'docs/screenshots/phone-390');
let port;
let app;

// Pages that are allowed to overflow the 390px viewport. Add an issue number
// if the check finds a real overflow on main; do not fix it in this change.
const overflowAllow = new Set(
  (process.env.PHONE_OVERFLOW_ALLOW || '').split(',').map((s) => s.trim()).filter(Boolean),
);

const pages = [
  { name: 'today', hash: '#today' },
  { name: 'history', hash: '#history' },
  { name: 'avatar', hash: '#avatar' },
  { name: 'targets', hash: '#targets' },
  { name: 'motivation', hash: '#motivation' },
];

let browser;
let server;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: next } = probe.address();
      probe.close((err) => (err ? reject(err) : resolve(next)));
    });
  });
}


function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/serve.mjs'], {
      cwd: root,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const fail = (err) => {
      child.kill('SIGTERM');
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error('Server did not start.\n' + output)), 20000);
    const onData = (chunk) => {
      output += chunk;
      if (output.includes('My Fitness Tracker at')) {
        clearTimeout(timer);
        child.stdout.off('data', onData);
        resolve(child);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (chunk) => {
      output += chunk;
    });
    child.on('error', fail);
    child.on('exit', (code) => {
      if (code) fail(new Error('Server exited ' + code + '\n' + output));
    });
  });
}

async function audit(page, name) {
  const errors = [];
  const onConsole = (msg) => {
    if (msg.type() !== 'error') return;
    // Dated workout files are optional; the app falls back to the weekly template.
    const url = (msg.location() && msg.location().url) || '';
    if (/\/data\/workouts\/\d{4}-\d{2}-\d{2}\.json$/.test(url)) return;
    errors.push(msg.text() + (url ? ' (' + url + ')' : ''));
  };
  const onError = (err) => errors.push(String(err && err.message ? err.message : err));
  page.on('console', onConsole);
  page.on('pageerror', onError);
  await page.goto(app + name.hash, { waitUntil: 'domcontentloaded' });
  if (name.name === 'history') {
    const calendar = page.getByRole('region', { name: 'Gym attendance' });
    await calendar.waitFor();
    const month = await calendar.getByRole('heading', { level: 3 }).textContent();
    await calendar.getByRole('button', { name: 'Previous month' }).click();
    assert.notEqual(await calendar.getByRole('heading', { level: 3 }).textContent(), month);
    await calendar.getByRole('button', { name: 'Next month' }).click();
    assert.equal(await calendar.getByRole('heading', { level: 3 }).textContent(), month);
  }
  await page.waitForTimeout(400);
  const measure = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const clientWidth = doc.clientWidth;
    const scrollWidth = Math.max(doc.scrollWidth, body ? body.scrollWidth : 0);
    // Intentional overflow:auto / overflow:scroll containers (tables, carousels)
    // clip their children and do not widen the document.
    return { clientWidth, scrollWidth, overflow: scrollWidth > clientWidth + 1 };
  });
  mkdirSync(shots, { recursive: true });
  await page.screenshot({
    path: join(shots, name.name + '.png'),
    animations: 'disabled',
  });
  page.off('console', onConsole);
  page.off('pageerror', onError);
  const ignored = overflowAllow.has(name.name);
  return { errors, measure, ignored };
}

before(async () => {
  port = Number(process.env.PORT) || await freePort();
  app = 'http://127.0.0.1:' + port + '/my-fitness-tracker/';
  server = await startServer();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
});

after(async () => {
  await browser?.close();
  if (server) {
    server.kill('SIGTERM');
    await new Promise((resolve) => server.once('exit', resolve));
  }
});

async function phonePage() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'docs.google.com' || url.hostname.endsWith('googleusercontent.com')) {
      return route.fulfill({
        contentType: 'text/csv; charset=utf-8',
        body: 'Date,Title,Exercise,Weight,Sets,Reps\n',
      });
    }
    if (url.hostname.endsWith('script.google.com') || url.hostname.endsWith('script.googleusercontent.com')) {
      return route.fulfill({
        contentType: 'application/json',
        body: '{"status":"ok"}',
      });
    }
    return route.continue();
  });
  return { context, page };
}

for (const entry of pages) {
  test('390px ' + entry.name + ' has no page overflow or console errors', async () => {
    const { context, page } = await phonePage();
    const { errors, measure, ignored } = await audit(page, entry);
    await context.close();
    assert.deepEqual(errors, [], entry.name + ' console: ' + errors.join(' | '));
    if (measure.overflow && ignored) return;
    assert.equal(
      measure.overflow,
      false,
      entry.name + ' overflow ' + measure.scrollWidth + 'px at ' + measure.clientWidth + 'px viewport',
    );
  });
}

test('390px Today priority border stays gold when a lift is opened', async () => {
  const { context, page } = await phonePage();
  try {
    await page.clock.setFixedTime(new Date(2026, 11, 7, 12));
    await page.goto(app + '#today');
    const cardFor = (name) => page.locator('.lift-card').filter({
      has: page.getByRole('button', { name }),
    });
    const incline = cardFor(/Barbell incline bench/i);
    const flatBench = cardFor(/Barbell bench press/i);
    const borderColor = (card) => card.evaluate(el => getComputedStyle(el).borderTopColor);
    const gold = 'rgb(231, 191, 113)';

    assert.equal(await borderColor(incline), gold, 'collapsed incline border');
    assert.notEqual(await borderColor(flatBench), gold, 'open flat bench border');
    await incline.locator('.lift-head').click();
    await incline.locator('.lift-head[aria-expanded="true"]').waitFor();
    assert.equal(await borderColor(incline), gold, 'expanded incline border');
    assert.equal(await incline.evaluate(el => getComputedStyle(el).boxShadow), 'none');
  } finally {
    await context.close();
  }
});

test('390px Today outlines individual priority lifts in grouped workouts on another date', async () => {
  const { context, page } = await phonePage();
  try {
    const date = '2026-12-09';
    await page.route('**/data/workouts/' + date + '.json', route => route.fulfill({
      json: {
        schemaVersion: 1,
        date,
        title: 'Grouped workout',
        blocks: [
          { type: 'superset', items: [{ name: 'Back extension' }, { name: 'Lat pulldown' }] },
          { type: 'circuit', items: [{ name: 'Woodchop' }, { name: 'Seated cable row' }] },
        ],
        abs: { items: [{ name: 'Side plank', reps: '30 seconds' }, { name: 'Cable crunch', reps: 12 }] },
      },
    }));
    await page.goto(app + '#today');
    await page.locator('[data-action="dates"]').first().click();
    await page.locator('#pick-date').fill(date);
    const groups = page.locator('.plan > .group');
    await groups.last().getByRole('heading', { name: 'Abs finisher' }).waitFor();
    const borders = await groups.evaluateAll(elements => elements.map(group => [
      getComputedStyle(group).borderTopColor,
      ...Array.from(group.querySelectorAll('.lift-card'), card => getComputedStyle(card).borderTopColor),
    ]));
    const gold = 'rgb(231, 191, 113)';
    assert.deepEqual(borders.map(group => group.map(color => color === gold)), [
      [false, true, false],
      [false, true, false],
      [false, true, false],
    ]);
  } finally {
    await context.close();
  }
});

test('390px weekend run logger saves, edits, persists, awards stars and deletes', async () => {
  const { context, page } = await phonePage();
  try {
    await page.clock.setFixedTime(new Date('2026-12-21T17:00:00Z'));
    await page.goto(app + '#today');
    const logger = page.getByRole('region', { name: 'Weekend run' });
    const chooseDay = async date => {
      await page.getByRole('button', { name: 'Choose workout date' }).click();
      await page.locator('#pick-date').fill(date);
    };
    // The bottom dock hides while scrolling down; navigate by hash like a tab tap after revealing it.
    const go = async hash => {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForTimeout(300);
    };
    await page.getByRole('button', { name: 'Choose workout date' }).waitFor();
    assert.equal(await logger.count(), 0, 'Monday has no weekend logger');
    await chooseDay('2026-12-19');
    await logger.waitFor();
    const distance = logger.getByLabel('Distance (mi)');
    const time = logger.getByLabel('Time (optional, mm:ss)');
    await logger.getByRole('button', { name: 'Log run' }).click();
    assert.match(await logger.getByRole('alert').textContent(), /greater than zero/);
    await distance.fill('0.99');
    await time.fill('1:65');
    await logger.getByRole('button', { name: 'Log run' }).click();
    assert.match(await logger.getByRole('alert').textContent(), /mm:ss/);
    await time.fill('');
    await logger.getByRole('button', { name: 'Log run' }).click();
    await logger.getByText('Saved · 0.99 mi').waitFor();
    await go('#history');
    const saturday = page.locator('time[datetime="2026-12-19"]');
    await saturday.waitFor();
    assert.equal(await saturday.locator('.attendance-star').count(), 0);
    await go('#today');
    await chooseDay('2026-12-19');
    await logger.waitFor();
    assert.equal(await distance.inputValue(), '0.99');
    await distance.fill('1.5');
    await time.fill('14:15');
    await logger.getByLabel('Notes (optional)').fill('Hills');
    await logger.getByText('Pace · 9:30 min/mi').waitFor();
    await logger.getByRole('button', { name: 'Save changes' }).click();
    await logger.getByText('★ Saved · 1.5 mi').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 391), true);
    for (const control of await logger.locator('input, textarea, button').all()) {
      assert.ok((await control.boundingBox()).height >= 44);
    }
    mkdirSync(shots, { recursive: true });
    await logger.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 'weekend-run-saturday.png'), animations: 'disabled' });
    await go('#history');
    await saturday.locator('.attendance-star').waitFor();
    assert.match(await saturday.textContent(), /Weekend run of at least 1 mile/);
    await page.getByRole('region', { name: 'Gym attendance' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 'weekend-run-attendance.png'), animations: 'disabled' });
    await page.reload();
    await saturday.locator('.attendance-star').waitFor();
    await go('#today');
    await chooseDay('2026-12-19');
    await logger.getByRole('button', { name: 'Delete run' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await logger.getByRole('button', { name: 'Log run' }).waitFor();
    assert.equal(await distance.inputValue(), '');
    await chooseDay('2026-12-20');
    await logger.waitFor();
    await distance.fill('1');
    await logger.getByRole('button', { name: 'Log run' }).click();
    await logger.getByText('★ Saved · 1 mi').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 391), true);
    await go('#history');
    await page.locator('time[datetime="2026-12-20"] .attendance-star').waitFor();
    assert.equal(await saturday.locator('.attendance-star').count(), 0);
  } finally {
    await context.close();
  }
});
