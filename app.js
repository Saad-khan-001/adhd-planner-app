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
  try {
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
  } catch (err) {
    // Never fail silently: show a clear message on screen, then let the caller know.
    showErrorToast(err && err.message ? err.message : 'Could not save — please try again.');
    throw err;
  }
}

/* ---------- toasts: errors, undo, celebrations ---------- */
let lastErrorMsg = '', lastErrorAt = 0;
function showToast(message, opts) {
  const wrap = $('#toast-wrap');
  if (!wrap) return null;
  const el = document.createElement('div');
  el.className = 'toast' + (opts && opts.kind ? ' ' + opts.kind : '');
  const text = document.createElement('span');
  text.textContent = message;
  el.appendChild(text);
  if (opts && opts.actionLabel) {
    const btn = document.createElement('button');
    btn.className = 'btn small';
    btn.type = 'button';
    btn.textContent = opts.actionLabel;
    btn.addEventListener('click', () => { if (opts.onAction) opts.onAction(); el.remove(); });
    el.appendChild(btn);
  }
  wrap.appendChild(el);
  setTimeout(() => el.remove(), (opts && opts.ms) || 6000);
  return el;
}
function showErrorToast(message) {
  const now = Date.now();
  if (message === lastErrorMsg && now - lastErrorAt < 5000) return;
  lastErrorMsg = message;
  lastErrorAt = now;
  showToast('⚠ ' + message, { kind: 'error', ms: 8000 });
}

function celebrate(message, key) {
  if (state.settings.celebrations === '0') return;
  const today = todayStr();
  try {
    const seen = JSON.parse(localStorage.getItem('adhd-celebrated') || '{}');
    if (seen[key] === today) return;
    seen[key] = today;
    localStorage.setItem('adhd-celebrated', JSON.stringify(seen));
  } catch (e) { /* celebrate anyway */ }
  // Light confetti burst — plain CSS/JS, no library.
  const wrap = document.createElement('div');
  wrap.className = 'confetti';
  wrap.setAttribute('aria-hidden', 'true');
  const colors = ['#2e7d6b', '#e0a100', '#c25e7a', '#4a6fa5', '#7d5ba6'];
  for (let i = 0; i < 50; i += 1) {
    const piece = document.createElement('span');
    piece.style.left = Math.random() * 100 + '%';
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = (Math.random() * 0.4) + 's';
    piece.style.animationDuration = (2 + Math.random() * 1.5) + 's';
    wrap.appendChild(piece);
  }
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 4500);
  showToast(message, { kind: 'celebrate', ms: 6000 });
}
function checkTop3Celebration(tasks, date) {
  const top3 = tasks.filter((t) => t.date === date && t.top3);
  if (top3.length > 0 && top3.every((t) => t.done)) {
    celebrate('🎉 You finished your Top 3 — well done!', 'top3:' + date);
  }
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
// Each theme has its own accent colour. It is used unless the user picked
// a custom accent in Settings (accentCustom = '1').
const THEME_ACCENTS = { calm: '#2e7d6b', focus: '#2f5d8a', warm: '#b4622d', dark: '#57b894' };
function themeAccent(theme) { return THEME_ACCENTS[theme] || THEME_ACCENTS.calm; }

function applySettings(s) {
  state.settings = s;
  document.documentElement.setAttribute('data-theme', s.theme || 'calm');
  document.documentElement.setAttribute('data-font', s.fontSize || 'normal');
  const accent = s.accentCustom === '1' ? (s.accent || themeAccent(s.theme)) : themeAccent(s.theme);
  document.documentElement.style.setProperty('--accent', accent);
  $('#brain-dump-card').classList.toggle('hidden', s.showBrainDump !== '1');
  $('#dopamine-card').classList.toggle('hidden', s.showDopamine !== '1');
  $('#habits-daily-card').classList.toggle('hidden', s.showHabits !== '1');
  $('#low-energy-banner').classList.toggle('hidden', s.lowEnergy !== '1');
  $('#set-theme').value = s.theme || 'calm';
  $('#set-accent').value = accent;
  $('#set-font').value = s.fontSize || 'normal';
  $('#set-week').value = s.startOfWeek || 'mon';
  $('#set-brain').checked = s.showBrainDump === '1';
  $('#set-dopamine').checked = s.showDopamine === '1';
  $('#set-habits').checked = s.showHabits === '1';
  $('#set-low').checked = s.lowEnergy === '1';
  $('#set-reminder').checked = s.reminderOn === '1';
  $('#set-reminder-time').value = s.reminderTime || '09:00';
  $('#set-celebrate').checked = s.celebrations !== '0';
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
$$('.print-btn').forEach((b) => b.addEventListener('click', async () => {
  showView(b.dataset.print);
  // Wait for the view to finish loading (and the browser to paint it)
  // before opening the print dialog — printing after 50ms could print
  // a half-empty page.
  await renderView(b.dataset.print);
  const [title, sub] = printTitles();
  $('#print-title').textContent = title;
  $('#print-subtitle').textContent = sub;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  window.print();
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
      ${t.repeat && t.repeat !== 'none' ? `<span class="pill repeat" title="Repeats ${t.repeat}">🔁 ${t.repeat}</span>` : ''}
      <div class="task-meta">${t.time ? '🕐 ' + esc(t.time) : ''}${showDate ? ' · ' + fmtShort(t.date) : ''}</div>
      ${t.notes ? `<div class="task-notes">${esc(t.notes)}</div>` : ''}
    </div>
    <button class="star-btn ${t.top3 ? 'on' : ''}" data-task-star="${t.id}" title="Top 3" aria-label="Mark as Top 3">★</button>
    <button class="icon-btn no-print" data-task-focus="${t.id}" title="Focus on this task" aria-label="Focus on this task">▶</button>
    <button class="icon-btn no-print" data-task-edit="${t.id}" title="Edit" aria-label="Edit task">✏️</button>
    <button class="icon-btn no-print" data-task-del="${t.id}" title="Delete" aria-label="Delete task">🗑</button>
  </li>`;
}

document.addEventListener('click', async (e) => {
  const toggle = e.target.closest('[data-task-toggle]');
  if (toggle) {
    const updated = await api('/api/tasks/' + toggle.dataset.taskToggle + '/toggle', { method: 'POST' });
    renderView(state.view);
    if (updated.done) {
      const dayTasks = await api('/api/tasks?date=' + updated.date);
      checkTop3Celebration(dayTasks, updated.date);
    }
    return;
  }
  const star = e.target.closest('[data-task-star]');
  if (star) {
    const id = star.dataset.taskStar;
    const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
    const t = all.find((x) => String(x.id) === String(id));
    if (t) {
      // Top 3 means at most 3: refuse a 4th star on the same day.
      if (!t.top3) {
        const dayTop3 = all.filter((x) => x.date === t.date && x.top3).length;
        if (dayTop3 >= 3) {
          alert('Top 3 already has 3 tasks for that day — unstar one first.');
          return;
        }
      }
      await api('/api/tasks/' + id, { method: 'PUT', body: JSON.stringify({ top3: !t.top3 }) });
      renderView(state.view);
    }
    return;
  }
  const del = e.target.closest('[data-task-del]');
  if (del) {
    const id = del.dataset.taskDel;
    const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
    const t = all.find((x) => String(x.id) === String(id));
    const msg = t && t.repeat && t.repeat !== 'none'
      ? 'Delete this task? This also stops it repeating.'
      : 'Delete this task?';
    if (confirm(msg)) {
      await api('/api/tasks/' + id, { method: 'DELETE' });
      if (t) {
        showToast('Task deleted.', {
          actionLabel: 'Undo',
          onAction: async () => {
            await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title: t.title, date: t.date, time: t.time, priority: t.priority, category: t.category, notes: t.notes, top3: t.top3, repeat: t.repeat }) });
            renderView(state.view);
          },
        });
      }
      renderView(state.view);
    }
    return;
  }
  const focusBtn = e.target.closest('[data-task-focus]');
  if (focusBtn) {
    const id = focusBtn.dataset.taskFocus;
    const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
    const t = all.find((x) => String(x.id) === String(id));
    if (t) {
      focusStopTimer();
      focus.taskId = t.id;
      focus.taskTitle = t.title;
      focusSetMode('focus');
      showView('focus');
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
    const notes = prompt('Note (optional):', t.notes || '');
    await api('/api/tasks/' + id, {
      method: 'PUT',
      body: JSON.stringify({
        title: title.trim(),
        time: time && /^\d{2}:\d{2}$/.test(time) ? time : '',
        notes: notes === null ? t.notes : notes,
      }),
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
  if ($('#task-top3').checked) {
    const dayTasks = await api('/api/tasks?date=' + state.date);
    if (dayTasks.filter((t) => t.top3).length >= 3) {
      alert('Top 3 already has 3 tasks today — unstar one first, or add this task without Top 3.');
      return;
    }
  }
  await api('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      title: $('#task-title').value.trim(),
      date: state.date,
      time: $('#task-time').value || '',
      priority: $('#task-priority').value,
      category: $('#task-category').value,
      notes: $('#task-notes').value.trim(),
      top3: $('#task-top3').checked,
      repeat: $('#task-repeat').value,
    }),
  });
  $('#task-title').value = ''; $('#task-time').value = ''; $('#task-notes').value = ''; $('#task-top3').checked = false; $('#task-repeat').value = 'none';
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
    const h = await api('/api/habits/' + hc.dataset.habitCheck + '/check', {
      method: 'POST', body: JSON.stringify({ date: state.date, checked: hc.checked }),
    });
    if (hc.checked && h.streak === 7) celebrate('🔥 7-day streak for "' + h.name + '" — amazing!', 'streak:' + h.id + ':7');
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
    html += `<div class="month-cell ${ds === todayStr() ? 'today' : ''}" data-month-day="${ds}" role="button" tabindex="0" aria-label="${fmtShort(ds)}: ${list.length} task${list.length === 1 ? '' : 's'}">
      <div class="day-num">${d}</div>
      ${shown.map((t) => `<div class="m-task ${t.done ? 'done' : ''}">${esc(t.title)}</div>`).join('')}
      ${list.length > 3 ? `<div class="m-task">+${list.length - 3} more</div>` : ''}
      ${habitByDate[ds] ? `<div class="m-habit">✓ ${habitByDate[ds]} habit${habitByDate[ds] > 1 ? 's' : ''}</div>` : ''}
      <div class="m-dots" aria-hidden="true">${list.slice(0, 4).map((t) => `<span class="m-dot ${t.done ? 'done' : ''}"></span>`).join('')}${list.length ? `<span class="m-count">${list.length}</span>` : ''}${habitByDate[ds] ? `<span class="m-habit-dot">✓${habitByDate[ds]}</span>` : ''}</div>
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
    const goals = await api('/api/goals');
    const g = goals.find((x) => String(x.id) === String(del.dataset.goalDel));
    await api('/api/goals/' + del.dataset.goalDel, { method: 'DELETE' });
    if (g) {
      showToast('Goal deleted.', {
        actionLabel: 'Undo',
        onAction: async () => {
          const restored = await api('/api/goals', { method: 'POST', body: JSON.stringify({ title: g.title, period: g.period, period_value: g.period_value, target: g.target, unit: g.unit }) });
          if (g.current) await api('/api/goals/' + restored.id, { method: 'PUT', body: JSON.stringify({ current: g.current }) });
          renderView(state.view);
        },
      });
    }
    renderView(state.view);
  }
  const rd = e.target.closest('[data-repeat-del]');
  if (rd && confirm('Stop this task repeating? The current task will also be deleted.')) {
    await api('/api/tasks/' + rd.dataset.repeatDel, { method: 'DELETE' });
    renderSettings();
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
  if (ym) { state.month = ym.dataset.yearMonth; showView('monthly'); return; }
  const md = e.target.closest('[data-month-day]');
  if (md) { state.date = md.dataset.monthDay; showView('daily'); }
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-month-day]')) {
    e.preventDefault();
    state.date = e.target.dataset.monthDay;
    showView('daily');
  }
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
    const h = await api('/api/habits/' + t.dataset.habitToggle + '/check', {
      method: 'POST', body: JSON.stringify({ date: t.dataset.habitDate, checked }),
    });
    if (checked && h.streak === 7) celebrate('🔥 7-day streak for "' + h.name + '" — amazing!', 'streak:' + h.id + ':7');
    renderHabits();
    return;
  }
  const del = e.target.closest('[data-habit-del]');
  if (del && confirm('Delete this habit and all its check marks?')) {
    const habits = await api('/api/habits');
    const h = habits.find((x) => String(x.id) === String(del.dataset.habitDel));
    await api('/api/habits/' + del.dataset.habitDel, { method: 'DELETE' });
    if (h) {
      showToast('Habit deleted.', {
        actionLabel: 'Undo',
        onAction: async () => {
          const restored = await api('/api/habits', { method: 'POST', body: JSON.stringify({ name: h.name, color: h.color }) });
          for (const d of h.checks) {
            await api('/api/habits/' + restored.id + '/check', { method: 'POST', body: JSON.stringify({ date: d, checked: true }) });
          }
          renderHabits();
        },
      });
    }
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
$('#set-theme').addEventListener('change', (e) => saveSettings({ theme: e.target.value, accent: themeAccent(e.target.value), accentCustom: '0' }));
$('#set-accent').addEventListener('change', (e) => saveSettings({ accent: e.target.value, accentCustom: '1' }));
$('#set-font').addEventListener('change', (e) => saveSettings({ fontSize: e.target.value }));
$('#set-week').addEventListener('change', (e) => saveSettings({ startOfWeek: e.target.value }).then(() => renderView(state.view)));
$('#set-brain').addEventListener('change', (e) => saveSettings({ showBrainDump: e.target.checked ? '1' : '0' }));
$('#set-dopamine').addEventListener('change', (e) => saveSettings({ showDopamine: e.target.checked ? '1' : '0' }));
$('#set-habits').addEventListener('change', (e) => saveSettings({ showHabits: e.target.checked ? '1' : '0' }));
$('#set-low').addEventListener('change', (e) => saveSettings({ lowEnergy: e.target.checked ? '1' : '0' }));
$('#set-reminder').addEventListener('change', async (e) => {
  if (e.target.checked && 'Notification' in window && Notification.permission === 'default') {
    // Only ask for notification permission when the user turns reminders on.
    await Notification.requestPermission();
  }
  await saveSettings({ reminderOn: e.target.checked ? '1' : '0' });
});
$('#set-reminder-time').addEventListener('change', (e) => saveSettings({ reminderTime: e.target.value }));
$('#set-celebrate').addEventListener('change', (e) => saveSettings({ celebrations: e.target.checked ? '1' : '0' }));

/* ---------- REMINDER BANNER ---------- */
$('#reminder-dismiss').addEventListener('click', () => $('#reminder-banner').classList.add('hidden'));

/* ---------- FOCUS CONTROLS ---------- */
$('#focus-task').addEventListener('change', (e) => {
  const sel = e.target;
  const opt = sel.options[sel.selectedIndex];
  focus.taskId = sel.value ? Number(sel.value) : null;
  focus.taskTitle = opt ? opt.textContent : '';
  updateFocusDisplay();
});
$('#focus-start').addEventListener('click', () => {
  if (focus.running || !focus.taskTitle) return;
  focus.running = true;
  focus.timer = setInterval(focusTick, 1000);
  updateFocusDisplay();
});
$('#focus-pause').addEventListener('click', () => { focusStopTimer(); updateFocusDisplay(); });
$('#focus-reset').addEventListener('click', () => {
  focusStopTimer();
  focus.secondsLeft = focus.mode === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
  $('#focus-done-msg').classList.add('hidden');
  updateFocusDisplay();
});
$('#focus-mode-focus').addEventListener('click', () => focusSetMode('focus'));
$('#focus-mode-break').addEventListener('click', () => focusSetMode('break'));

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
  if (name === 'daily') return renderDaily();
  if (name === 'weekly') return renderWeekly();
  if (name === 'monthly') return renderMonthly();
  if (name === 'yearly') return renderYearly();
  if (name === 'habits') return renderHabits();
  if (name === 'templates') return renderTemplates();
  if (name === 'focus') return renderFocus();
  if (name === 'settings') return renderSettings();
  return Promise.resolve();
}

async function renderSettings() {
  const all = await api('/api/tasks?from=0000-01-01&to=9999-12-31');
  const reps = all.filter((t) => t.repeat && t.repeat !== 'none' && !t.done);
  $('#repeat-list').innerHTML = reps.map((t) => `<li>
    <div class="task-main">
      <span class="task-title">${esc(t.title)}</span>
      <span class="pill repeat">🔁 ${t.repeat}</span>
      <span class="task-meta">next: ${fmtShort(t.date)}</span>
    </div>
    <button class="icon-btn no-print" data-repeat-del="${t.id}" title="Stop repeating" aria-label="Stop repeating">🗑</button>
  </li>`).join('');
  $('#repeat-empty').classList.toggle('hidden', reps.length > 0);
}

/* ---------- Focus mode + Pomodoro timer ---------- */
// ?focusTest=1 makes the timers 3s / 2s so the behaviour can be checked quickly.
const FOCUS_TEST = new URLSearchParams(location.search).has('focusTest');
const FOCUS_SECONDS = FOCUS_TEST ? 3 : 25 * 60;
const BREAK_SECONDS = FOCUS_TEST ? 2 : 5 * 60;
const focus = { taskId: null, taskTitle: '', mode: 'focus', secondsLeft: FOCUS_SECONDS, running: false, timer: null };

function focusSessionsToday() {
  try {
    const all = JSON.parse(localStorage.getItem('adhd-focus-sessions') || '{}');
    return all[todayStr()] || 0;
  } catch (e) { return 0; }
}
function addFocusSession() {
  try {
    const all = JSON.parse(localStorage.getItem('adhd-focus-sessions') || '{}');
    const today = todayStr();
    all[today] = (all[today] || 0) + 1;
    localStorage.setItem('adhd-focus-sessions', JSON.stringify(all));
  } catch (e) { /* sessions are best-effort */ }
}
function fmtTimer(sec) {
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}
function updateFocusDisplay() {
  $('#focus-timer').textContent = fmtTimer(focus.secondsLeft);
  $('#focus-mode-label').textContent = focus.mode === 'focus' ? 'Focus — 25 minutes' : 'Break — 5 minutes';
  $('#focus-task-title').textContent = focus.taskTitle || 'Pick a task to focus on';
  const n = focusSessionsToday();
  $('#focus-sessions').textContent = n + ' focus session' + (n === 1 ? '' : 's') + ' today';
  $('#focus-start').disabled = focus.running;
  $('#focus-pause').disabled = !focus.running;
  const sel = $('#focus-task');
  if (sel && focus.taskId && sel.value !== String(focus.taskId)) sel.value = String(focus.taskId);
}
function focusTick() {
  focus.secondsLeft -= 1;
  if (focus.secondsLeft <= 0) {
    clearInterval(focus.timer);
    focus.running = false;
    if (focus.mode === 'focus') {
      addFocusSession();
      focus.mode = 'break';
      focus.secondsLeft = BREAK_SECONDS;
      $('#focus-done-msg').textContent = 'Focus session done — take a 5-minute break. ☕';
      $('#focus-done-msg').classList.remove('hidden');
    } else {
      focus.mode = 'focus';
      focus.secondsLeft = FOCUS_SECONDS;
      $('#focus-done-msg').textContent = 'Break over — ready for another focus?';
      $('#focus-done-msg').classList.remove('hidden');
    }
  }
  updateFocusDisplay();
}
function focusStopTimer() {
  if (focus.timer) clearInterval(focus.timer);
  focus.timer = null;
  focus.running = false;
}
function focusSetMode(mode) {
  focusStopTimer();
  focus.mode = mode;
  focus.secondsLeft = mode === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
  $('#focus-done-msg').classList.add('hidden');
  updateFocusDisplay();
}
async function renderFocus() {
  const tasks = await api('/api/tasks?date=' + todayStr());
  const open = tasks.filter((t) => !t.done);
  const sel = $('#focus-task');
  sel.innerHTML = open.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('') || '<option value="">No open tasks today</option>';
  if (!focus.taskId || !open.some((t) => String(t.id) === String(focus.taskId))) {
    const top = open.find((t) => t.top3) || open[0];
    focus.taskId = top ? top.id : null;
    focus.taskTitle = top ? top.title : '';
  }
  updateFocusDisplay();
}

/* ---------- reminders ---------- */
let reminderShownFor = '';
function maybeShowReminder() {
  const s = state.settings;
  if (!s || s.reminderOn !== '1') return;
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  if (hhmm !== (s.reminderTime || '09:00')) return;
  if (reminderShownFor === todayStr()) return;
  reminderShownFor = todayStr();
  const banner = $('#reminder-banner');
  if (banner) banner.classList.remove('hidden');
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('ADHD Planner', { body: 'Time to check your Top 3.' }); } catch (e) { /* ignore */ }
  }
}

async function init() {
  const settings = await api('/api/settings');
  applySettings(settings);
  await loadCategories();
  storageNote();
  showView('daily');
  // Daily reminder: check every 20 seconds (and once now) whether it is time.
  maybeShowReminder();
  setInterval(maybeShowReminder, 20000);
  // Installable app: register the service worker so the app works offline
  // after the first visit. Silently skipped on file:// or old browsers.
  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline mode is a bonus, not a requirement */ });
  }
}

init().catch((err) => {
  document.querySelector('main').insertAdjacentHTML('afterbegin',
    '<p style="color:#b3402e;font-weight:700">Could not load the planner: ' + esc(err.message) + '</p>');
});
