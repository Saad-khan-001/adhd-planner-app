'use strict';
/** ADHD Planner API + page tests. Run with: npm test (node --test).
 *  Spins up the real Express app against an in-memory SQLite database. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('../db');
const { createApp } = require('../app');

let server;
let base;

test.before(async () => {
  const db = openDb(':memory:');
  const app = createApp(db);
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(() => new Promise((resolve) => server.close(resolve)));

async function req(p, opts) {
  const res = await fetch(base + p, {
    headers: { 'Content-Type': 'application/json' },
    ...(opts || {}),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

test('health check', async () => {
  const { status, body } = await req('/api/health');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
});

test('tasks: create, list by date, edit, toggle, delete', async () => {
  const created = await req('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ title: 'Read 10 pages', date: today, time: '09:00', priority: 'high', category: 'Study', top3: true }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.title, 'Read 10 pages');
  assert.equal(created.body.top3, true);
  const id = created.body.id;

  const list = await req('/api/tasks?date=' + today);
  assert.equal(list.status, 200);
  assert.ok(list.body.some((t) => t.id === id));

  const edited = await req('/api/tasks/' + id, { method: 'PUT', body: JSON.stringify({ title: 'Read 20 pages' }) });
  assert.equal(edited.body.title, 'Read 20 pages');

  const toggled = await req('/api/tasks/' + id + '/toggle', { method: 'POST' });
  assert.equal(toggled.body.done, true);

  const deleted = await req('/api/tasks/' + id, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  const gone = await req('/api/tasks?date=' + today);
  assert.ok(!gone.body.some((t) => t.id === id));
});

test('tasks: validation rejects bad input', async () => {
  const noTitle = await req('/api/tasks', { method: 'POST', body: JSON.stringify({ date: today }) });
  assert.equal(noTitle.status, 400);
  const badDate = await req('/api/tasks', { method: 'POST', body: JSON.stringify({ title: 'x', date: 'not-a-date' }) });
  assert.equal(badDate.status, 400);
  const badPriority = await req('/api/tasks', { method: 'POST', body: JSON.stringify({ title: 'x', date: today, priority: 'urgent' }) });
  assert.equal(badPriority.status, 400);
  const missing = await req('/api/tasks/999999/toggle', { method: 'POST' });
  assert.equal(missing.status, 404);
});

test('tasks: date range query', async () => {
  await req('/api/tasks', { method: 'POST', body: JSON.stringify({ title: 'Range task', date: tomorrow }) });
  const range = await req('/api/tasks?from=' + today + '&to=' + tomorrow);
  assert.equal(range.status, 200);
  assert.ok(range.body.some((t) => t.title === 'Range task'));
});

test('brain dump: add, toggle, convert to task, delete', async () => {
  const added = await req('/api/brain-dump', { method: 'POST', body: JSON.stringify({ text: 'Call the bank' }) });
  assert.equal(added.status, 201);
  const id = added.body.id;
  const toggled = await req('/api/brain-dump/' + id + '/toggle', { method: 'POST' });
  assert.equal(toggled.body.done, 1);
  const converted = await req('/api/brain-dump/' + id + '/convert', { method: 'POST', body: JSON.stringify({ date: today }) });
  assert.equal(converted.status, 201);
  assert.equal(converted.body.title, 'Call the bank');
  const list = await req('/api/brain-dump');
  assert.ok(!list.body.some((d) => d.id === id));

  const again = await req('/api/brain-dump', { method: 'POST', body: JSON.stringify({ text: 'Delete me' }) });
  const del = await req('/api/brain-dump/' + again.body.id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('dopamine menu: seeded, add and delete', async () => {
  const list = await req('/api/dopamine');
  assert.ok(list.body.length >= 5, 'default rewards are seeded');
  const added = await req('/api/dopamine', { method: 'POST', body: JSON.stringify({ text: 'Eat a piece of chocolate' }) });
  assert.equal(added.status, 201);
  const del = await req('/api/dopamine/' + added.body.id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('habits: create, check days, streak, edit, delete', async () => {
  const created = await req('/api/habits', { method: 'POST', body: JSON.stringify({ name: 'Drink water', color: '#2e9e6b' }) });
  assert.equal(created.status, 201);
  const id = created.body.id;

  const checked = await req('/api/habits/' + id + '/check', { method: 'POST', body: JSON.stringify({ date: today, checked: true }) });
  assert.ok(checked.body.checks.includes(today));
  assert.equal(checked.body.streak, 1);

  await req('/api/habits/' + id + '/check', { method: 'POST', body: JSON.stringify({ date: today, checked: false }) });
  const unchecked = await req('/api/habits/' + id + '/check', { method: 'POST', body: JSON.stringify({ date: today, checked: true }) });
  assert.ok(unchecked.body.checks.includes(today));

  const edited = await req('/api/habits/' + id, { method: 'PUT', body: JSON.stringify({ name: 'Drink 2 litres of water' }) });
  assert.equal(edited.body.name, 'Drink 2 litres of water');

  const del = await req('/api/habits/' + id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('goals: create month + year goals, progress, validation, delete', async () => {
  const ym = today.slice(0, 7);
  const year = today.slice(0, 4);
  const mg = await req('/api/goals', {
    method: 'POST', body: JSON.stringify({ title: 'Read books', period: 'month', period_value: ym, target: 4, unit: 'books' }),
  });
  assert.equal(mg.status, 201);
  const yg = await req('/api/goals', {
    method: 'POST', body: JSON.stringify({ title: 'Finish course', period: 'year', period_value: year, target: 1, unit: 'course' }),
  });
  assert.equal(yg.status, 201);

  const updated = await req('/api/goals/' + mg.body.id, { method: 'PUT', body: JSON.stringify({ current: 2 }) });
  assert.equal(updated.body.current, 2);

  const bad = await req('/api/goals', {
    method: 'POST', body: JSON.stringify({ title: 'Bad', period: 'week', period_value: ym, target: 1 }),
  });
  assert.equal(bad.status, 400);

  const list = await req('/api/goals?period=month&period_value=' + ym);
  assert.ok(list.body.some((g) => g.id === mg.body.id));

  await req('/api/goals/' + mg.body.id, { method: 'DELETE' });
  await req('/api/goals/' + yg.body.id, { method: 'DELETE' });
});

test('weekly reviews: save and read', async () => {
  const monday = '2026-11-30';
  const saved = await req('/api/reviews/' + monday, {
    method: 'PUT', body: JSON.stringify({ went_well: 'Finished Top 3 twice', to_change: 'Start earlier' }),
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.went_well, 'Finished Top 3 twice');
  const read = await req('/api/reviews/' + monday);
  assert.equal(read.body.to_change, 'Start earlier');
  const empty = await req('/api/reviews/2026-12-07');
  assert.equal(empty.body.went_well, '');
});

test('templates: six built-ins exist, apply daily template', async () => {
  const list = await req('/api/templates');
  assert.equal(list.status, 200);
  assert.equal(list.body.filter((t) => t.builtin).length, 6);
  const names = list.body.map((t) => t.name);
  for (const n of ['ADHD Daily Focus', 'Student Day', 'Work Day', 'Parent Day', 'Low-Energy Day', 'Weekly Reset']) {
    assert.ok(names.includes(n), 'missing template: ' + n);
  }

  const focus = list.body.find((t) => t.name === 'ADHD Daily Focus');
  const applied = await req('/api/templates/' + focus.id + '/apply', { method: 'POST', body: JSON.stringify({ date: today }) });
  assert.equal(applied.status, 201);
  assert.equal(applied.body.created, 10);
  const tasks = await req('/api/tasks?date=' + today);
  assert.ok(tasks.body.some((t) => t.title.includes('Top 3')));
});

test('templates: weekly template spreads across the week', async () => {
  const list = await req('/api/templates');
  const reset = list.body.find((t) => t.name === 'Weekly Reset');
  const applied = await req('/api/templates/' + reset.id + '/apply', { method: 'POST', body: JSON.stringify({ date: '2026-11-30' }) });
  assert.equal(applied.status, 201);
  assert.ok(applied.body.created >= 8);
  const dates = new Set(applied.body.tasks.map((t) => t.date));
  assert.ok(dates.size > 1, 'weekly template must land on more than one day');
});

test('templates: built-in cannot be edited or deleted; custom can', async () => {
  const list = await req('/api/templates');
  const builtin = list.body.find((t) => t.builtin);
  const noEdit = await req('/api/templates/' + builtin.id, { method: 'PUT', body: JSON.stringify({ name: 'Changed' }) });
  assert.equal(noEdit.status, 403);
  const noDel = await req('/api/templates/' + builtin.id, { method: 'DELETE' });
  assert.equal(noDel.status, 403);

  const custom = await req('/api/templates', {
    method: 'POST',
    body: JSON.stringify({ name: 'My Test Template', kind: 'daily', description: 'test', items: [{ title: 'Do one thing', time: '10:00', priority: 'high', category: 'General', top3: 1 }] }),
  });
  assert.equal(custom.status, 201);
  const applied = await req('/api/templates/' + custom.body.id + '/apply', { method: 'POST', body: JSON.stringify({ date: today }) });
  assert.equal(applied.body.created, 1);
  const del = await req('/api/templates/' + custom.body.id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('categories: seeded, add, duplicate rejected, delete', async () => {
  const list = await req('/api/categories');
  assert.ok(list.body.length >= 6);
  const added = await req('/api/categories', { method: 'POST', body: JSON.stringify({ name: 'Exercise', color: '#2e9e6b' }) });
  assert.equal(added.status, 201);
  const dup = await req('/api/categories', { method: 'POST', body: JSON.stringify({ name: 'Exercise' }) });
  assert.equal(dup.status, 400);
  const del = await req('/api/categories/' + added.body.id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('routines: create, apply to a day, edit, delete', async () => {
  const created = await req('/api/routines', {
    method: 'POST',
    body: JSON.stringify({ name: 'Morning routine', items: [{ title: 'Wake up', time: '07:00' }, { title: 'Drink water', time: '07:05' }] }),
  });
  assert.equal(created.status, 201);
  const applied = await req('/api/routines/' + created.body.id + '/apply', { method: 'POST', body: JSON.stringify({ date: today }) });
  assert.equal(applied.body.created, 2);
  const edited = await req('/api/routines/' + created.body.id, {
    method: 'PUT', body: JSON.stringify({ items: [{ title: 'Wake up', time: '07:00' }] }),
  });
  assert.equal(edited.body.items.length, 1);
  const del = await req('/api/routines/' + created.body.id, { method: 'DELETE' });
  assert.equal(del.status, 200);
});

test('settings: defaults, update theme/accent/font, invalid rejected', async () => {
  const s = await req('/api/settings');
  assert.equal(s.body.theme, 'calm');
  assert.equal(s.body.startOfWeek, 'mon');
  const updated = await req('/api/settings', {
    method: 'PUT', body: JSON.stringify({ theme: 'dark', accent: '#ff8800', fontSize: 'large', lowEnergy: '1' }),
  });
  assert.equal(updated.body.theme, 'dark');
  assert.equal(updated.body.accent, '#ff8800');
  const bad = await req('/api/settings', { method: 'PUT', body: JSON.stringify({ theme: 'neon' }) });
  assert.equal(bad.status, 400);
  // restore defaults for other tests
  await req('/api/settings', { method: 'PUT', body: JSON.stringify({ theme: 'calm', accent: '#2e7d6b', fontSize: 'normal', lowEnergy: '0' }) });
});

test('stats: per-month totals for the year view', async () => {
  const year = today.slice(0, 4);
  const stats = await req('/api/stats?year=' + year);
  assert.equal(stats.status, 200);
  assert.equal(stats.body.months.length, 12);
  assert.ok(Array.isArray(stats.body.habits));
  const bad = await req('/api/stats?year=99');
  assert.equal(bad.status, 400);
});

test('export/import: round trip keeps data', async () => {
  await req('/api/tasks', { method: 'POST', body: JSON.stringify({ title: 'Export me', date: today }) });
  const exp = await req('/api/export');
  assert.equal(exp.status, 200);
  assert.equal(exp.body.app, 'adhd-planner-app');
  assert.ok(Array.isArray(exp.body.tasks));
  assert.ok(exp.body.tasks.some((t) => t.title === 'Export me'));

  const imp = await req('/api/import', { method: 'POST', body: JSON.stringify(exp.body) });
  assert.equal(imp.status, 200);
  assert.ok(imp.body.imported.tasks >= 1);

  const bad = await req('/api/import', { method: 'POST', body: JSON.stringify({ app: 'other', tasks: [] }) });
  assert.equal(bad.status, 400);
});

test('frontend: home page loads with all views and print buttons', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('ADHD Planner'));
  for (const v of ['view-daily', 'view-weekly', 'view-monthly', 'view-yearly', 'view-habits', 'view-templates', 'view-settings']) {
    assert.ok(html.includes('id="' + v + '"'), 'missing view: ' + v);
  }
  const printButtons = (html.match(/data-print="(daily|weekly|monthly|yearly)"/g) || []).length;
  assert.equal(printButtons, 4, 'one Print button per planner view');
  assert.ok(html.includes('id="print-title"'), 'print title element must exist');
});

test('print stylesheet: @media print rules exist in styles.css', async () => {
  const res = await fetch(base + '/styles.css');
  assert.equal(res.status, 200);
  const css = await res.text();
  assert.ok(css.includes('@media print'), 'missing @media print');
  assert.ok(css.includes('@page'), 'missing @page rule');
  assert.ok(css.includes('size: A4'), 'print page must be A4');
  assert.ok(css.includes('break-inside: avoid') || css.includes('page-break-inside: avoid'), 'days must not split across pages');
  assert.ok(css.includes('.print-only'), 'print-only title block must exist');
  assert.ok(css.includes('.write-lines'), 'blank writing lines must exist for paper notes');
  assert.ok(css.includes('.no-print'), 'screen-only controls must be hidden in print');
  assert.ok(css.includes('textarea'), 'form fields must print as white writing boxes');
});

function localDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

test('categories: seven seeded including Weekly Reset', async () => {
  const list = await req('/api/categories');
  assert.ok(list.body.length >= 7);
  assert.ok(list.body.some((c) => c.name === 'Weekly Reset'));
});

test('tasks: notes can be added and edited', async () => {
  const created = await req('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Notes task', date: today, notes: 'Call before noon' }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.notes, 'Call before noon');
  const edited = await req('/api/tasks/' + created.body.id, { method: 'PUT', body: JSON.stringify({ notes: 'Call after lunch' }) });
  assert.equal(edited.body.notes, 'Call after lunch');
  await req('/api/tasks/' + created.body.id, { method: 'DELETE' });
});

test('templates: applying twice does not double tasks, and Top 3 is capped at 3', async () => {
  const list = await req('/api/templates');
  const focus = list.body.find((t) => t.name === 'ADHD Daily Focus');
  const day = '2026-12-15';
  const first = await req('/api/templates/' + focus.id + '/apply', { method: 'POST', body: JSON.stringify({ date: day }) });
  assert.equal(first.body.created, 10);
  const second = await req('/api/templates/' + focus.id + '/apply', { method: 'POST', body: JSON.stringify({ date: day }) });
  assert.equal(second.body.created, 0, 'second apply must skip tasks that already exist');
  assert.equal(second.body.skipped, 10);
  const tasks = await req('/api/tasks?date=' + day);
  const top3 = tasks.body.filter((t) => t.top3);
  assert.equal(top3.length, 3, 'ADHD Daily Focus must star exactly 3 tasks, not 4');
});

test('templates: Weekly Reset fills the reset checklist', async () => {
  const list = await req('/api/templates');
  const reset = list.body.find((t) => t.name === 'Weekly Reset');
  const applied = await req('/api/templates/' + reset.id + '/apply', { method: 'POST', body: JSON.stringify({ date: '2026-12-07' }) });
  assert.ok(applied.body.created >= 8);
  const week = await req('/api/tasks?from=2026-12-07&to=2026-12-13');
  const resetTasks = week.body.filter((t) => t.category === 'Weekly Reset');
  assert.ok(resetTasks.length >= 8, 'reset tasks must carry the Weekly Reset category so the checklist fills');
});

test('templates: Weekly Reset applied mid-week still lands inside that week', async () => {
  const list = await req('/api/templates');
  const reset = list.body.find((t) => t.name === 'Weekly Reset');
  // Wednesday 2026-12-16 is mid-week; offsets must anchor to Monday 2026-12-14.
  const applied = await req('/api/templates/' + reset.id + '/apply', { method: 'POST', body: JSON.stringify({ date: '2026-12-16' }) });
  assert.ok(applied.body.created >= 8);
  const week = await req('/api/tasks?from=2026-12-14&to=2026-12-20');
  const resetTasks = week.body.filter((t) => t.category === 'Weekly Reset');
  assert.ok(resetTasks.length >= 8, 'all 8 reset tasks must land inside the week, none next week');
  assert.ok(resetTasks.some((t) => t.date === '2026-12-20'), 'the Sunday item must land on Sunday of the same week');
});

test('tasks: repeating tasks create the next occurrence', async () => {
  const day = '2026-12-15';
  const daily = await req('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Daily repeat task', date: day, repeat: 'daily' }),
  });
  assert.equal(daily.body.repeat, 'daily');
  const badRepeat = await req('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Bad repeat', date: day, repeat: 'monthly' }),
  });
  assert.equal(badRepeat.status, 400);

  const toggled = await req('/api/tasks/' + daily.body.id + '/toggle', { method: 'POST' });
  assert.equal(toggled.body.done, true);
  assert.ok(toggled.body.nextTask, 'finishing a daily task must create the next one');
  assert.equal(toggled.body.nextTask.date, addDays(day, 1));
  assert.equal(toggled.body.nextTask.repeat, 'daily');

  // Toggling the new one creates the day after, not a duplicate of tomorrow.
  const toggled2 = await req('/api/tasks/' + toggled.body.nextTask.id + '/toggle', { method: 'POST' });
  assert.equal(toggled2.body.nextTask.date, addDays(day, 2));
  const tomorrowTasks = await req('/api/tasks?date=' + addDays(day, 1));
  assert.equal(tomorrowTasks.body.filter((t) => t.title === 'Daily repeat task').length, 1);

  // Weekly: next occurrence is 7 days later.
  const weekly = await req('/api/tasks', {
    method: 'POST', body: JSON.stringify({ title: 'Weekly repeat task', date: day, repeat: 'weekly' }),
  });
  const wt = await req('/api/tasks/' + weekly.body.id + '/toggle', { method: 'POST' });
  assert.equal(wt.body.nextTask.date, addDays(day, 7));

  // Unticking does not create another occurrence.
  const unticked = await req('/api/tasks/' + weekly.body.id + '/toggle', { method: 'POST' });
  assert.equal(unticked.body.done, false);
  assert.equal(unticked.body.nextTask, null);
});

test('habits: streak uses local dates (yesterday + today = 2)', async () => {
  const created = await req('/api/habits', { method: 'POST', body: JSON.stringify({ name: 'Local streak habit', color: '#2e9e6b' }) });
  const id = created.body.id;
  const localToday = localDate(new Date());
  const localYesterday = addDays(localToday, -1);
  await req('/api/habits/' + id + '/check', { method: 'POST', body: JSON.stringify({ date: localYesterday, checked: true }) });
  const checked = await req('/api/habits/' + id + '/check', { method: 'POST', body: JSON.stringify({ date: localToday, checked: true }) });
  assert.equal(checked.body.streak, 2);
  await req('/api/habits/' + id, { method: 'DELETE' });
});

test('settings: reminder and celebration defaults and validation', async () => {
  const s = await req('/api/settings');
  assert.equal(s.body.reminderOn, '0');
  assert.equal(s.body.reminderTime, '09:00');
  assert.equal(s.body.celebrations, '1');
  const updated = await req('/api/settings', { method: 'PUT', body: JSON.stringify({ reminderOn: '1', reminderTime: '07:30', celebrations: '0' }) });
  assert.equal(updated.body.reminderOn, '1');
  assert.equal(updated.body.reminderTime, '07:30');
  assert.equal(updated.body.celebrations, '0');
  const badTime = await req('/api/settings', { method: 'PUT', body: JSON.stringify({ reminderTime: '9am' }) });
  assert.equal(badTime.status, 400);
  const badOn = await req('/api/settings', { method: 'PUT', body: JSON.stringify({ reminderOn: 'yes' }) });
  assert.equal(badOn.status, 400);
  await req('/api/settings', { method: 'PUT', body: JSON.stringify({ reminderOn: '0', reminderTime: '09:00', celebrations: '1' }) });
});

test('frontend: focus view, reminder UI, repeat field, undo/celebration wiring and PWA files', async () => {
  const res = await fetch(base + '/');
  const html = await res.text();
  assert.ok(html.includes('id="view-focus"'), 'missing Focus view');
  assert.ok(html.includes('id="focus-timer"'), 'missing focus timer');
  assert.ok(html.includes('id="reminder-banner"'), 'missing reminder banner');
  assert.ok(html.includes('id="task-repeat"'), 'missing repeat select on the task form');
  assert.ok(html.includes('id="set-reminder"'), 'missing reminder setting');
  assert.ok(html.includes('id="set-celebrate"'), 'missing celebrations setting');
  assert.ok(html.includes('id="repeat-list"'), 'missing repeating-tasks list');
  assert.ok(html.includes('id="toast-wrap"'), 'missing toast container for undo/errors');
  assert.ok(html.includes('rel="manifest"'), 'missing PWA manifest link');
  assert.ok(html.includes('rel="apple-touch-icon"'), 'missing apple touch icon');

  const manifest = await fetch(base + '/manifest.json');
  assert.equal(manifest.status, 200);
  const manifestJson = await manifest.json();
  assert.equal(manifestJson.name, 'ADHD Planner');
  assert.equal(manifestJson.display, 'standalone');

  const sw = await fetch(base + '/sw.js');
  assert.equal(sw.status, 200);
  assert.ok((await sw.text()).includes('adhd-planner-v1'), 'service worker must define its cache');

  const favicon = await fetch(base + '/favicon.svg');
  assert.equal(favicon.status, 200);
  const sitemap = await fetch(base + '/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.ok((await sitemap.text()).includes('https://saad-khan-001.github.io/adhd-planner-app/'));
  const icon = await fetch(base + '/icons/icon.svg');
  assert.equal(icon.status, 200);

  const appJs = await fetch(base + '/app.js');
  const js = await appJs.text();
  assert.ok(js.includes('showErrorToast'), 'api failures must show an error toast');
  assert.ok(js.includes('celebrate('), 'celebration helper must exist');
  assert.ok(js.includes('maybeShowReminder'), 'reminder checker must exist');
  assert.ok(js.includes('focusTick'), 'pomodoro timer must exist');
  assert.ok(js.includes('Undo'), 'delete handlers must offer Undo');
});

test('frontend: monthly dots, 44px touch targets, confetti and toast styles', async () => {
  const res = await fetch(base + '/styles.css');
  const css = await res.text();
  assert.ok(css.includes('.m-dots'), 'monthly dots must exist for small screens');
  assert.ok(css.includes('max-width: 759px'), 'mobile month cells must switch to dots');
  assert.ok(css.includes('min-height: 44px'), 'touch targets must be at least 44px');
  assert.ok(css.includes('.confetti'), 'confetti styles must exist');
  assert.ok(css.includes('.toast'), 'toast styles must exist');
  assert.ok(css.includes('.focus-timer'), 'focus timer styles must exist');
});
