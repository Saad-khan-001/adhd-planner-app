'use strict';
/** ADHD Planner — Express app factory.
 *  REST API for tasks, brain dump, dopamine menu, habits, goals,
 *  weekly reviews, templates, categories, routines, settings,
 *  export/import, and monthly stats. Serves the frontend from public/. */

const path = require('path');
const express = require('express');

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

// Local calendar date (YYYY-MM-DD) for a Date — never UTC. Streaks and
// "today" must follow the user's own clock, not UTC (in Pakistan, UTC+5,
// a habit ticked after midnight is still "today" locally but was counted
// as yesterday by toISOString()).
function localDateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function createApp(db) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  const sendErr = (res, status, msg) => res.status(status).json({ error: msg });

  /* ---------- helpers ---------- */
  const taskRow = (r) => ({
    id: r.id, title: r.title, date: r.date, time: r.time || '',
    priority: r.priority, category: r.category,
    done: r.done === 1, top3: r.top3 === 1, notes: r.notes || '',
    repeat: r.repeat || 'none',
    created_at: r.created_at,
  });

  // Applying a template twice must not double the tasks: skip a task whose
  // title already exists on that date. And never star more than 3 tasks on
  // one day as Top 3 (checks see rows inserted earlier in the same transaction).
  const taskExistsOn = (title, date) => db.prepare('SELECT 1 FROM tasks WHERE title = ? AND date = ?').get(title, date);
  const top3CountOn = (date) => db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE date = ? AND top3 = 1').get(date).n;

  const habitWithChecks = (h, from, to) => {
    const checks = db.prepare(
      'SELECT date FROM habit_checks WHERE habit_id = ? AND date >= ? AND date <= ? ORDER BY date'
    ).all(h.id, from || '0000-01-01', to || '9999-12-31').map((r) => r.date);
    const set = new Set(checks);
    // Streak: consecutive checked days ending today (or yesterday if today not yet checked).
    // Uses LOCAL dates: a habit ticked at 00:30 in Pakistan is "today", not yesterday (UTC).
    let streak = 0;
    const cursor = new Date();
    if (!set.has(localDateStr(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (set.has(localDateStr(cursor))) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return { id: h.id, name: h.name, color: h.color, checks, streak, total: checks.length };
  };

  /* ---------- health ---------- */
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  /* ---------- tasks ---------- */
  app.get('/api/tasks', (req, res) => {
    const { date, from, to } = req.query;
    let rows;
    if (date) {
      if (!isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
      rows = db.prepare('SELECT * FROM tasks WHERE date = ? ORDER BY time IS NULL, time, id').all(date);
    } else if (from || to) {
      const f = from || '0000-01-01';
      const t = to || '9999-12-31';
      if ((from && !isValidDate(from)) || (to && !isValidDate(to))) return sendErr(res, 400, 'from/to must be YYYY-MM-DD');
      rows = db.prepare('SELECT * FROM tasks WHERE date >= ? AND date <= ? ORDER BY date, time IS NULL, time, id').all(f, t);
    } else {
      rows = db.prepare('SELECT * FROM tasks ORDER BY date DESC, time IS NULL, time, id LIMIT 500').all();
    }
    res.json(rows.map(taskRow));
  });

  app.post('/api/tasks', (req, res) => {
    const { title, date, time, priority, category, notes, top3, repeat } = req.body || {};
    if (!title || !String(title).trim()) return sendErr(res, 400, 'title is required');
    if (!date || !isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    if (priority && !['low', 'medium', 'high'].includes(priority)) return sendErr(res, 400, 'priority must be low, medium or high');
    if (time && !/^\d{2}:\d{2}$/.test(time)) return sendErr(res, 400, 'time must be HH:MM');
    if (repeat && !['none', 'daily', 'weekly'].includes(repeat)) return sendErr(res, 400, 'repeat must be none, daily or weekly');
    const info = db.prepare(
      'INSERT INTO tasks (title, date, time, priority, category, notes, top3, repeat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(String(title).trim(), date, time || null, priority || 'medium', category || 'General', notes || '', top3 ? 1 : 0, repeat || 'none');
    res.status(201).json(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid)));
  });

  app.put('/api/tasks/:id', (req, res) => {
    const id = Number(req.params.id);
    const cur = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!cur) return sendErr(res, 404, 'task not found');
    const b = req.body || {};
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
    if (!next.title) return sendErr(res, 400, 'title is required');
    if (!isValidDate(next.date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    if (!['low', 'medium', 'high'].includes(next.priority)) return sendErr(res, 400, 'priority must be low, medium or high');
    if (next.time && !/^\d{2}:\d{2}$/.test(next.time)) return sendErr(res, 400, 'time must be HH:MM');
    if (!['none', 'daily', 'weekly'].includes(next.repeat)) return sendErr(res, 400, 'repeat must be none, daily or weekly');
    db.prepare('UPDATE tasks SET title=?, date=?, time=?, priority=?, category=?, notes=?, done=?, top3=?, repeat=? WHERE id=?')
      .run(next.title, next.date, next.time, next.priority, next.category, next.notes, next.done, next.top3, next.repeat, id);
    res.json(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id)));
  });

  app.post('/api/tasks/:id/toggle', (req, res) => {
    const id = Number(req.params.id);
    const cur = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    if (!cur) return sendErr(res, 404, 'task not found');
    const wasDone = cur.done === 1;
    db.prepare('UPDATE tasks SET done = 1 - done WHERE id = ?').run(id);
    const updated = taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
    // Recurring task finished: create the next occurrence (daily = tomorrow,
    // weekly = same day next week). Only when ticking done, never when unticking.
    let nextTask = null;
    if (!wasDone && (cur.repeat === 'daily' || cur.repeat === 'weekly')) {
      const nextDate = addDays(cur.date, cur.repeat === 'daily' ? 1 : 7);
      if (!taskExistsOn(cur.title, nextDate)) {
        const info = db.prepare(
          'INSERT INTO tasks (title, date, time, priority, category, notes, top3, repeat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(cur.title, nextDate, cur.time, cur.priority, cur.category, cur.notes || '', 0, cur.repeat);
        nextTask = taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
      }
    }
    res.json({ ...updated, nextTask });
  });

  app.delete('/api/tasks/:id', (req, res) => {
    const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'task not found');
    res.json({ ok: true });
  });

  /* ---------- brain dump ---------- */
  app.get('/api/brain-dump', (req, res) => {
    const rows = db.prepare('SELECT * FROM brain_dump ORDER BY done, id DESC').all();
    res.json(rows.map((r) => ({ id: r.id, text: r.text, done: r.done === 1, created_at: r.created_at })));
  });

  app.post('/api/brain-dump', (req, res) => {
    const text = (req.body || {}).text;
    if (!text || !String(text).trim()) return sendErr(res, 400, 'text is required');
    const info = db.prepare('INSERT INTO brain_dump (text) VALUES (?)').run(String(text).trim());
    res.status(201).json(db.prepare('SELECT * FROM brain_dump WHERE id = ?').get(info.lastInsertRowid));
  });

  app.post('/api/brain-dump/:id/toggle', (req, res) => {
    const cur = db.prepare('SELECT * FROM brain_dump WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'item not found');
    db.prepare('UPDATE brain_dump SET done = 1 - done WHERE id = ?').run(cur.id);
    res.json(db.prepare('SELECT * FROM brain_dump WHERE id = ?').get(cur.id));
  });

  app.post('/api/brain-dump/:id/convert', (req, res) => {
    const cur = db.prepare('SELECT * FROM brain_dump WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'item not found');
    const date = (req.body || {}).date;
    if (!date || !isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    const info = db.prepare('INSERT INTO tasks (title, date) VALUES (?, ?)').run(cur.text, date);
    db.prepare('DELETE FROM brain_dump WHERE id = ?').run(cur.id);
    res.status(201).json(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid)));
  });

  app.delete('/api/brain-dump/:id', (req, res) => {
    const info = db.prepare('DELETE FROM brain_dump WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'item not found');
    res.json({ ok: true });
  });

  /* ---------- dopamine menu ---------- */
  app.get('/api/dopamine', (req, res) => {
    res.json(db.prepare('SELECT * FROM dopamine ORDER BY id').all());
  });

  app.post('/api/dopamine', (req, res) => {
    const text = (req.body || {}).text;
    if (!text || !String(text).trim()) return sendErr(res, 400, 'text is required');
    const info = db.prepare('INSERT INTO dopamine (text) VALUES (?)').run(String(text).trim());
    res.status(201).json(db.prepare('SELECT * FROM dopamine WHERE id = ?').get(info.lastInsertRowid));
  });

  app.delete('/api/dopamine/:id', (req, res) => {
    const info = db.prepare('DELETE FROM dopamine WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'item not found');
    res.json({ ok: true });
  });

  /* ---------- habits ---------- */
  app.get('/api/habits', (req, res) => {
    const { from, to } = req.query;
    const rows = db.prepare('SELECT * FROM habits ORDER BY id').all();
    res.json(rows.map((h) => habitWithChecks(h, from, to)));
  });

  app.post('/api/habits', (req, res) => {
    const { name, color } = req.body || {};
    if (!name || !String(name).trim()) return sendErr(res, 400, 'name is required');
    const info = db.prepare('INSERT INTO habits (name, color) VALUES (?, ?)').run(String(name).trim(), color || '#2e7d6b');
    res.status(201).json(habitWithChecks(db.prepare('SELECT * FROM habits WHERE id = ?').get(info.lastInsertRowid)));
  });

  app.put('/api/habits/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM habits WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'habit not found');
    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim() : cur.name;
    if (!name) return sendErr(res, 400, 'name is required');
    db.prepare('UPDATE habits SET name = ?, color = ? WHERE id = ?').run(name, b.color || cur.color, cur.id);
    res.json(habitWithChecks(db.prepare('SELECT * FROM habits WHERE id = ?').get(cur.id)));
  });

  app.delete('/api/habits/:id', (req, res) => {
    const info = db.prepare('DELETE FROM habits WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'habit not found');
    res.json({ ok: true });
  });

  app.post('/api/habits/:id/check', (req, res) => {
    const id = Number(req.params.id);
    const cur = db.prepare('SELECT * FROM habits WHERE id = ?').get(id);
    if (!cur) return sendErr(res, 404, 'habit not found');
    const { date, checked } = req.body || {};
    if (!date || !isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    if (checked === false) {
      db.prepare('DELETE FROM habit_checks WHERE habit_id = ? AND date = ?').run(id, date);
    } else {
      db.prepare('INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)').run(id, date);
    }
    res.json(habitWithChecks(cur));
  });

  /* ---------- goals ---------- */
  app.get('/api/goals', (req, res) => {
    const { period, period_value } = req.query;
    let rows;
    if (period) {
      if (!['month', 'year'].includes(period)) return sendErr(res, 400, 'period must be month or year');
      rows = period_value
        ? db.prepare('SELECT * FROM goals WHERE period = ? AND period_value = ? ORDER BY id').all(period, period_value)
        : db.prepare('SELECT * FROM goals WHERE period = ? ORDER BY period_value DESC, id').all(period);
    } else {
      rows = db.prepare('SELECT * FROM goals ORDER BY period_value DESC, id').all();
    }
    res.json(rows);
  });

  app.post('/api/goals', (req, res) => {
    const { title, period, period_value, target, unit } = req.body || {};
    if (!title || !String(title).trim()) return sendErr(res, 400, 'title is required');
    if (!['month', 'year'].includes(period)) return sendErr(res, 400, 'period must be month or year');
    if (!period_value || (period === 'month' && !MONTH_RE.test(period_value)) || (period === 'year' && !/^\d{4}$/.test(period_value))) {
      return sendErr(res, 400, 'period_value must be YYYY-MM for month or YYYY for year');
    }
    const t = Number(target);
    if (!Number.isFinite(t) || t <= 0) return sendErr(res, 400, 'target must be a number above 0');
    const info = db.prepare('INSERT INTO goals (title, period, period_value, target, unit) VALUES (?, ?, ?, ?, ?)')
      .run(String(title).trim(), period, period_value, t, unit || '');
    res.status(201).json(db.prepare('SELECT * FROM goals WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/goals/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM goals WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'goal not found');
    const b = req.body || {};
    const next = {
      title: b.title !== undefined ? String(b.title).trim() : cur.title,
      target: b.target !== undefined ? Number(b.target) : cur.target,
      current: b.current !== undefined ? Number(b.current) : cur.current,
      unit: b.unit !== undefined ? b.unit : cur.unit,
    };
    if (!next.title) return sendErr(res, 400, 'title is required');
    if (!Number.isFinite(next.target) || next.target <= 0) return sendErr(res, 400, 'target must be a number above 0');
    if (!Number.isFinite(next.current) || next.current < 0) return sendErr(res, 400, 'current must be 0 or more');
    db.prepare('UPDATE goals SET title=?, target=?, current=?, unit=? WHERE id=?')
      .run(next.title, next.target, next.current, next.unit, cur.id);
    res.json(db.prepare('SELECT * FROM goals WHERE id = ?').get(cur.id));
  });

  app.delete('/api/goals/:id', (req, res) => {
    const info = db.prepare('DELETE FROM goals WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'goal not found');
    res.json({ ok: true });
  });

  /* ---------- weekly reviews ---------- */
  app.get('/api/reviews/:weekStart', (req, res) => {
    if (!isValidDate(req.params.weekStart)) return sendErr(res, 400, 'weekStart must be YYYY-MM-DD');
    const row = db.prepare('SELECT * FROM weekly_reviews WHERE week_start = ?').get(req.params.weekStart);
    res.json(row || { week_start: req.params.weekStart, went_well: '', to_change: '' });
  });

  app.put('/api/reviews/:weekStart', (req, res) => {
    if (!isValidDate(req.params.weekStart)) return sendErr(res, 400, 'weekStart must be YYYY-MM-DD');
    const b = req.body || {};
    db.prepare(`INSERT INTO weekly_reviews (week_start, went_well, to_change, updated_at)
      VALUES (?, ?, ?, datetime('now'))
      ON CONFLICT(week_start) DO UPDATE SET went_well=excluded.went_well, to_change=excluded.to_change, updated_at=datetime('now')`)
      .run(req.params.weekStart, b.went_well || '', b.to_change || '');
    res.json(db.prepare('SELECT * FROM weekly_reviews WHERE week_start = ?').get(req.params.weekStart));
  });

  /* ---------- templates ---------- */
  const templateRow = (r) => ({
    id: r.id, name: r.name, kind: r.kind, description: r.description,
    items: JSON.parse(r.items || '[]'), builtin: r.builtin === 1,
  });

  app.get('/api/templates', (req, res) => {
    res.json(db.prepare('SELECT * FROM templates ORDER BY builtin DESC, id').all().map(templateRow));
  });

  app.get('/api/templates/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM templates WHERE id = ?').get(Number(req.params.id));
    if (!row) return sendErr(res, 404, 'template not found');
    res.json(templateRow(row));
  });

  app.post('/api/templates', (req, res) => {
    const { name, kind, description, items } = req.body || {};
    if (!name || !String(name).trim()) return sendErr(res, 400, 'name is required');
    if (!['daily', 'weekly'].includes(kind)) return sendErr(res, 400, 'kind must be daily or weekly');
    if (!Array.isArray(items)) return sendErr(res, 400, 'items must be an array');
    const info = db.prepare('INSERT INTO templates (name, kind, description, items, builtin) VALUES (?, ?, ?, ?, 0)')
      .run(String(name).trim(), kind, description || '', JSON.stringify(items));
    res.status(201).json(templateRow(db.prepare('SELECT * FROM templates WHERE id = ?').get(info.lastInsertRowid)));
  });

  app.put('/api/templates/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM templates WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'template not found');
    if (cur.builtin === 1) return sendErr(res, 403, 'built-in templates cannot be changed');
    const b = req.body || {};
    const next = {
      name: b.name !== undefined ? String(b.name).trim() : cur.name,
      kind: b.kind !== undefined ? b.kind : cur.kind,
      description: b.description !== undefined ? b.description : cur.description,
      items: b.items !== undefined ? b.items : JSON.parse(cur.items || '[]'),
    };
    if (!next.name) return sendErr(res, 400, 'name is required');
    if (!['daily', 'weekly'].includes(next.kind)) return sendErr(res, 400, 'kind must be daily or weekly');
    if (!Array.isArray(next.items)) return sendErr(res, 400, 'items must be an array');
    db.prepare('UPDATE templates SET name=?, kind=?, description=?, items=? WHERE id=?')
      .run(next.name, next.kind, next.description, JSON.stringify(next.items), cur.id);
    res.json(templateRow(db.prepare('SELECT * FROM templates WHERE id = ?').get(cur.id)));
  });

  app.delete('/api/templates/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM templates WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'template not found');
    if (cur.builtin === 1) return sendErr(res, 403, 'built-in templates cannot be deleted');
    db.prepare('DELETE FROM templates WHERE id = ?').run(cur.id);
    res.json({ ok: true });
  });

  app.post('/api/templates/:id/apply', (req, res) => {
    const cur = db.prepare('SELECT * FROM templates WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'template not found');
    const date = (req.body || {}).date;
    if (!date || !isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    const items = JSON.parse(cur.items || '[]');
    const insert = db.prepare(
      'INSERT INTO tasks (title, date, time, priority, category, top3) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const created = [];
    let skipped = 0;
    // Weekly templates spread from the first day of the week containing the
    // chosen date (dayOffset 0 = first day of the week), so applying mid-week
    // still lands every task inside that week.
    const startOfWeek = (db.prepare("SELECT value FROM settings WHERE key = 'startOfWeek'").get() || {}).value || 'mon';
    const weekStart = cur.kind === 'weekly' ? weekStartOf(date, startOfWeek) : date;
    const run = db.transaction(() => {
      for (const it of items) {
        if (!it.title) continue;
        const d = cur.kind === 'weekly' ? addDays(weekStart, Number(it.dayOffset) || 0) : date;
        const title = String(it.title);
        if (taskExistsOn(title, d)) { skipped += 1; continue; }
        let top3 = it.top3 ? 1 : 0;
        if (top3 && top3CountOn(d) >= 3) top3 = 0;
        const info = insert.run(
          title, d, it.time || null,
          ['low', 'medium', 'high'].includes(it.priority) ? it.priority : 'medium',
          it.category || 'General', top3
        );
        created.push(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid)));
      }
    });
    run();
    res.status(201).json({ created: created.length, skipped, tasks: created });
  });

  /* ---------- categories ---------- */
  app.get('/api/categories', (req, res) => {
    res.json(db.prepare('SELECT * FROM categories ORDER BY name').all());
  });

  app.post('/api/categories', (req, res) => {
    const { name, color } = req.body || {};
    if (!name || !String(name).trim()) return sendErr(res, 400, 'name is required');
    try {
      const info = db.prepare('INSERT INTO categories (name, color) VALUES (?, ?)').run(String(name).trim(), color || '#6b7c93');
      res.status(201).json(db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid));
    } catch (e) {
      return sendErr(res, 400, 'a category with that name already exists');
    }
  });

  app.delete('/api/categories/:id', (req, res) => {
    const info = db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'category not found');
    res.json({ ok: true });
  });

  /* ---------- routines ---------- */
  const routineRow = (r) => ({ id: r.id, name: r.name, items: JSON.parse(r.items || '[]'), created_at: r.created_at });

  app.get('/api/routines', (req, res) => {
    res.json(db.prepare('SELECT * FROM routines ORDER BY id').all().map(routineRow));
  });

  app.post('/api/routines', (req, res) => {
    const { name, items } = req.body || {};
    if (!name || !String(name).trim()) return sendErr(res, 400, 'name is required');
    if (!Array.isArray(items)) return sendErr(res, 400, 'items must be an array');
    const info = db.prepare('INSERT INTO routines (name, items) VALUES (?, ?)').run(String(name).trim(), JSON.stringify(items));
    res.status(201).json(routineRow(db.prepare('SELECT * FROM routines WHERE id = ?').get(info.lastInsertRowid)));
  });

  app.put('/api/routines/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM routines WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'routine not found');
    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name).trim() : cur.name;
    const items = b.items !== undefined ? b.items : JSON.parse(cur.items || '[]');
    if (!name) return sendErr(res, 400, 'name is required');
    if (!Array.isArray(items)) return sendErr(res, 400, 'items must be an array');
    db.prepare('UPDATE routines SET name=?, items=? WHERE id=?').run(name, JSON.stringify(items), cur.id);
    res.json(routineRow(db.prepare('SELECT * FROM routines WHERE id = ?').get(cur.id)));
  });

  app.delete('/api/routines/:id', (req, res) => {
    const info = db.prepare('DELETE FROM routines WHERE id = ?').run(Number(req.params.id));
    if (info.changes === 0) return sendErr(res, 404, 'routine not found');
    res.json({ ok: true });
  });

  app.post('/api/routines/:id/apply', (req, res) => {
    const cur = db.prepare('SELECT * FROM routines WHERE id = ?').get(Number(req.params.id));
    if (!cur) return sendErr(res, 404, 'routine not found');
    const date = (req.body || {}).date;
    if (!date || !isValidDate(date)) return sendErr(res, 400, 'date must be YYYY-MM-DD');
    const items = JSON.parse(cur.items || '[]');
    const insert = db.prepare('INSERT INTO tasks (title, date, time, priority, category, top3) VALUES (?, ?, ?, ?, ?, ?)');
    const created = [];
    let skipped = 0;
    const run = db.transaction(() => {
      for (const it of items) {
        if (!it.title) continue;
        const title = String(it.title);
        if (taskExistsOn(title, date)) { skipped += 1; continue; }
        let top3 = it.top3 ? 1 : 0;
        if (top3 && top3CountOn(date) >= 3) top3 = 0;
        const info = insert.run(title, date, it.time || null,
          ['low', 'medium', 'high'].includes(it.priority) ? it.priority : 'medium',
          it.category || 'General', top3);
        created.push(taskRow(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid)));
      }
    });
    run();
    res.status(201).json({ created: created.length, skipped, tasks: created });
  });

  /* ---------- settings ---------- */
  app.get('/api/settings', (req, res) => {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    res.json(out);
  });

  app.put('/api/settings', (req, res) => {
    const b = req.body || {};
    const allowed = ['theme', 'accent', 'accentCustom', 'fontSize', 'startOfWeek', 'showBrainDump', 'showDopamine', 'showHabits', 'lowEnergy', 'reminderOn', 'reminderTime', 'celebrations'];
    const upsert = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
    const bad = [];
    for (const [key, value] of Object.entries(b)) {
      if (!allowed.includes(key)) { bad.push(key); continue; }
      if (key === 'theme' && !['calm', 'focus', 'warm', 'dark'].includes(value)) { bad.push(key); continue; }
      if (key === 'fontSize' && !['normal', 'large'].includes(value)) { bad.push(key); continue; }
      if (key === 'startOfWeek' && !['mon', 'sun'].includes(value)) { bad.push(key); continue; }
      if (key === 'accent' && !/^#[0-9a-fA-F]{6}$/.test(value)) { bad.push(key); continue; }
      if (key === 'reminderTime' && !/^\d{2}:\d{2}$/.test(value)) { bad.push(key); continue; }
      if (['showBrainDump', 'showDopamine', 'showHabits', 'lowEnergy', 'accentCustom', 'reminderOn', 'celebrations'].includes(key) && !['0', '1'].includes(String(value))) { bad.push(key); continue; }
      upsert.run(key, String(value));
    }
    if (bad.length) return sendErr(res, 400, 'invalid setting(s): ' + bad.join(', '));
    const rows = db.prepare('SELECT key, value FROM settings').all();
    const out = {};
    for (const r of rows) out[r.key] = r.value;
    res.json(out);
  });

  /* ---------- export / import ---------- */
  app.get('/api/export', (req, res) => {
    const data = {
      app: 'adhd-planner-app',
      version: 1,
      exported_at: new Date().toISOString(),
      tasks: db.prepare('SELECT * FROM tasks ORDER BY id').all(),
      brain_dump: db.prepare('SELECT * FROM brain_dump ORDER BY id').all(),
      dopamine: db.prepare('SELECT * FROM dopamine ORDER BY id').all(),
      habits: db.prepare('SELECT * FROM habits ORDER BY id').all(),
      habit_checks: db.prepare('SELECT * FROM habit_checks ORDER BY habit_id, date').all(),
      goals: db.prepare('SELECT * FROM goals ORDER BY id').all(),
      weekly_reviews: db.prepare('SELECT * FROM weekly_reviews ORDER BY week_start').all(),
      templates: db.prepare('SELECT * FROM templates WHERE builtin = 0 ORDER BY id').all(),
      categories: db.prepare('SELECT * FROM categories ORDER BY id').all(),
      routines: db.prepare('SELECT * FROM routines ORDER BY id').all(),
      settings: db.prepare('SELECT * FROM settings ORDER BY key').all(),
    };
    res.setHeader('Content-Disposition', 'attachment; filename="adhd-planner-export.json"');
    res.json(data);
  });

  app.post('/api/import', (req, res) => {
    const data = req.body || {};
    if (data.app !== 'adhd-planner-app' || !Array.isArray(data.tasks)) {
      return sendErr(res, 400, 'not a valid ADHD Planner export file');
    }
    const importTable = (table, rows, cols) => {
      if (!Array.isArray(rows)) return 0;
      const placeholders = cols.map(() => '?').join(',');
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`);
      let n = 0;
      for (const r of rows) {
        stmt.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
        n += 1;
      }
      return n;
    };
    const run = db.transaction(() => {
      const counts = {};
      counts.tasks = importTable('tasks', data.tasks, ['id', 'title', 'date', 'time', 'priority', 'category', 'done', 'top3', 'notes', 'repeat', 'created_at']);
      counts.brain_dump = importTable('brain_dump', data.brain_dump, ['id', 'text', 'done', 'created_at']);
      counts.dopamine = importTable('dopamine', data.dopamine, ['id', 'text', 'created_at']);
      counts.habits = importTable('habits', data.habits, ['id', 'name', 'color', 'created_at']);
      counts.habit_checks = importTable('habit_checks', data.habit_checks, ['habit_id', 'date']);
      counts.goals = importTable('goals', data.goals, ['id', 'title', 'period', 'period_value', 'target', 'current', 'unit', 'created_at']);
      counts.weekly_reviews = importTable('weekly_reviews', data.weekly_reviews, ['week_start', 'went_well', 'to_change', 'updated_at']);
      counts.templates = importTable('templates', data.templates, ['id', 'name', 'kind', 'description', 'items', 'builtin']);
      counts.categories = importTable('categories', data.categories, ['id', 'name', 'color']);
      counts.routines = importTable('routines', data.routines, ['id', 'name', 'items', 'created_at']);
      counts.settings = importTable('settings', data.settings, ['key', 'value']);
      return counts;
    });
    res.json({ ok: true, imported: run() });
  });

  /* ---------- stats (for year overview) ---------- */
  app.get('/api/stats', (req, res) => {
    const { year } = req.query;
    if (!year || !/^\d{4}$/.test(year)) return sendErr(res, 400, 'year must be YYYY');
    const months = [];
    for (let m = 1; m <= 12; m += 1) {
      const mm = String(m).padStart(2, '0');
      const from = `${year}-${mm}-01`;
      const to = `${year}-${mm}-31`;
      const tasks = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(done),0) AS done FROM tasks WHERE date >= ? AND date <= ?').get(from, to);
      const habits = db.prepare('SELECT COUNT(*) AS n FROM habit_checks WHERE date >= ? AND date <= ?').get(from, to);
      months.push({ month: `${year}-${mm}`, tasksTotal: tasks.total, tasksDone: tasks.done, habitChecks: habits.n });
    }
    const habits = db.prepare('SELECT * FROM habits ORDER BY id').all();
    const yearHabits = habits.map((h) => habitWithChecks(h, `${year}-01-01`, `${year}-12-31`));
    res.json({ year, months, habits: yearHabits });
  });

  // Frontend entry point.
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

  return app;
}

module.exports = { createApp, isValidDate, addDays };
