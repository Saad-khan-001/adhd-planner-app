'use strict';
/** SQLite database for the ADHD Planner app.
 *  One file, no login, no external service. Tables: tasks, brain_dump,
 *  dopamine (rewards), habits + habit_checks, goals, weekly_reviews,
 *  templates, categories, routines, settings. */

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DEFAULT_SETTINGS = {
  theme: 'calm',          // calm | focus | warm | dark
  accent: '#2e7d6b',      // custom accent colour (hex) — used only when accentCustom is '1'
  accentCustom: '0',      // '1' = the user picked their own accent; '0' = use the theme's own accent
  fontSize: 'normal',     // normal | large
  startOfWeek: 'mon',     // mon | sun
  showBrainDump: '1',
  showDopamine: '1',
  showHabits: '1',
  lowEnergy: '0',         // Low-Energy Day gentle mode on/off
  reminderOn: '0',        // daily reminder on/off ('1' = on)
  reminderTime: '09:00',  // daily reminder time (HH:MM, local time)
  celebrations: '1',      // confetti + kind message when Top 3 is done or a 7-day streak is reached
};

const DEFAULT_CATEGORIES = [
  { name: 'General', color: '#6b7c93' },
  { name: 'Health', color: '#2e9e6b' },
  { name: 'Study', color: '#4a6fa5' },
  { name: 'Work', color: '#8a6d3b' },
  { name: 'Home', color: '#7d5ba6' },
  { name: 'Family', color: '#c25e7a' },
  { name: 'Weekly Reset', color: '#178a7a' },
];

const DEFAULT_DOPAMINE = [
  'Listen to one favourite song',
  'Walk outside for 5 minutes',
  'Drink a glass of water',
  'Stretch for 2 minutes',
  'Draw or doodle for 5 minutes',
];

// Six built-in templates. items: {title, time, priority, category, top3, dayOffset}
// dayOffset is only used by weekly templates (0 = first day of the week).
const BUILTIN_TEMPLATES = [
  {
    name: 'ADHD Daily Focus',
    kind: 'daily',
    description: 'A calm, focused day: morning routine, Top 3, breaks and a gentle finish.',
    items: [
      { title: 'Drink water and eat breakfast', time: '08:00', priority: 'medium', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Brain dump — write everything on my mind', time: '08:30', priority: 'medium', category: 'General', top3: 0, dayOffset: 0 },
      { title: 'Top 3: pick the 3 most important tasks', time: '09:00', priority: 'high', category: 'General', top3: 0, dayOffset: 0 },
      { title: 'Work on Top 3 task 1 (25 minutes)', time: '09:15', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Dopamine break — 5 minute reward', time: '09:45', priority: 'low', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Work on Top 3 task 2 (25 minutes)', time: '10:00', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Lunch and rest', time: '13:00', priority: 'medium', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Work on Top 3 task 3 (25 minutes)', time: '14:00', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Tidy one small space (5 minutes)', time: '17:00', priority: 'low', category: 'Home', top3: 0, dayOffset: 0 },
      { title: 'Evening review: what went well today?', time: '20:00', priority: 'medium', category: 'General', top3: 0, dayOffset: 0 },
    ],
  },
  {
    name: 'Student Day',
    kind: 'daily',
    description: 'A school or study day: classes, homework in short blocks, and rest.',
    items: [
      { title: 'Pack bag and check timetable', time: '07:30', priority: 'medium', category: 'Study', top3: 0, dayOffset: 0 },
      { title: 'Classes / lectures', time: '08:00', priority: 'high', category: 'Study', top3: 0, dayOffset: 0 },
      { title: 'Homework block 1 (25 minutes)', time: '16:00', priority: 'high', category: 'Study', top3: 1, dayOffset: 0 },
      { title: 'Break — move your body', time: '16:30', priority: 'low', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Homework block 2 (25 minutes)', time: '16:45', priority: 'high', category: 'Study', top3: 1, dayOffset: 0 },
      { title: 'Revise notes for tomorrow', time: '18:00', priority: 'medium', category: 'Study', top3: 0, dayOffset: 0 },
      { title: 'Prepare bag for tomorrow', time: '20:30', priority: 'low', category: 'Home', top3: 0, dayOffset: 0 },
    ],
  },
  {
    name: 'Work Day',
    kind: 'daily',
    description: 'A work day: plan, focus blocks, meetings, and a clear finish.',
    items: [
      { title: 'Plan the day — pick Top 3', time: '08:30', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Check email and messages (15 minutes only)', time: '09:00', priority: 'medium', category: 'Work', top3: 0, dayOffset: 0 },
      { title: 'Focus block 1 — most important task', time: '09:30', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Focus block 2', time: '11:00', priority: 'high', category: 'Work', top3: 1, dayOffset: 0 },
      { title: 'Lunch break away from screen', time: '13:00', priority: 'medium', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Meetings and replies', time: '14:00', priority: 'medium', category: 'Work', top3: 0, dayOffset: 0 },
      { title: 'Wrap up: write tomorrow’s Top 3', time: '16:45', priority: 'medium', category: 'Work', top3: 0, dayOffset: 0 },
    ],
  },
  {
    name: 'Parent Day',
    kind: 'daily',
    description: 'A day with children: school runs, meals, play, and one small task for you.',
    items: [
      { title: 'Breakfast and school run', time: '07:30', priority: 'high', category: 'Family', top3: 0, dayOffset: 0 },
      { title: 'One household task (10 minutes)', time: '10:00', priority: 'medium', category: 'Home', top3: 0, dayOffset: 0 },
      { title: 'Lunch and quiet time', time: '12:30', priority: 'medium', category: 'Family', top3: 0, dayOffset: 0 },
      { title: 'School pick-up', time: '15:00', priority: 'high', category: 'Family', top3: 0, dayOffset: 0 },
      { title: 'Play or homework time with children', time: '16:00', priority: 'medium', category: 'Family', top3: 0, dayOffset: 0 },
      { title: 'Cook dinner together', time: '18:00', priority: 'medium', category: 'Home', top3: 0, dayOffset: 0 },
      { title: 'Bedtime routine', time: '20:00', priority: 'high', category: 'Family', top3: 0, dayOffset: 0 },
    ],
  },
  {
    name: 'Low-Energy Day',
    kind: 'daily',
    description: 'A gentle day for tired brains: only 3 small things, lots of rest, no guilt.',
    items: [
      { title: 'Drink water and eat something simple', time: '09:00', priority: 'medium', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'One small task — just 5 minutes', time: '10:00', priority: 'high', category: 'General', top3: 1, dayOffset: 0 },
      { title: 'Rest — it is okay to rest', time: '11:00', priority: 'low', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'One kind thing for yourself', time: '15:00', priority: 'medium', category: 'Health', top3: 0, dayOffset: 0 },
      { title: 'Early night — tomorrow is a new day', time: '20:00', priority: 'medium', category: 'General', top3: 0, dayOffset: 0 },
    ],
  },
  {
    name: 'Weekly Reset',
    kind: 'weekly',
    description: 'Start the week right: plan, tidy, review last week, and set one goal.',
    items: [
      { title: 'Review last week — what went well?', time: '09:00', priority: 'medium', category: 'Weekly Reset', top3: 0, dayOffset: 0 },
      { title: 'Pick Top 3 goals for this week', time: '09:30', priority: 'high', category: 'Weekly Reset', top3: 1, dayOffset: 0 },
      { title: 'Plan meals for the week', time: '10:00', priority: 'medium', category: 'Weekly Reset', top3: 0, dayOffset: 0 },
      { title: 'Tidy desk and workspace (15 minutes)', time: '10:30', priority: 'low', category: 'Weekly Reset', top3: 0, dayOffset: 0 },
      { title: 'Check calendar and appointments', time: '11:00', priority: 'medium', category: 'Weekly Reset', top3: 0, dayOffset: 0 },
      { title: 'Laundry and clothes for the week', time: '14:00', priority: 'low', category: 'Weekly Reset', top3: 0, dayOffset: 2 },
      { title: 'Mid-week check: how is the week going?', time: '18:00', priority: 'medium', category: 'Weekly Reset', top3: 0, dayOffset: 3 },
      { title: 'Sunday evening: plan next week', time: '19:00', priority: 'medium', category: 'Weekly Reset', top3: 0, dayOffset: 6 },
    ],
  },
];

function openDb(dbPath) {
  const file = dbPath || process.env.ADHD_DB_PATH || path.join(__dirname, '..', 'data', 'adhd-planner.db');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT,
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
      category TEXT NOT NULL DEFAULT 'General',
      done INTEGER NOT NULL DEFAULT 0,
      top3 INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      repeat TEXT NOT NULL DEFAULT 'none' CHECK (repeat IN ('none','daily','weekly')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS brain_dump (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS dopamine (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS habits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#2e7d6b',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS habit_checks (
      habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      PRIMARY KEY (habit_id, date)
    );
    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      period TEXT NOT NULL CHECK (period IN ('month','year')),
      period_value TEXT NOT NULL,
      target REAL NOT NULL DEFAULT 1,
      current REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS weekly_reviews (
      week_start TEXT PRIMARY KEY,
      went_well TEXT NOT NULL DEFAULT '',
      to_change TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('daily','weekly')),
      description TEXT NOT NULL DEFAULT '',
      items TEXT NOT NULL DEFAULT '[]',
      builtin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL DEFAULT '#6b7c93'
    );
    CREATE TABLE IF NOT EXISTS routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      items TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Migration for databases created before the 'repeat' column existed.
  const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
  if (!taskCols.includes('repeat')) {
    db.exec("ALTER TABLE tasks ADD COLUMN repeat TEXT NOT NULL DEFAULT 'none'");
  }

  // Seed settings.
  const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
  const setSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    setSetting.run(key, value);
  }

  // Seed categories.
  const addCategory = db.prepare('INSERT OR IGNORE INTO categories (name, color) VALUES (?, ?)');
  for (const c of DEFAULT_CATEGORIES) addCategory.run(c.name, c.color);

  // Seed dopamine menu.
  const dopamineCount = db.prepare('SELECT COUNT(*) AS n FROM dopamine').get().n;
  if (dopamineCount === 0) {
    const add = db.prepare('INSERT INTO dopamine (text) VALUES (?)');
    for (const t of DEFAULT_DOPAMINE) add.run(t);
  }

  // Seed built-in templates.
  const templateCount = db.prepare('SELECT COUNT(*) AS n FROM templates WHERE builtin = 1').get().n;
  if (templateCount === 0) {
    const add = db.prepare('INSERT INTO templates (name, kind, description, items, builtin) VALUES (?, ?, ?, ?, 1)');
    for (const t of BUILTIN_TEMPLATES) add.run(t.name, t.kind, t.description, JSON.stringify(t.items));
  }

  return db;
}

module.exports = { openDb, DEFAULT_SETTINGS, BUILTIN_TEMPLATES };
