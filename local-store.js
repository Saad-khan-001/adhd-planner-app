'use strict';
/* ADHD Planner — local (no-server) storage.
 * Used when the Express API is not reachable, e.g. on GitHub Pages.
 * Implements the same REST endpoints as server/app.js against localStorage,
 * using the same data shapes, so every feature works unchanged.
 * Data key: 'adhd-planner-data-v1'. Built-in templates, categories, dopamine
 * rewards and default settings come from seed-data.js (ADHD_SEED), which is
 * generated from server/db.js. No login, no tracking, no external requests. */

const LocalStore = (() => {
  const KEY = 'adhd-planner-data-v1';

  // In-memory fallback if localStorage is unavailable (e.g. private mode).
  let memoryData = null;
  let storageOK = true;
  try {
    localStorage.setItem('__adhd_test__', '1');
    localStorage.removeItem('__adhd_test__');
  } catch (e) { storageOK = false; }

  /* ---------- state ---------- */
  function blankState() {
    return {
      version: 1,
      tasks: [], brain_dump: [], dopamine: [], habits: [], habit_checks: [],
      goals: [], weekly_reviews: [], templates: [], categories: [], routines: [],
      settings: {},
      nextId: { tasks: 1, brain_dump: 1, dopamine: 1, habits: 1, goals: 1, templates: 1, categories: 1, routines: 1 },
    };
  }

  function seedState() {
    const s = blankState();
    s.settings = { ...ADHD_SEED.settings };
    ADHD_SEED.categories.forEach((c, i) => {
      s.categories.push({ id: i + 1, name: c.name, color: c.color });
    });
    s.nextId.categories = ADHD_SEED.categories.length + 1;
    ADHD_SEED.dopamine.forEach((text, i) => {
      s.dopamine.push({ id: i + 1, text, created_at: nowStamp() });
    });
    s.nextId.dopamine = ADHD_SEED.dopamine.length + 1;
    s.nextId.templates = ADHD_SEED.templates.length + 1;
    return s;
  }

  function load() {
    if (!storageOK) {
      if (!memoryData) memoryData = seedState();
      return memoryData;
    }
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const s = seedState();
      save(s);
      return s;
    }
    try {
      const s = JSON.parse(raw);
      if (!s || s.version !== 1 || !Array.isArray(s.tasks)) throw new Error('bad data');
      return s;
    } catch (e) {
      const s = seedState();
      save(s);
      return s;
    }
  }

  function save(s) {
    if (!storageOK) { memoryData = s; return; }
    try { localStorage.setItem(KEY, JSON.stringify(s)); }
    catch (e) { storageOK = false; memoryData = s; }
  }

  /* ---------- helpers (mirroring server/app.js) ---------- */
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH_RE = /^\d{4}-\d{2}$/;
  function isValidDate(s) {
    if (!DATE_RE.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }
  function addDays(dateStr, n) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  // First day of the week containing dateStr ('mon' or 'sun' week start).
  function weekStartOf(dateStr, startOfWeek) {
    const d = new Date(dateStr + 'T00:00:00Z');
    const day = d.getUTCDay(); // 0 Sun .. 6 Sat
    const offset = startOfWeek === 'sun' ? day : (day + 6) % 7;
    return addDays(dateStr, -offset);
  }
  // Local calendar date (YYYY-MM-DD) — never UTC. Streaks must follow the
  // user's own clock: in Pakistan (UTC+5) a habit ticked after midnight is
  // still "today" locally but was counted as yesterday by toISOString().
  function localDateStr(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function nowStamp() {
    return new Date().toISOString().replace('T', ' ').slice(0, 19);
  }
  function bad(message) {
    const e = new Error(message);
    e.status = 400;
    throw e;
  }
  function notFound(what) {
    const e = new Error(what + ' not found');
    e.status = 404;
    throw e;
  }
  function forbidden(message) {
    const e = new Error(message);
    e.status = 403;
    throw e;
  }
  function nextIdFor(st, table) {
    const id = st.nextId[table] || 1;
    st.nextId[table] = id + 1;
    return id;
  }
  function byId(list, id, what) {
    const row = list.find((r) => r.id === Number(id));
    if (!row) notFound(what);
    return row;
  }

  const taskRow = (r) => ({
    id: r.id, title: r.title, date: r.date, time: r.time || '',
    priority: r.priority, category: r.category,
    done: r.done === 1, top3: r.top3 === 1, notes: r.notes || '',
    repeat: r.repeat || 'none',
    created_at: r.created_at,
  });

  function habitWithChecks(st, h, from, to) {
    const checks = st.habit_checks
      .filter((c) => c.habit_id === h.id && c.date >= (from || '0000-01-01') && c.date <= (to || '9999-12-31'))
      .map((c) => c.date)
      .sort();
    const set = new Set(checks);
    let streak = 0;
    const cursor = new Date();
    if (!set.has(localDateStr(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (set.has(localDateStr(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return { id: h.id, name: h.name, color: h.color, checks, streak, total: checks.length };
  }

  const templateRow = (r) => ({
    id: r.id, name: r.name, kind: r.kind, description: r.description,
    items: Array.isArray(r.items) ? r.items : JSON.parse(r.items || '[]'),
    builtin: r.builtin === 1,
  });

  function allTemplates(st) {
    const builtins = ADHD_SEED.templates.map((t, i) => ({
      id: i + 1, name: t.name, kind: t.kind, description: t.description,
      items: t.items, builtin: 1,
    }));
    const customs = st.templates.map((r) => ({ ...templateRow(r), builtin: 0 }));
    return [...builtins, ...customs].sort((a, b) => (b.builtin - a.builtin) || (a.id - b.id));
  }

  function applyItems(st, items, date, kind) {
    // Weekly templates spread from the first day of the week containing the
    // chosen date (dayOffset 0 = first day of the week), so applying mid-week
    // still lands every task inside that week.
    const weekStart = kind === 'weekly' ? weekStartOf(date, st.settings.startOfWeek || 'mon') : date;
    const insert = (it) => {
      if (!it.title) return null;
      const d = kind === 'weekly' ? addDays(weekStart, Number(it.dayOffset) || 0) : date;
      const title = String(it.title);
      // Applying a template twice must not double the tasks.
      if (st.tasks.some((t) => t.title === title && t.date === d)) return 'skipped';
      let top3 = it.top3 ? 1 : 0;
      // Never star more than 3 tasks on one day as Top 3.
      if (top3 && st.tasks.filter((t) => t.date === d && t.top3 === 1).length >= 3) top3 = 0;
      const row = {
        id: nextIdFor(st, 'tasks'),
        title, date: d, time: it.time || null,
        priority: ['low', 'medium', 'high'].includes(it.priority) ? it.priority : 'medium',
        category: it.category || 'General', done: 0, top3,
        repeat: it.repeat || 'none',
        notes: '', created_at: nowStamp(),
      };
      st.tasks.push(row);
      return taskRow(row);
    };
    const created = [];
    let skipped = 0;
    for (const it of items) {
      const t = insert(it);
      if (t === 'skipped') skipped += 1;
      else if (t) created.push(t);
    }
    return { created: created.length, skipped, tasks: created };
  }

  function exportData(st) {
    const byIdSort = (a, b) => a.id - b.id;
    return {
      app: 'adhd-planner-app',
      version: 1,
      exported_at: new Date().toISOString(),
      tasks: [...st.tasks].sort(byIdSort),
      brain_dump: [...st.brain_dump].sort(byIdSort),
      dopamine: [...st.dopamine].sort(byIdSort),
      habits: [...st.habits].sort(byIdSort),
      habit_checks: [...st.habit_checks].sort((a, b) => (a.habit_id - b.habit_id) || (a.date < b.date ? -1 : 1)),
      goals: [...st.goals].sort(byIdSort),
      weekly_reviews: [...st.weekly_reviews].sort((a, b) => (a.week_start < b.week_start ? -1 : 1)),
      templates: st.templates.map((r) => ({ ...r, items: JSON.stringify(r.items) })),
      categories: [...st.categories].sort(byIdSort),
      routines: [...st.routines].sort(byIdSort),
      settings: Object.keys(st.settings).sort().map((key) => ({ key, value: st.settings[key] })),
    };
  }

  function importTable(st, table, rows, cols, keyFn) {
    if (!Array.isArray(rows)) return 0;
    let n = 0;
    for (const r of rows) {
      const key = keyFn(r);
      const existing = st[table].find((x) => keyFn(x) === key);
      const clean = {};
      for (const c of cols) clean[c] = r[c] === undefined ? null : r[c];
      if (existing) Object.assign(existing, clean);
      else st[table].push(clean);
      n += 1;
    }
    return n;
  }

  function recomputeNextIds(st) {
    for (const table of ['tasks', 'brain_dump', 'dopamine', 'habits', 'goals', 'templates', 'categories', 'routines']) {
      const max = st[table].reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
      st.nextId[table] = Math.max(st.nextId[table] || 1, max + 1);
    }
  }

  /* ---------- routing (same paths as server/app.js) ---------- */
  async function request(path, opts) {
    const method = (opts && opts.method) || 'GET';
    const body = opts && opts.body ? JSON.parse(opts.body) : undefined;
    const url = new URL(path, 'http://local');
    const q = url.searchParams;
    const parts = url.pathname.split('/').filter(Boolean);
    const st = load();

    if (parts[0] !== 'api') bad('unknown path: ' + url.pathname);
    const resource = parts[1];

    let result;

    if (resource === 'health') {
      result = { ok: true };
    } else if (resource === 'tasks') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        const date = q.get('date');
        const from = q.get('from');
        const to = q.get('to');
        let rows;
        if (date) {
          if (!isValidDate(date)) bad('date must be YYYY-MM-DD');
          rows = st.tasks.filter((t) => t.date === date);
        } else if (from || to) {
          const f = from || '0000-01-01';
          const tEnd = to || '9999-12-31';
          if ((from && !isValidDate(from)) || (to && !isValidDate(to))) bad('from/to must be YYYY-MM-DD');
          rows = st.tasks.filter((t) => t.date >= f && t.date <= tEnd);
        } else {
          rows = [...st.tasks].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 500);
        }
        result = rows.map(taskRow);
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.title || !String(b.title).trim()) bad('title is required');
        if (!b.date || !isValidDate(b.date)) bad('date must be YYYY-MM-DD');
        if (b.priority && !['low', 'medium', 'high'].includes(b.priority)) bad('priority must be low, medium or high');
        if (b.time && !/^\d{2}:\d{2}$/.test(b.time)) bad('time must be HH:MM');
        if (b.repeat && !['none', 'daily', 'weekly'].includes(b.repeat)) bad('repeat must be none, daily or weekly');
        const row = {
          id: nextIdFor(st, 'tasks'), title: String(b.title).trim(), date: b.date,
          time: b.time || null, priority: b.priority || 'medium',
          category: b.category || 'General', notes: b.notes || '',
          done: 0, top3: b.top3 ? 1 : 0, repeat: b.repeat || 'none', created_at: nowStamp(),
        };
        st.tasks.push(row);
        result = taskRow(row);
      } else if (method === 'PUT' && id) {
        const cur = byId(st.tasks, id, 'task');
        const b = body || {};
        const next = {
          title: b.title !== undefined ? String(b.title).trim() : cur.title,
          date: b.date !== undefined ? b.date : cur.date,
          time: b.time !== undefined ? (b.time || null) : cur.time,
          priority: b.priority !== undefined ? b.priority : cur.priority,
          category: b.category !== undefined ? b.category : cur.category,
          notes: b.notes !== undefined ? b.notes : cur.notes,
          done: b.done !== undefined ? (b.done ? 1 : 0) : cur.done,
          top3: b.top3 !== undefined ? (b.top3 ? 1 : 0) : cur.top3,
          repeat: b.repeat !== undefined ? b.repeat : (cur.repeat || 'none'),
        };
        if (!next.title) bad('title is required');
        if (!isValidDate(next.date)) bad('date must be YYYY-MM-DD');
        if (!['low', 'medium', 'high'].includes(next.priority)) bad('priority must be low, medium or high');
        if (next.time && !/^\d{2}:\d{2}$/.test(next.time)) bad('time must be HH:MM');
        if (!['none', 'daily', 'weekly'].includes(next.repeat)) bad('repeat must be none, daily or weekly');
        Object.assign(cur, next);
        result = taskRow(cur);
      } else if (method === 'POST' && id && parts[3] === 'toggle') {
        const cur = byId(st.tasks, id, 'task');
        const wasDone = cur.done === 1;
        cur.done = 1 - cur.done;
        let nextTask = null;
        // Recurring task finished: create the next occurrence (daily = tomorrow,
        // weekly = same day next week). Only when ticking done, never when unticking.
        if (!wasDone && (cur.repeat === 'daily' || cur.repeat === 'weekly')) {
          const nextDate = addDays(cur.date, cur.repeat === 'daily' ? 1 : 7);
          if (!st.tasks.some((t) => t.title === cur.title && t.date === nextDate)) {
            const row = {
              id: nextIdFor(st, 'tasks'), title: cur.title, date: nextDate,
              time: cur.time, priority: cur.priority, category: cur.category,
              notes: cur.notes || '', done: 0, top3: 0, repeat: cur.repeat, created_at: nowStamp(),
            };
            st.tasks.push(row);
            nextTask = taskRow(row);
          }
        }
        result = { ...taskRow(cur), nextTask };
      } else if (method === 'DELETE' && id) {
        const i = st.tasks.findIndex((t) => t.id === Number(id));
        if (i < 0) notFound('task');
        st.tasks.splice(i, 1);
        result = { ok: true };
      } else {
        bad('unknown tasks request');
      }
    } else if (resource === 'brain-dump') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        result = [...st.brain_dump].sort((a, b) => (a.done - b.done) || (b.id - a.id))
          .map((r) => ({ id: r.id, text: r.text, done: r.done === 1, created_at: r.created_at }));
      } else if (method === 'POST' && !id) {
        const text = (body || {}).text;
        if (!text || !String(text).trim()) bad('text is required');
        const row = { id: nextIdFor(st, 'brain_dump'), text: String(text).trim(), done: 0, created_at: nowStamp() };
        st.brain_dump.push(row);
        result = { ...row, done: row.done === 1 };
      } else if (method === 'POST' && id && parts[3] === 'toggle') {
        const cur = byId(st.brain_dump, id, 'item');
        cur.done = 1 - cur.done;
        result = { ...cur, done: cur.done === 1 };
      } else if (method === 'POST' && id && parts[3] === 'convert') {
        const cur = byId(st.brain_dump, id, 'item');
        const date = (body || {}).date;
        if (!date || !isValidDate(date)) bad('date must be YYYY-MM-DD');
        const row = {
          id: nextIdFor(st, 'tasks'), title: cur.text, date, time: null,
          priority: 'medium', category: 'General', done: 0, top3: 0, notes: '', created_at: nowStamp(),
        };
        st.tasks.push(row);
        st.brain_dump = st.brain_dump.filter((d) => d.id !== cur.id);
        result = taskRow(row);
      } else if (method === 'DELETE' && id) {
        const i = st.brain_dump.findIndex((d) => d.id === Number(id));
        if (i < 0) notFound('item');
        st.brain_dump.splice(i, 1);
        result = { ok: true };
      } else {
        bad('unknown brain-dump request');
      }
    } else if (resource === 'dopamine') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        result = [...st.dopamine].sort((a, b) => a.id - b.id);
      } else if (method === 'POST' && !id) {
        const text = (body || {}).text;
        if (!text || !String(text).trim()) bad('text is required');
        const row = { id: nextIdFor(st, 'dopamine'), text: String(text).trim(), created_at: nowStamp() };
        st.dopamine.push(row);
        result = row;
      } else if (method === 'DELETE' && id) {
        const i = st.dopamine.findIndex((d) => d.id === Number(id));
        if (i < 0) notFound('item');
        st.dopamine.splice(i, 1);
        result = { ok: true };
      } else {
        bad('unknown dopamine request');
      }
    } else if (resource === 'habits') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        result = st.habits.map((h) => habitWithChecks(st, h, q.get('from'), q.get('to')));
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.name || !String(b.name).trim()) bad('name is required');
        const row = { id: nextIdFor(st, 'habits'), name: String(b.name).trim(), color: b.color || '#2e7d6b', created_at: nowStamp() };
        st.habits.push(row);
        result = habitWithChecks(st, row);
      } else if (method === 'PUT' && id) {
        const cur = byId(st.habits, id, 'habit');
        const b = body || {};
        const name = b.name !== undefined ? String(b.name).trim() : cur.name;
        if (!name) bad('name is required');
        cur.name = name;
        cur.color = b.color || cur.color;
        result = habitWithChecks(st, cur);
      } else if (method === 'DELETE' && id) {
        const i = st.habits.findIndex((h) => h.id === Number(id));
        if (i < 0) notFound('habit');
        st.habits.splice(i, 1);
        st.habit_checks = st.habit_checks.filter((c) => c.habit_id !== Number(id));
        result = { ok: true };
      } else if (method === 'POST' && id && parts[3] === 'check') {
        const cur = byId(st.habits, id, 'habit');
        const b = body || {};
        if (!b.date || !isValidDate(b.date)) bad('date must be YYYY-MM-DD');
        if (b.checked === false) {
          st.habit_checks = st.habit_checks.filter((c) => !(c.habit_id === cur.id && c.date === b.date));
        } else if (!st.habit_checks.some((c) => c.habit_id === cur.id && c.date === b.date)) {
          st.habit_checks.push({ habit_id: cur.id, date: b.date });
        }
        result = habitWithChecks(st, cur);
      } else {
        bad('unknown habits request');
      }
    } else if (resource === 'goals') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        const period = q.get('period');
        const pv = q.get('period_value');
        let rows = st.goals;
        if (period) {
          if (!['month', 'year'].includes(period)) bad('period must be month or year');
          rows = pv ? rows.filter((g) => g.period === period && g.period_value === pv) : rows.filter((g) => g.period === period);
        }
        result = rows;
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.title || !String(b.title).trim()) bad('title is required');
        if (!['month', 'year'].includes(b.period)) bad('period must be month or year');
        if (!b.period_value || (b.period === 'month' && !MONTH_RE.test(b.period_value)) || (b.period === 'year' && !/^\d{4}$/.test(b.period_value))) {
          bad('period_value must be YYYY-MM for month or YYYY for year');
        }
        const t = Number(b.target);
        if (!Number.isFinite(t) || t <= 0) bad('target must be a number above 0');
        const row = {
          id: nextIdFor(st, 'goals'), title: String(b.title).trim(), period: b.period,
          period_value: b.period_value, target: t, current: 0, unit: b.unit || '', created_at: nowStamp(),
        };
        st.goals.push(row);
        result = row;
      } else if (method === 'PUT' && id) {
        const cur = byId(st.goals, id, 'goal');
        const b = body || {};
        const next = {
          title: b.title !== undefined ? String(b.title).trim() : cur.title,
          target: b.target !== undefined ? Number(b.target) : cur.target,
          current: b.current !== undefined ? Number(b.current) : cur.current,
          unit: b.unit !== undefined ? b.unit : cur.unit,
        };
        if (!next.title) bad('title is required');
        if (!Number.isFinite(next.target) || next.target <= 0) bad('target must be a number above 0');
        if (!Number.isFinite(next.current) || next.current < 0) bad('current must be 0 or more');
        Object.assign(cur, next);
        result = cur;
      } else if (method === 'DELETE' && id) {
        const i = st.goals.findIndex((g) => g.id === Number(id));
        if (i < 0) notFound('goal');
        st.goals.splice(i, 1);
        result = { ok: true };
      } else {
        bad('unknown goals request');
      }
    } else if (resource === 'reviews') {
      const weekStart = parts[2];
      if (!isValidDate(weekStart)) bad('weekStart must be YYYY-MM-DD');
      if (method === 'GET') {
        const row = st.weekly_reviews.find((r) => r.week_start === weekStart);
        result = row || { week_start: weekStart, went_well: '', to_change: '' };
      } else if (method === 'PUT') {
        const b = body || {};
        let row = st.weekly_reviews.find((r) => r.week_start === weekStart);
        if (!row) {
          row = { week_start: weekStart, went_well: '', to_change: '', updated_at: nowStamp() };
          st.weekly_reviews.push(row);
        }
        row.went_well = b.went_well || '';
        row.to_change = b.to_change || '';
        row.updated_at = nowStamp();
        result = row;
      } else {
        bad('unknown reviews request');
      }
    } else if (resource === 'templates') {
      const id = parts[2];
      const findTemplate = (tid) => {
        const all = allTemplates(st);
        const t = all.find((x) => String(x.id) === String(tid));
        if (!t) notFound('template');
        return t;
      };
      if (method === 'GET' && !id) {
        result = allTemplates(st);
      } else if (method === 'GET' && id) {
        result = findTemplate(id);
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.name || !String(b.name).trim()) bad('name is required');
        if (!['daily', 'weekly'].includes(b.kind)) bad('kind must be daily or weekly');
        if (!Array.isArray(b.items)) bad('items must be an array');
        const row = {
          id: nextIdFor(st, 'templates'), name: String(b.name).trim(), kind: b.kind,
          description: b.description || '', items: b.items, builtin: 0,
        };
        st.templates.push(row);
        result = templateRow(row);
      } else if (method === 'PUT' && id) {
        const cur = st.templates.find((t) => t.id === Number(id));
        if (!cur) {
          if (ADHD_SEED.templates[Number(id) - 1]) forbidden('built-in templates cannot be changed');
          notFound('template');
        }
        const b = body || {};
        const next = {
          name: b.name !== undefined ? String(b.name).trim() : cur.name,
          kind: b.kind !== undefined ? b.kind : cur.kind,
          description: b.description !== undefined ? b.description : cur.description,
          items: b.items !== undefined ? b.items : cur.items,
        };
        if (!next.name) bad('name is required');
        if (!['daily', 'weekly'].includes(next.kind)) bad('kind must be daily or weekly');
        if (!Array.isArray(next.items)) bad('items must be an array');
        Object.assign(cur, next);
        result = templateRow(cur);
      } else if (method === 'DELETE' && id) {
        if (ADHD_SEED.templates[Number(id) - 1] && !st.templates.some((t) => t.id === Number(id))) {
          forbidden('built-in templates cannot be deleted');
        }
        const i = st.templates.findIndex((t) => t.id === Number(id));
        if (i < 0) notFound('template');
        st.templates.splice(i, 1);
        result = { ok: true };
      } else if (method === 'POST' && id && parts[3] === 'apply') {
        const t = findTemplate(id);
        const date = (body || {}).date;
        if (!date || !isValidDate(date)) bad('date must be YYYY-MM-DD');
        result = applyItems(st, t.items, date, t.kind);
      } else {
        bad('unknown templates request');
      }
    } else if (resource === 'categories') {
      const id = parts[2];
      if (method === 'GET' && !id) {
        result = [...st.categories].sort((a, b) => (a.name < b.name ? -1 : 1));
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.name || !String(b.name).trim()) bad('name is required');
        if (st.categories.some((c) => c.name === String(b.name).trim())) bad('a category with that name already exists');
        const row = { id: nextIdFor(st, 'categories'), name: String(b.name).trim(), color: b.color || '#6b7c93' };
        st.categories.push(row);
        result = row;
      } else if (method === 'DELETE' && id) {
        const i = st.categories.findIndex((c) => c.id === Number(id));
        if (i < 0) notFound('category');
        st.categories.splice(i, 1);
        result = { ok: true };
      } else {
        bad('unknown categories request');
      }
    } else if (resource === 'routines') {
      const id = parts[2];
      const routineRow = (r) => ({ id: r.id, name: r.name, items: r.items, created_at: r.created_at });
      if (method === 'GET' && !id) {
        result = st.routines.map(routineRow);
      } else if (method === 'POST' && !id) {
        const b = body || {};
        if (!b.name || !String(b.name).trim()) bad('name is required');
        if (!Array.isArray(b.items)) bad('items must be an array');
        const row = { id: nextIdFor(st, 'routines'), name: String(b.name).trim(), items: b.items, created_at: nowStamp() };
        st.routines.push(row);
        result = routineRow(row);
      } else if (method === 'PUT' && id) {
        const cur = byId(st.routines, id, 'routine');
        const b = body || {};
        const name = b.name !== undefined ? String(b.name).trim() : cur.name;
        const items = b.items !== undefined ? b.items : cur.items;
        if (!name) bad('name is required');
        if (!Array.isArray(items)) bad('items must be an array');
        cur.name = name;
        cur.items = items;
        result = routineRow(cur);
      } else if (method === 'DELETE' && id) {
        const i = st.routines.findIndex((r) => r.id === Number(id));
        if (i < 0) notFound('routine');
        st.routines.splice(i, 1);
        result = { ok: true };
      } else if (method === 'POST' && id && parts[3] === 'apply') {
        const cur = byId(st.routines, id, 'routine');
        const date = (body || {}).date;
        if (!date || !isValidDate(date)) bad('date must be YYYY-MM-DD');
        result = applyItems(st, cur.items, date, 'daily');
      } else {
        bad('unknown routines request');
      }
    } else if (resource === 'settings') {
      if (method === 'GET') {
        result = { ...st.settings };
      } else if (method === 'PUT') {
        const b = body || {};
        const allowed = ['theme', 'accent', 'accentCustom', 'fontSize', 'startOfWeek', 'showBrainDump', 'showDopamine', 'showHabits', 'lowEnergy', 'reminderOn', 'reminderTime', 'celebrations'];
        const invalid = [];
        for (const [key, value] of Object.entries(b)) {
          if (!allowed.includes(key)) { invalid.push(key); continue; }
          if (key === 'theme' && !['calm', 'focus', 'warm', 'dark'].includes(value)) { invalid.push(key); continue; }
          if (key === 'fontSize' && !['normal', 'large'].includes(value)) { invalid.push(key); continue; }
          if (key === 'startOfWeek' && !['mon', 'sun'].includes(value)) { invalid.push(key); continue; }
          if (key === 'accent' && !/^#[0-9a-fA-F]{6}$/.test(value)) { invalid.push(key); continue; }
          if (key === 'reminderTime' && !/^\d{2}:\d{2}$/.test(value)) { invalid.push(key); continue; }
          if (['showBrainDump', 'showDopamine', 'showHabits', 'lowEnergy', 'accentCustom', 'reminderOn', 'celebrations'].includes(key) && !['0', '1'].includes(String(value))) { invalid.push(key); continue; }
          st.settings[key] = String(value);
        }
        if (invalid.length) bad('invalid setting(s): ' + invalid.join(', '));
        result = { ...st.settings };
      } else {
        bad('unknown settings request');
      }
    } else if (resource === 'export') {
      if (method === 'GET') {
        result = exportData(st);
      } else {
        bad('unknown export request');
      }
    } else if (resource === 'import') {
      if (method === 'POST') {
        const data = body || {};
        if (data.app !== 'adhd-planner-app' || !Array.isArray(data.tasks)) bad('not a valid ADHD Planner export file');
        const counts = {};
        counts.tasks = importTable(st, 'tasks', data.tasks, ['id', 'title', 'date', 'time', 'priority', 'category', 'done', 'top3', 'notes', 'repeat', 'created_at'], (r) => r.id);
        counts.brain_dump = importTable(st, 'brain_dump', data.brain_dump, ['id', 'text', 'done', 'created_at'], (r) => r.id);
        counts.dopamine = importTable(st, 'dopamine', data.dopamine, ['id', 'text', 'created_at'], (r) => r.id);
        counts.habits = importTable(st, 'habits', data.habits, ['id', 'name', 'color', 'created_at'], (r) => r.id);
        counts.habit_checks = importTable(st, 'habit_checks', data.habit_checks, ['habit_id', 'date'], (r) => r.habit_id + '|' + r.date);
        counts.goals = importTable(st, 'goals', data.goals, ['id', 'title', 'period', 'period_value', 'target', 'current', 'unit', 'created_at'], (r) => r.id);
        counts.weekly_reviews = importTable(st, 'weekly_reviews', data.weekly_reviews, ['week_start', 'went_well', 'to_change', 'updated_at'], (r) => r.week_start);
        const tplRows = Array.isArray(data.templates) ? data.templates.map((r) => ({
          ...r, items: typeof r.items === 'string' ? JSON.parse(r.items || '[]') : (r.items || []),
        })) : [];
        counts.templates = importTable(st, 'templates', tplRows, ['id', 'name', 'kind', 'description', 'items', 'builtin'], (r) => r.id);
        counts.categories = importTable(st, 'categories', data.categories, ['id', 'name', 'color'], (r) => r.id);
        counts.routines = importTable(st, 'routines', data.routines, ['id', 'name', 'items', 'created_at'], (r) => r.id);
        // Settings live in an object (not a table), so merge the {key, value} rows directly.
        counts.settings = 0;
        if (Array.isArray(data.settings)) {
          for (const s of data.settings) {
            if (s && s.key !== undefined) { st.settings[s.key] = s.value; counts.settings += 1; }
          }
        }
        recomputeNextIds(st);
        result = { ok: true, imported: counts };
      } else {
        bad('unknown import request');
      }
    } else if (resource === 'stats') {
      const year = q.get('year');
      if (!year || !/^\d{4}$/.test(year)) bad('year must be YYYY');
      const months = [];
      for (let m = 1; m <= 12; m += 1) {
        const mm = String(m).padStart(2, '0');
        const from = `${year}-${mm}-01`;
        const to = `${year}-${mm}-31`;
        const inMonth = st.tasks.filter((t) => t.date >= from && t.date <= to);
        const habitChecks = st.habit_checks.filter((c) => c.date >= from && c.date <= to).length;
        months.push({
          month: `${year}-${mm}`,
          tasksTotal: inMonth.length,
          tasksDone: inMonth.filter((t) => t.done === 1).length,
          habitChecks,
        });
      }
      result = { year, months, habits: st.habits.map((h) => habitWithChecks(st, h, `${year}-01-01`, `${year}-12-31`)) };
    } else {
      bad('unknown api resource: ' + resource);
    }

    save(st);
    return result;
  }

  return { request };
})();
