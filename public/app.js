'use strict';
/* ADHD Planner frontend — plain JavaScript, no framework.
   Talks to the REST API in server/app.js. */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/* ---------- server or on-device storage ----------
   Try the Express API first (normal computer use, unchanged).
   When it is not reachable — e.g. the free public link on GitHub Pages —
   use LocalStore (public/local-store.js), which saves each person's plans
   on their own phone in localStorage, with the same data shape. */
const modePromise = (async () => {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const res = await fetch('/api/health', { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) return 'server';
  } catch (e) { /* no server — fall back to on-device storage */ }
  return 'local';
})();

async function api(path, opts) {
  const mode = await modePromise;
  if (mode === 'server') {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...(opts || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('Request failed: ' + res.status));
    return data;
  }
  return LocalStore.request(path, opts);
}

async function storageNote() {
  const mode = await modePromise;
  const el = document.querySelector('#storage-note');
  if (!el) return;
  el.textContent = mode === 'server'
    ? '💾 Saved on your server.'
    : '📱 Saved on this device — your plans stay on your phone.';
}

/* ---------- dates ---------- */
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function fmtDate(s) { return parseDate(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
function fmtShort(s) { return parseDate(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
function addDaysStr(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function monthName(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
function weekStartOf(dateStr, startOfWeek) {
  const d = parseDate(dateStr);
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const offset = startOfWeek === 'sun' ? day : (day + 6) % 7;
  return addDaysStr(dateStr, -offset);
}

/* ---------- state ---------- */
const state = {
  view: 'daily',
  date: todayStr(),
  weekStart: '',
  month: todayStr().slice(0, 7),
  year: String(new Date().getFullYear()),
  habitWeekStart: '',
  settings: {},
  categories: [],
};

/* ---------- settings / theme ---------- */
function applySettings(s) {
  state.settings = s;
  document.documentElement.setAttribute('data-theme', s.theme || 'calm');
  document.documentElement.setAttribute('data-font', s.fontSize || 'normal');
  document.documentElement.style.setProperty('--accent', s.accent || '#2e7d6b');
  $('#brain-dump-card').classList.toggle('hidden', s.showBrainDump !== '1');
  $('#dopamine-card').classList.toggle('hidden', s.showDopamine !== '1');
  $('#habits-daily-card').classList.toggle('hidden', s.showHabits !== '1');
  $('#low-energy-banner').classList.toggle('hidden', s.lowEnergy !== '1');
  $('#set-theme').value = s.theme || 'calm';
  $('#set-accent').value = s.accent || '#2e7d6b';
  $('#set-font').value = s.fontSize || 'normal';
  $('#set-week').value = s.startOfWeek || 'mon';
  $('#set-brain').checked = s.showBrainDump === '1';
  $('#set-dopamine').checked = s.showDopamine === '1';
  $('#set-habits').checked = s.showHabits === '1';
  $('#set-low').checked = s.lowEnergy === '1';
  state.weekStart = weekStartOf(state.date, s.startOfWeek || 'mon');
  state.habitWeekStart = state.weekStart;
}

async function saveSettings(patch) {
  const s = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  applySettings(s);
}

/* ---------- tabs ---------- */
function showView(name) {
  state.view = name;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  renderView(name);
}
$$('.tab').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

/* ---------- print ---------- */
function printTitles() {
  if (state.view === 'daily') return ['Daily Plan — ' + fmtDate(state.date), 'One small step at a time.'];
  if (state.view === 'weekly') {
    const end = addDaysStr(state.weekStart, 6);
    return ['Weekly Plan — ' + fmtShort(state.weekStart) + ' to ' + fmtDate(end), 'Review on Sunday: what went well, what to change.'];
  }
  if (state.view === 'monthly') return ['Monthly Plan — ' + monthName(state.month), 'Goals and habits for the whole month.'];
  if (state.view === 'yearly') return ['Yearly Plan — ' + state.year, 'Twelve months, one step at a time.'];
  return ['ADHD Planner', ''];
}
$$('.print-btn').forEach((b) => b.addEventListener('click', () => {
  showView(b.dataset.print);
  const [title, sub] = printTitles();
  $('#print-title').textContent = title;
  $('#print-subtitle').textContent = sub;
  setTimeout(() => window.print(), 50);
}));

/* ---------- shared task row ---------- */
function taskRowHtml(t, showDate) {
  const cat = state.categories.find((c) => c.name === t.category);
  const color = cat ? cat.color : '#6b7c93';
  return `<li>
    <input type="checkbox" data-task-toggle="${t.id}" ${t.done ? 'checked' : ''} aria-label="Done">
    <div class="task-main">
      <span class="task-title ${t.done ? 'done' : ''}">${esc(t.title)}</span>
      <span class="pill" style="background:${esc(color)}">${esc(t.category)}</span>
      <span class="pill ${t.priority}">${t.priority}</span>
      <div class="task-meta">${t.time ? '🕐 ' + esc(t.time) : ''}${showDate ? ' · ' + fmtShort(t.date) : ''}</div>
      ${t.notes ? `<div class="task-notes">${esc(t.notes)}</div>` : ''}
    </div>
    <button class="star-btn ${t.top3 ? 'on' : ''}" data-task-star="${t.id}" title="Top 3" aria-label="Mark as Top 3">★</button>
    <button class="icon-btn no-print" data-task-edit="${t.id}" title="Edit" aria-label="Edit task">✏️</button>
    <button class="icon-btn no-print" data-task-del="${t.id}" title="Delete" aria-label="Delete task">🗑</button>
  </li>`;
}

document.addEventListener('click', async (e) => {
  const toggle = e.target.closest('[data-task-toggle]');
  if (toggle) {
    await api('/api/tasks/' + toggle.dataset.taskToggle + '/toggle', { method: 'POST' });
    renderView(state.view);
    return;
  }
  const star = e.target.closest('[data-task-star]');
  if (star) {
    const id = star.dataset.taskStar;
    const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
    const t = all.find((x) => String(x.id) === String(id));
    if (t) {
      await api('/api/tasks/' + id, { method: 'PUT', body: JSON.stringify({ top3: !t.top3 }) });
      renderView(state.view);
    }
    return;
  }
  const del = e.target.closest('[data-task-del]');
  if (del) {
    if (confirm('Delete this task?')) {
      await api('/api/tasks/' + del.dataset.taskDel, { method: 'DELETE' });
      renderView(state.view);
    }
    return;
  }
  const edit = e.target.closest('[data-task-edit]');
  if (edit) {
    const id = edit.dataset.taskEdit;
    const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
    const t = all.find((x) => String(x.id) === String(id));
    if (!t) return;
    const title = prompt('Task:', t.title);
    if (title === null || !title.trim()) return;
    const time = prompt('Time (HH:MM, or leave empty):', t.time || '');
    await api('/api/tasks/' + id, {
      method: 'PUT',
      body: JSON.stringify({ title: title.trim(), time: time && /^\d{2}:\d{2}$/.test(time) ? time : '' }),
    });
    renderView(state.view);
  }
});

/* ---------- categories ---------- */
async function loadCategories() {
  state.categories = await api('/api/categories');
  const sel = $('#task-category');
  sel.innerHTML = state.categories.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
  $('#category-list').innerHTML = state.categories.map((c) => `
    <li><span class="cat-dot" style="background:${esc(c.color)}"></span>
    <span style="flex:1">${esc(c.name)}</span>
    <button class="icon-btn no-print" data-cat-del="${c.id}" aria-label="Delete category">🗑</button></li>`).join('');
}
document.addEventListener('click', async (e) => {
  const del = e.target.closest('[data-cat-del]');
  if (del && confirm('Delete this category? Tasks using it keep the name.')) {
    await api('/api/categories/' + del.dataset.catDel, { method: 'DELETE' });
    await loadCategories();
  }
});
$('#category-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/categories', {
    method: 'POST',
    body: JSON.stringify({ name: $('#category-name').value.trim(), color: $('#category-color').value }),
  });
  $('#category-name').value = '';
  await loadCategories();
});

/* ---------- DAILY ---------- */
async function renderDaily() {
  $('#daily-date').value = state.date;
  $('#daily-date-label').textContent = fmtDate(state.date);
  const tasks = await api('/api/tasks?date=' + state.date);
  const top3 = tasks.filter((t) => t.top3);
  const done = tasks.filter((t) => t.done).length;

  $('#top3-list').innerHTML = top3.map((t) => taskRowHtml(t)).join('');
  $('#top3-empty').classList.toggle('hidden', top3.length > 0);
  $('#task-list').innerHTML = tasks.map((t) => taskRowHtml(t)).join('');
  $('#task-empty').classList.toggle('hidden', tasks.length > 0);
  $('#task-progress-text').textContent = tasks.length
    ? `${done} of ${tasks.length} tasks done (${Math.round((done / tasks.length) * 100)}%)`
    : 'No tasks yet today.';
  $('#task-progress-fill').style.width = tasks.length ? Math.round((done / tasks.length) * 100) + '%' : '0%';

  const dump = await api('/api/brain-dump');
  $('#dump-list').innerHTML = dump.map((d) => `<li>
    <input type="checkbox" data-dump-toggle="${d.id}" ${d.done ? 'checked' : ''} aria-label="Done">
    <span class="task-main" style="${d.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(d.text)}</span>
    <button class="icon-btn no-print" data-dump-convert="${d.id}" title="Make it a task">→ Task</button>
    <button class="icon-btn no-print" data-dump-del="${d.id}" title="Delete" aria-label="Delete">🗑</button>
  </li>`).join('');

  const rewards = await api('/api/dopamine');
  $('#dopamine-list').innerHTML = rewards.map((r) => `<li>
    <span class="task-main">🎁 ${esc(r.text)}</span>
    <button class="icon-btn no-print" data-reward-del="${r.id}" title="Delete" aria-label="Delete">🗑</button>
  </li>`).join('');

  const habits = await api('/api/habits?from=' + state.date + '&to=' + state.date);
  $('#habits-daily-list').innerHTML = habits.map((h) => `<li>
    <input type="checkbox" data-habit-check="${h.id}" ${h.checks.includes(state.date) ? 'checked' : ''} aria-label="Done today">
    <span class="task-main"><span class="habit-dot" style="background:${esc(h.color)}"></span> ${esc(h.name)}
    <span class="task-meta">🔥 ${h.streak}-day streak</span></span>
  </li>`).join('');
  $('#habits-daily-empty').classList.toggle('hidden', habits.length > 0);
}

$('#daily-prev').addEventListener('click', () => { state.date = addDaysStr(state.date, -1); renderDaily(); });
$('#daily-next').addEventListener('click', () => { state.date = addDaysStr(state.date, 1); renderDaily(); });
$('#daily-today').addEventListener('click', () => { state.date = todayStr(); renderDaily(); });
$('#daily-date').addEventListener('change', (e) => { if (e.target.value) { state.date = e.target.value; renderDaily(); } });

$('#task-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: $('#task-title').value.trim(),
      date: state.date,
      time: $('#task-time').value || '',
      priority: $('#task-priority').value,
      category: $('#task-category').value,
      top3: $('#task-top3').checked,
    }),
  });
  $('#task-title').value = ''; $('#task-time').value = ''; $('#task-top3').checked = false;
  renderDaily();
});

$('#dump-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/brain-dump', { method: 'POST', body: JSON.stringify({ text: $('#dump-text').value.trim() }) });
  $('#dump-text').value = '';
  renderDaily();
});
$('#dopamine-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/dopamine', { method: 'POST', body: JSON.stringify({ text: $('#dopamine-text').value.trim() }) });
  $('#dopamine-text').value = '';
  renderDaily();
});

document.addEventListener('click', async (e) => {
  const dt = e.target.closest('[data-dump-toggle]');
  if (dt) { await api('/api/brain-dump/' + dt.dataset.dumpToggle + '/toggle', { method: 'POST' }); renderDaily(); return; }
  const dc = e.target.closest('[data-dump-convert]');
  if (dc) { await api('/api/brain-dump/' + dc.dataset.dumpConvert + '/convert', { method: 'POST', body: JSON.stringify({ date: state.date }) }); renderDaily(); return; }
  const dd = e.target.closest('[data-dump-del]');
  if (dd) { await api('/api/brain-dump/' + dd.dataset.dumpDel, { method: 'DELETE' }); renderDaily(); return; }
  const rd = e.target.closest('[data-reward-del]');
  if (rd) { await api('/api/dopamine/' + rd.dataset.rewardDel, { method: 'DELETE' }); renderDaily(); return; }
  const hc = e.target.closest('[data-habit-check]');
  if (hc) {
    await api('/api/habits/' + hc.dataset.habitCheck + '/check', {
      method: 'POST', body: JSON.stringify({ date: state.date, checked: hc.checked }),
    });
    renderDaily();
  }
});

/* ---------- WEEKLY ---------- */
async function renderWeekly() {
  const start = state.weekStart;
  const end = addDaysStr(start, 6);
  $('#week-label').textContent = fmtShort(start) + ' — ' + fmtDate(end);
  const tasks = await api('/api/tasks?from=' + start + '&to=' + end);
  const days = [];
  for (let i = 0; i < 7; i += 1) days.push(addDaysStr(start, i));
  $('#week-grid').innerHTML = days.map((d) => {
    const list = tasks.filter((t) => t.date === d);
    const done = list.filter((t) => t.done).length;
    return `<div class="day-col ${d === todayStr() ? 'today' : ''}">
      <h4>${fmtShort(d)}</h4>
      <ul>${list.map((t) => `<li class="${t.done ? 'done' : ''}">${t.time ? esc(t.time) + ' ' : ''}${esc(t.title)}</li>`).join('') || '<li class="empty-note">Nothing planned</li>'}</ul>
      <p class="task-meta">${done}/${list.length} done</p>
      <div class="add-mini no-print"><input type="text" placeholder="+ quick task" data-week-add="${d}" aria-label="Add task to ${fmtShort(d)}"></div>
    </div>`;
  }).join('');

  const reset = tasks.filter((t) => t.category === 'Weekly Reset');
  $('#reset-list').innerHTML = reset.map((t) => taskRowHtml(t, true)).join('');
  $('#reset-empty').classList.toggle('hidden', reset.length > 0);

  const review = await api('/api/reviews/' + start);
  $('#review-well').value = review.went_well || '';
  $('#review-change').value = review.to_change || '';
  $('#review-saved').classList.add('hidden');
}

document.addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' && e.target.matches('[data-week-add]')) {
    const date = e.target.dataset.weekAdd;
    const title = e.target.value.trim();
    if (!title) return;
    await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title, date }) });
    renderWeekly();
  }
});
$('#week-prev').addEventListener('click', () => { state.weekStart = addDaysStr(state.weekStart, -7); renderWeekly(); });
$('#week-next').addEventListener('click', () => { state.weekStart = addDaysStr(state.weekStart, 7); renderWeekly(); });
$('#week-today').addEventListener('click', () => { state.weekStart = weekStartOf(todayStr(), state.settings.startOfWeek || 'mon'); renderWeekly(); });
$('#apply-reset').addEventListener('click', async () => {
  const templates = await api('/api/templates');
  const t = templates.find((x) => x.name === 'Weekly Reset');
  if (!t) return;
  await api('/api/templates/' + t.id + '/apply', { method: 'POST', body: JSON.stringify({ date: state.weekStart }) });
  renderWeekly();
});
$('#review-save').addEventListener('click', async () => {
  await api('/api/reviews/' + state.weekStart, {
    method: 'PUT',
    body: JSON.stringify({ went_well: $('#review-well').value, to_change: $('#review-change').value }),
  });
  $('#review-saved').classList.remove('hidden');
});

/* ---------- MONTHLY ---------- */
function goalRowHtml(g, onSave) {
  const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
  return `<li>
    <div class="goal-row">
      <span class="goal-title">${esc(g.title)}</span>
      <span>${g.current} / ${g.target} ${esc(g.unit || '')} (${pct}%)</span>
      <button class="icon-btn no-print" data-goal-del="${g.id}" aria-label="Delete goal">🗑</button>
    </div>
    <div class="goal-bar"><div style="width:${pct}%"></div></div>
    <div class="goal-edit no-print">
      <label>Progress:</label>
      <input type="number" min="0" step="any" value="${g.current}" data-goal-current="${g.id}" aria-label="Current progress">
      <button class="btn small" data-goal-save="${g.id}">Save</button>
    </div>
  </li>`;
}

async function renderMonthly() {
  $('#month-label').textContent = monthName(state.month);
  const [y, m] = state.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysInMonth = new Date(y, m, 0).getDate();
  const startOffset = state.settings.startOfWeek === 'sun' ? first.getDay() : (first.getDay() + 6) % 7;
  const from = state.month + '-01';
  const to = state.month + '-' + String(daysInMonth).padStart(2, '0');
  const tasks = await api('/api/tasks?from=' + from + '&to=' + to);
  const habits = await api('/api/habits?from=' + from + '&to=' + to);
  const habitByDate = {};
  for (const h of habits) for (const d of h.checks) habitByDate[d] = (habitByDate[d] || 0) + 1;

  const headNames = state.settings.startOfWeek === 'sun'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  let html = headNames.map((n) => `<div class="month-head">${n}</div>`).join('');
  for (let i = 0; i < startOffset; i += 1) html += '<div class="month-cell other"></div>';
  for (let d = 1; d <= daysInMonth; d += 1) {
    const ds = state.month + '-' + String(d).padStart(2, '0');
    const list = tasks.filter((t) => t.date === ds);
    const shown = list.slice(0, 3);
    html += `<div class="month-cell ${ds === todayStr() ? 'today' : ''}">
      <div class="day-num">${d}</div>
      ${shown.map((t) => `<div class="m-task ${t.done ? 'done' : ''}">${esc(t.title)}</div>`).join('')}
      ${list.length > 3 ? `<div class="m-task">+${list.length - 3} more</div>` : ''}
      ${habitByDate[ds] ? `<div class="m-habit">✓ ${habitByDate[ds]} habit${habitByDate[ds] > 1 ? 's' : ''}</div>` : ''}
    </div>`;
  }
  $('#month-grid').innerHTML = html;

  const goals = await api('/api/goals?period=month&period_value=' + state.month);
  $('#month-goals').innerHTML = goals.map((g) => goalRowHtml(g)).join('') || '<li class="empty-note">No goals for this month yet.</li>';
}

$('#month-prev').addEventListener('click', () => { const [y, m] = state.month.split('-').map(Number); const d = new Date(y, m - 2, 1); state.month = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); renderMonthly(); });
$('#month-next').addEventListener('click', () => { const [y, m] = state.month.split('-').map(Number); const d = new Date(y, m, 1); state.month = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); renderMonthly(); });
$('#month-today').addEventListener('click', () => { state.month = todayStr().slice(0, 7); renderMonthly(); });

$('#month-goal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/goals', {
    method: 'POST',
    body: JSON.stringify({
      title: $('#month-goal-title').value.trim(), period: 'month', period_value: state.month,
      target: Number($('#month-goal-target').value) || 1, unit: $('#month-goal-unit').value.trim(),
    }),
  });
  $('#month-goal-title').value = ''; $('#month-goal-unit').value = '';
  renderMonthly();
});
$('#year-goal-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/goals', {
    method: 'POST',
    body: JSON.stringify({
      title: $('#year-goal-title').value.trim(), period: 'year', period_value: state.year,
      target: Number($('#year-goal-target').value) || 1, unit: $('#year-goal-unit').value.trim(),
    }),
  });
  $('#year-goal-title').value = ''; $('#year-goal-unit').value = '';
  renderYearly();
});

document.addEventListener('click', async (e) => {
  const save = e.target.closest('[data-goal-save]');
  if (save) {
    const input = document.querySelector('[data-goal-current="' + save.dataset.goalSave + '"]');
    await api('/api/goals/' + save.dataset.goalSave, { method: 'PUT', body: JSON.stringify({ current: Number(input.value) || 0 }) });
    renderView(state.view);
    return;
  }
  const del = e.target.closest('[data-goal-del]');
  if (del && confirm('Delete this goal?')) {
    await api('/api/goals/' + del.dataset.goalDel, { method: 'DELETE' });
    renderView(state.view);
  }
});

/* ---------- YEARLY ---------- */
async function renderYearly() {
  $('#year-label').textContent = 'Year ' + state.year;
  const stats = await api('/api/stats?year=' + state.year);
  $('#year-grid').innerHTML = stats.months.map((mo) => {
    const pct = mo.tasksTotal ? Math.round((mo.tasksDone / mo.tasksTotal) * 100) : 0;
    return `<div class="year-month" data-year-month="${mo.month}">
      <h4>${monthName(mo.month)}</h4>
      <p class="task-meta">${mo.tasksDone}/${mo.tasksTotal} tasks done · ${mo.habitChecks} habit checks</p>
      <div class="bar"><div style="width:${pct}%"></div></div>
    </div>`;
  }).join('');

  const goals = await api('/api/goals?period=year&period_value=' + state.year);
  $('#year-goals').innerHTML = goals.map((g) => goalRowHtml(g)).join('') || '<li class="empty-note">No goals for this year yet.</li>';

  $('#year-habits').innerHTML = stats.habits.map((h) => `
    <li><div class="goal-row">
      <span class="habit-dot" style="background:${esc(h.color)}"></span>
      <span class="goal-title">${esc(h.name)}</span>
      <span>${h.total} days · 🔥 ${h.streak}-day streak</span>
    </div></li>`).join('');
  $('#year-habits-empty').classList.toggle('hidden', stats.habits.length > 0);
}

document.addEventListener('click', (e) => {
  const ym = e.target.closest('[data-year-month]');
  if (ym) { state.month = ym.dataset.yearMonth; showView('monthly'); }
});
$('#year-prev').addEventListener('click', () => { state.year = String(Number(state.year) - 1); renderYearly(); });
$('#year-next').addEventListener('click', () => { state.year = String(Number(state.year) + 1); renderYearly(); });
$('#year-today').addEventListener('click', () => { state.year = String(new Date().getFullYear()); renderYearly(); });

/* ---------- HABITS ---------- */
async function renderHabits() {
  const start = state.habitWeekStart;
  const days = [];
  for (let i = 0; i < 7; i += 1) days.push(addDaysStr(start, i));
  const habits = await api('/api/habits?from=' + days[0] + '&to=' + days[6]);
  $('#habit-grid').innerHTML = habits.map((h) => `
    <div class="habit-card">
      <h4><span class="habit-dot" style="background:${esc(h.color)}"></span> ${esc(h.name)}
        <button class="icon-btn no-print" data-habit-del="${h.id}" style="margin-left:auto" aria-label="Delete habit">🗑</button></h4>
      <p class="task-meta">🔥 ${h.streak}-day streak · ${h.total} days total</p>
      <div class="habit-week">
        ${days.map((d) => `<div class="habit-day">${fmtShort(d).split(' ')[0]}<br>
          <button data-habit-toggle="${h.id}" data-habit-date="${d}" class="${h.checks.includes(d) ? 'checked' : ''}" aria-label="Toggle ${esc(h.name)} on ${d}">${h.checks.includes(d) ? '✓' : ''}</button>
        </div>`).join('')}
      </div>
    </div>`).join('');
  $('#habit-empty').classList.toggle('hidden', habits.length > 0);
}

$('#habit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/habits', { method: 'POST', body: JSON.stringify({ name: $('#habit-name').value.trim(), color: $('#habit-color').value }) });
  $('#habit-name').value = '';
  renderHabits();
});
$('#habit-week-prev').addEventListener('click', () => { state.habitWeekStart = addDaysStr(state.habitWeekStart, -7); renderHabits(); });
$('#habit-week-next').addEventListener('click', () => { state.habitWeekStart = addDaysStr(state.habitWeekStart, 7); renderHabits(); });
$('#habit-week-today').addEventListener('click', () => { state.habitWeekStart = weekStartOf(todayStr(), state.settings.startOfWeek || 'mon'); renderHabits(); });

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-habit-toggle]');
  if (t) {
    const checked = !t.classList.contains('checked');
    await api('/api/habits/' + t.dataset.habitToggle + '/check', {
      method: 'POST', body: JSON.stringify({ date: t.dataset.habitDate, checked }),
    });
    renderHabits();
    return;
  }
  const del = e.target.closest('[data-habit-del]');
  if (del && confirm('Delete this habit and all its check marks?')) {
    await api('/api/habits/' + del.dataset.habitDel, { method: 'DELETE' });
    renderHabits();
  }
});

/* ---------- TEMPLATES & ROUTINES ---------- */
async function renderTemplates() {
  $('#template-date').value = state.date;
  const templates = await api('/api/templates');
  $('#template-list').innerHTML = templates.map((t) => `
    <div class="template-card">
      <h3>${esc(t.name)} ${t.builtin ? '<span class="pill" style="background:var(--accent)">Built-in</span>' : ''}</h3>
      <p class="hint">${esc(t.description)} (${t.kind === 'daily' ? 'one day' : 'one week'}, ${t.items.length} tasks)</p>
      <ul>${t.items.slice(0, 5).map((i) => `<li>${esc(i.title)}</li>`).join('')}${t.items.length > 5 ? `<li>…and ${t.items.length - 5} more</li>` : ''}</ul>
      <button class="btn" data-template-apply="${t.id}">Apply this template</button>
      ${t.builtin ? '' : `<button class="btn secondary" data-template-del="${t.id}">Delete</button>`}
    </div>`).join('');

  const routines = await api('/api/routines');
  $('#routine-list').innerHTML = routines.map((r) => `
    <li><span style="flex:1"><strong>${esc(r.name)}</strong> — ${r.items.length} tasks</span>
    <button class="btn small" data-routine-apply="${r.id}">Apply to ${esc(state.date)}</button>
    <button class="icon-btn" data-routine-del="${r.id}" aria-label="Delete routine">🗑</button></li>`).join('')
    || '<li class="empty-note">No routines yet.</li>';
}

document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-template-apply]');
  if (a) {
    const date = $('#template-date').value || state.date;
    const res = await api('/api/templates/' + a.dataset.templateApply + '/apply', { method: 'POST', body: JSON.stringify({ date }) });
    alert(res.created + ' tasks added for ' + date + '.');
    state.date = date;
    showView('daily');
    return;
  }
  const d = e.target.closest('[data-template-del]');
  if (d && confirm('Delete this template?')) {
    await api('/api/templates/' + d.dataset.templateDel, { method: 'DELETE' });
    renderTemplates();
    return;
  }
  const ra = e.target.closest('[data-routine-apply]');
  if (ra) {
    const res = await api('/api/routines/' + ra.dataset.routineApply + '/apply', { method: 'POST', body: JSON.stringify({ date: state.date }) });
    alert(res.created + ' tasks added for today.');
    showView('daily');
    return;
  }
  const rd = e.target.closest('[data-routine-del]');
  if (rd && confirm('Delete this routine?')) {
    await api('/api/routines/' + rd.dataset.routineDel, { method: 'DELETE' });
    renderTemplates();
  }
});

$('#routine-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const items = $('#routine-items').value.split(';').map((s) => s.trim()).filter(Boolean)
    .map((title) => ({ title, time: '', priority: 'medium', category: 'General', top3: 0 }));
  if (!items.length) return;
  await api('/api/routines', { method: 'POST', body: JSON.stringify({ name: $('#routine-name').value.trim(), items }) });
  $('#routine-name').value = ''; $('#routine-items').value = '';
  renderTemplates();
});

/* ---------- SETTINGS ---------- */
$('#set-theme').addEventListener('change', (e) => saveSettings({ theme: e.target.value }));
$('#set-accent').addEventListener('change', (e) => saveSettings({ accent: e.target.value }));
$('#set-font').addEventListener('change', (e) => saveSettings({ fontSize: e.target.value }));
$('#set-week').addEventListener('change', (e) => saveSettings({ startOfWeek: e.target.value }).then(() => renderView(state.view)));
$('#set-brain').addEventListener('change', (e) => saveSettings({ showBrainDump: e.target.checked ? '1' : '0' }));
$('#set-dopamine').addEventListener('change', (e) => saveSettings({ showDopamine: e.target.checked ? '1' : '0' }));
$('#set-habits').addEventListener('change', (e) => saveSettings({ showHabits: e.target.checked ? '1' : '0' }));
$('#set-low').addEventListener('change', (e) => saveSettings({ lowEnergy: e.target.checked ? '1' : '0' }));

$('#export-btn').addEventListener('click', async () => {
  const data = await api('/api/export');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'adhd-planner-export.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const res = await api('/api/import', { method: 'POST', body: JSON.stringify(data) });
    const total = Object.values(res.imported || {}).reduce((a, b) => a + b, 0);
    $('#import-msg').textContent = 'Imported ' + total + ' items ✓';
    $('#import-msg').classList.remove('hidden');
    await init();
  } catch (err) {
    $('#import-msg').textContent = 'Import failed: ' + err.message;
    $('#import-msg').classList.remove('hidden');
  }
  e.target.value = '';
});

/* ---------- render dispatcher ---------- */
function renderView(name) {
  if (name === 'daily') renderDaily();
  else if (name === 'weekly') renderWeekly();
  else if (name === 'monthly') renderMonthly();
  else if (name === 'yearly') renderYearly();
  else if (name === 'habits') renderHabits();
  else if (name === 'templates') renderTemplates();
}

async function init() {
  const settings = await api('/api/settings');
  applySettings(settings);
  await loadCategories();
  storageNote();
  showView('daily');
}

init().catch((err) => {
  document.querySelector('main').insertAdjacentHTML('afterbegin',
    '<p style="color:#b3402e;font-weight:700">Could not load the planner: ' + esc(err.message) + '</p>');
});
