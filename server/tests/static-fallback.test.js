'use strict';
/** Static (no-server) fallback tests. Run with: npm test (node --test).
 *  Loads public/seed-data.js + public/local-store.js in a vm with a stub
 *  localStorage, then exercises the same API the frontend uses — with no
 *  server running. Also checks the public/ folder is self-contained over a
 *  plain static HTTP server (like GitHub Pages). */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');

const appDir = path.join(__dirname, '..', '..');
const publicDir = path.join(appDir, 'public');

function makeStore() {
  const store = new Map();
  const sandbox = {
    URL,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    console,
  };
  vm.createContext(sandbox);
  for (const file of ['seed-data.js', 'local-store.js']) {
    vm.runInContext(fs.readFileSync(path.join(publicDir, file), 'utf8'), sandbox, { filename: file });
  }
  return {
    seed: vm.runInContext('ADHD_SEED', sandbox),
    LocalStore: vm.runInContext('LocalStore', sandbox),
  };
}

const today = new Date().toISOString().slice(0, 10);

test('seed data matches server/db.js', async () => {
  const { seed } = makeStore();
  const db = require('../db');
  // Compare through JSON: the seed lives in a vm realm, so its objects have
  // a different prototype and strict deepEqual would fail on that alone.
  assert.equal(JSON.stringify(seed.settings), JSON.stringify(db.DEFAULT_SETTINGS));
  assert.equal(JSON.stringify(seed.templates), JSON.stringify(db.BUILTIN_TEMPLATES));
  assert.equal(seed.templates.length, 6);
  assert.equal(seed.categories.length, 7);
  assert.ok(seed.categories.some((c) => c.name === 'Weekly Reset'), 'Weekly Reset category must exist so the reset checklist can fill');
  assert.equal(seed.dopamine.length, 5);
  assert.equal(seed.templates[0].name, 'ADHD Daily Focus');
  assert.equal(seed.templates[0].items.length, 10);
});

test('static store: tasks create, list, toggle, delete', async () => {
  const { LocalStore } = makeStore();
  const created = await LocalStore.request('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ title: 'Read 10 pages', date: today, time: '09:00', priority: 'high', category: 'Study', top3: true }),
  });
  assert.equal(created.title, 'Read 10 pages');
  assert.equal(created.top3, true);
  assert.equal(created.done, false);

  const list = await LocalStore.request('/api/tasks?date=' + today);
  assert.ok(list.some((t) => t.id === created.id));

  const toggled = await LocalStore.request('/api/tasks/' + created.id + '/toggle', { method: 'POST' });
  assert.equal(toggled.done, true);

  const range = await LocalStore.request('/api/tasks?from=0000-01-01&to=9999-12-31');
  assert.ok(range.some((t) => t.id === created.id), 'range query must find the task');

  const del = await LocalStore.request('/api/tasks/' + created.id, { method: 'DELETE' });
  assert.equal(del.ok, true);
  const gone = await LocalStore.request('/api/tasks?date=' + today);
  assert.ok(!gone.some((t) => t.id === created.id));

  await assert.rejects(
    LocalStore.request('/api/tasks', { method: 'POST', body: JSON.stringify({ date: today }) }),
    /title is required/
  );
  await assert.rejects(
    LocalStore.request('/api/tasks/999999/toggle', { method: 'POST' }),
    /task not found/
  );
});

test('static store: ADHD Daily Focus template applies 10 tasks', async () => {
  const { LocalStore } = makeStore();
  const templates = await LocalStore.request('/api/templates');
  assert.equal(templates.filter((t) => t.builtin).length, 6);
  const focus = templates.find((t) => t.name === 'ADHD Daily Focus');
  const applied = await LocalStore.request('/api/templates/' + focus.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: today }),
  });
  assert.equal(applied.created, 10);
  const tasks = await LocalStore.request('/api/tasks?date=' + today);
  assert.ok(tasks.some((t) => t.title.includes('Top 3')));
});

test('static store: Weekly Reset template spreads across the week', async () => {
  const { LocalStore } = makeStore();
  const templates = await LocalStore.request('/api/templates');
  const reset = templates.find((t) => t.name === 'Weekly Reset');
  const applied = await LocalStore.request('/api/templates/' + reset.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: '2026-11-30' }),
  });
  assert.ok(applied.created >= 8);
  const dates = new Set(applied.tasks.map((t) => t.date));
  assert.ok(dates.size > 1, 'weekly template must land on more than one day');
});

test('static store: built-in templates cannot be edited or deleted; custom can', async () => {
  const { LocalStore } = makeStore();
  const templates = await LocalStore.request('/api/templates');
  const builtin = templates.find((t) => t.builtin);
  await assert.rejects(
    LocalStore.request('/api/templates/' + builtin.id, { method: 'PUT', body: JSON.stringify({ name: 'Changed' }) }),
    /cannot be changed/
  );
  await assert.rejects(
    LocalStore.request('/api/templates/' + builtin.id, { method: 'DELETE' }),
    /cannot be deleted/
  );
  const custom = await LocalStore.request('/api/templates', {
    method: 'POST',
    body: JSON.stringify({ name: 'My Test Template', kind: 'daily', description: 'test', items: [{ title: 'Do one thing', time: '10:00', priority: 'high', category: 'General', top3: 1 }] }),
  });
  assert.ok(custom.id > 6, 'custom template id must come after the 6 built-ins');
  const del = await LocalStore.request('/api/templates/' + custom.id, { method: 'DELETE' });
  assert.equal(del.ok, true);
});

test('static store: habits check, streak, and goals', async () => {
  const { LocalStore } = makeStore();
  const created = await LocalStore.request('/api/habits', {
    method: 'POST', body: JSON.stringify({ name: 'Drink water', color: '#2e9e6b' }),
  });
  const checked = await LocalStore.request('/api/habits/' + created.id + '/check', {
    method: 'POST', body: JSON.stringify({ date: today, checked: true }),
  });
  assert.ok(checked.checks.includes(today));
  assert.equal(checked.streak, 1);

  const ym = today.slice(0, 7);
  const goal = await LocalStore.request('/api/goals', {
    method: 'POST',
    body: JSON.stringify({ title: 'Read books', period: 'month', period_value: ym, target: 4, unit: 'books' }),
  });
  assert.equal(goal.current, 0);
  const updated = await LocalStore.request('/api/goals/' + goal.id, {
    method: 'PUT', body: JSON.stringify({ current: 2 }),
  });
  assert.equal(updated.current, 2);

  const stats = await LocalStore.request('/api/stats?year=' + today.slice(0, 4));
  assert.equal(stats.months.length, 12);
});

test('static store: settings defaults, update, invalid rejected', async () => {
  const { LocalStore } = makeStore();
  const s = await LocalStore.request('/api/settings');
  assert.equal(s.theme, 'calm');
  assert.equal(s.startOfWeek, 'mon');
  const updated = await LocalStore.request('/api/settings', {
    method: 'PUT', body: JSON.stringify({ theme: 'dark', accent: '#ff8800', fontSize: 'large', lowEnergy: '1' }),
  });
  assert.equal(updated.theme, 'dark');
  assert.equal(updated.accent, '#ff8800');
  await assert.rejects(
    LocalStore.request('/api/settings', { method: 'PUT', body: JSON.stringify({ theme: 'neon' }) }),
    /invalid setting/
  );
});

test('static store: categories seeded, duplicate rejected', async () => {
  const { LocalStore } = makeStore();
  const list = await LocalStore.request('/api/categories');
  assert.ok(list.length >= 6);
  await assert.rejects(
    LocalStore.request('/api/categories', { method: 'POST', body: JSON.stringify({ name: 'Health' }) }),
    /already exists/
  );
});

test('static store: export/import round trip keeps data', async () => {
  const first = makeStore();
  await first.LocalStore.request('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Export me', date: today }),
  });
  const exp = await first.LocalStore.request('/api/export');
  assert.equal(exp.app, 'adhd-planner-app');
  assert.equal(exp.version, 1);
  assert.ok(exp.tasks.some((t) => t.title === 'Export me'));
  assert.ok(Array.isArray(exp.settings), 'settings export as {key, value} rows like the server');

  // Import into a fresh, empty store.
  const second = makeStore();
  const imp = await second.LocalStore.request('/api/import', { method: 'POST', body: JSON.stringify(exp) });
  assert.equal(imp.ok, true);
  assert.ok(imp.imported.tasks >= 1);
  const tasks = await second.LocalStore.request('/api/tasks?date=' + today);
  assert.ok(tasks.some((t) => t.title === 'Export me'));

  await assert.rejects(
    second.LocalStore.request('/api/import', { method: 'POST', body: JSON.stringify({ app: 'other', tasks: [] }) }),
    /not a valid ADHD Planner export/
  );
});

test('static store: brain dump, dopamine, reviews, routines', async () => {
  const { LocalStore } = makeStore();
  const dump = await LocalStore.request('/api/brain-dump', {
    method: 'POST', body: JSON.stringify({ text: 'Call the bank' }),
  });
  const converted = await LocalStore.request('/api/brain-dump/' + dump.id + '/convert', {
    method: 'POST', body: JSON.stringify({ date: today }),
  });
  assert.equal(converted.title, 'Call the bank');

  const rewards = await LocalStore.request('/api/dopamine');
  assert.ok(rewards.length >= 5, 'default rewards are seeded');

  const review = await LocalStore.request('/api/reviews/2026-11-30', {
    method: 'PUT', body: JSON.stringify({ went_well: 'Finished Top 3 twice', to_change: 'Start earlier' }),
  });
  assert.equal(review.went_well, 'Finished Top 3 twice');

  const routine = await LocalStore.request('/api/routines', {
    method: 'POST',
    body: JSON.stringify({ name: 'Morning routine', items: [{ title: 'Wake up', time: '07:00' }, { title: 'Drink water', time: '07:05' }] }),
  });
  const applied = await LocalStore.request('/api/routines/' + routine.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: today }),
  });
  assert.equal(applied.created, 2);
});

/* ---------- plain static HTTP (like GitHub Pages) ---------- */
function serveStatic(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(dir, urlPath === '/' ? 'index.html' : urlPath);
      if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('public folder serves over plain static HTTP', async (t) => {
  const server = await serveStatic(publicDir);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.ok(html.includes('ADHD Planner'));
  assert.ok(html.includes('src="seed-data.js"'), 'seed-data.js must load before the app');
  assert.ok(html.includes('src="local-store.js"'), 'local-store.js must load before the app');
  assert.ok(html.indexOf('seed-data.js') < html.indexOf('app.js'), 'seed data must load before app.js');
  assert.ok(html.indexOf('local-store.js') < html.indexOf('app.js'), 'local store must load before app.js');
  for (const v of ['view-daily', 'view-weekly', 'view-monthly', 'view-yearly', 'view-habits', 'view-templates', 'view-settings']) {
    assert.ok(html.includes('id="' + v + '"'), 'missing view: ' + v);
  }

  for (const file of ['/app.js', '/seed-data.js', '/local-store.js', '/styles.css']) {
    const res = await fetch(base + file);
    assert.equal(res.status, 200, file + ' must load over static HTTP');
  }
  const api404 = await fetch(base + '/api/health');
  assert.equal(api404.status, 404, 'no API on static hosting — the app must fall back to local storage');

  const css = await (await fetch(base + '/styles.css')).text();
  assert.ok(css.includes('@media print'), 'print stylesheet must be present in static mode');
});

function localDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

test('static store: applying a template twice does not double tasks, Top 3 capped at 3', async () => {
  const { LocalStore } = makeStore();
  const templates = await LocalStore.request('/api/templates');
  const focus = templates.find((t) => t.name === 'ADHD Daily Focus');
  const day = '2026-12-15';
  const first = await LocalStore.request('/api/templates/' + focus.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: day }),
  });
  assert.equal(first.created, 10);
  const second = await LocalStore.request('/api/templates/' + focus.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: day }),
  });
  assert.equal(second.created, 0);
  assert.equal(second.skipped, 10);
  const tasks = await LocalStore.request('/api/tasks?date=' + day);
  assert.equal(tasks.filter((t) => t.top3).length, 3);
});

test('static store: Weekly Reset fills the checklist; notes and repeating tasks work', async () => {
  const { LocalStore } = makeStore();
  const templates = await LocalStore.request('/api/templates');
  const reset = templates.find((t) => t.name === 'Weekly Reset');
  const applied = await LocalStore.request('/api/templates/' + reset.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: '2026-12-07' }),
  });
  assert.ok(applied.created >= 8);
  const week = await LocalStore.request('/api/tasks?from=2026-12-07&to=2026-12-13');
  assert.ok(week.filter((t) => t.category === 'Weekly Reset').length >= 8);

  // Applied mid-week (Wednesday), every task must still land inside that week.
  const midweek = await LocalStore.request('/api/templates/' + reset.id + '/apply', {
    method: 'POST', body: JSON.stringify({ date: '2026-12-16' }),
  });
  assert.ok(midweek.created >= 8);
  const week2 = await LocalStore.request('/api/tasks?from=2026-12-14&to=2026-12-20');
  const reset2 = week2.filter((t) => t.category === 'Weekly Reset');
  assert.ok(reset2.length >= 8, 'all 8 reset tasks must land inside the week');
  assert.ok(reset2.some((t) => t.date === '2026-12-20'), 'the Sunday item must land on Sunday of the same week');

  const noted = await LocalStore.request('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Notes task', date: today, notes: 'Call before noon' }),
  });
  assert.equal(noted.notes, 'Call before noon');

  const day = '2026-12-15';
  const daily = await LocalStore.request('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Daily repeat task', date: day, repeat: 'daily' }),
  });
  const toggled = await LocalStore.request('/api/tasks/' + daily.id + '/toggle', { method: 'POST' });
  assert.equal(toggled.done, true);
  assert.ok(toggled.nextTask);
  assert.equal(toggled.nextTask.date, addDays(day, 1));
  const weekly = await LocalStore.request('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Weekly repeat task', date: day, repeat: 'weekly' }),
  });
  const wt = await LocalStore.request('/api/tasks/' + weekly.id + '/toggle', { method: 'POST' });
  assert.equal(wt.nextTask.date, addDays(day, 7));
});

test('static store: streak uses local dates; reminder and celebration settings', async () => {
  const { LocalStore } = makeStore();
  const created = await LocalStore.request('/api/habits', {
    method: 'POST', body: JSON.stringify({ name: 'Local streak habit', color: '#2e9e6b' }),
  });
  const localToday = localDate(new Date());
  const localYesterday = addDays(localToday, -1);
  await LocalStore.request('/api/habits/' + created.id + '/check', {
    method: 'POST', body: JSON.stringify({ date: localYesterday, checked: true }),
  });
  const checked = await LocalStore.request('/api/habits/' + created.id + '/check', {
    method: 'POST', body: JSON.stringify({ date: localToday, checked: true }),
  });
  assert.equal(checked.streak, 2);

  const s = await LocalStore.request('/api/settings');
  assert.equal(s.reminderOn, '0');
  assert.equal(s.reminderTime, '09:00');
  assert.equal(s.celebrations, '1');
  const updated = await LocalStore.request('/api/settings', {
    method: 'PUT', body: JSON.stringify({ reminderOn: '1', reminderTime: '07:30' }),
  });
  assert.equal(updated.reminderTime, '07:30');
  await assert.rejects(
    LocalStore.request('/api/settings', { method: 'PUT', body: JSON.stringify({ reminderTime: '9am' }) }),
    /invalid setting/
  );
});

test('public folder serves PWA files over plain static HTTP', async (t) => {
  const server = await serveStatic(publicDir);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const file of ['/manifest.json', '/sw.js', '/favicon.svg', '/sitemap.xml', '/icons/icon.svg']) {
    const res = await fetch(base + file);
    assert.equal(res.status, 200, file + ' must load over static HTTP');
  }
  const manifest = await (await fetch(base + '/manifest.json')).json();
  assert.equal(manifest.name, 'ADHD Planner');
  const html = await (await fetch(base + '/')).text();
  assert.ok(html.includes('id="view-focus"'), 'Focus view must exist in static mode');
  assert.ok(html.includes('id="task-repeat"'), 'repeat select must exist in static mode');
  assert.ok(html.includes('id="reminder-banner"'), 'reminder banner must exist in static mode');
  assert.ok(html.includes('rel="manifest"'), 'manifest link must exist in static mode');
});
