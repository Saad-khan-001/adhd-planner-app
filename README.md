# ADHD Planner — Free Full-Stack Planning App

A free planner made for ADHD brains: **daily, weekly, monthly and yearly** planning, a **habit tracker**, **one-click templates**, and **full customisation**. No account, no sign-up, no payment, no tracking. Your data stays on your own server.

## 📱 Use It on Your Phone — Free Public Link

**https://saad-khan-001.github.io/adhd-planner-app/**

Just open the link on any phone — no install, no account, no payment. It is the same planner (daily, weekly, monthly, yearly, habits, templates, print), but it runs fully on your phone: your plans are saved on your own phone only (in the browser), and nothing is sent to any server.

- Your data stays on your phone. If you clear your browser data, your plans are gone — so use **Settings → Export my data** for a backup.
- The same backup file (JSON) also works in the full server version below, and the other way round.
- To run the full version with a shared database on a computer, see "How to Run" below.

## Features

### 📅 Daily Planner
- Add, edit, delete and tick off tasks with times, priorities and categories
- Time-blocking (each task can have a time)
- **Task notes** — every task can have a short note (shown under the title, editable)
- **Repeating tasks** — set a task to repeat Daily or Weekly; finishing one creates the next one automatically. See them all in Settings → Repeating Tasks, where you can stop any of them.
- **Top 3 Today** — star up to 3 tasks; the day is built around them
- **Brain Dump** — a quick-capture box for everything on your mind; turn any idea into a task with one click
- **Dopamine Menu** — a list of small rewards to pick after a focus block
- **Low-Energy Day mode** — a gentle day: fewer tasks, kind wording, rest is allowed
- Progress bar: "X of Y tasks done"
- **Undo delete** — after deleting a task, habit or goal, an Undo button appears for a few seconds to bring it back. If saving ever fails, a clear error message appears on screen instead of failing silently.

### 🎯 Focus Mode + Pomodoro Timer
- A **Focus** tab: pick one task and see only that task, big on screen
- **25-minute focus timer** and **5-minute break timer** (Start / Pause / Reset)
- Counts your completed focus sessions for the day
- A ▶ button on every task opens Focus mode with that task

### ⏰ Daily Reminder
- Settings → Daily Reminder: pick a time (e.g. 9:00 AM). When the app is open at that time, it shows a clear reminder ("Time to check your Top 3") and a browser notification, if you allowed notifications.
- Notification permission is only asked when you turn reminders on.
- **Honest limit:** reminders need the app open in your browser (or installed on your Home Screen). A web page cannot wake up a phone that is off or closed.

### 🎉 Celebrations
- When you finish all your Top 3 tasks, or reach a **7-day habit streak**, the app shows a small confetti burst and a kind message ("You finished your Top 3 — well done!").
- Turn celebrations off in Settings → Show / Hide Sections.

### 📲 Installable App (PWA)
- The app can be **installed on your phone's Home Screen** (browser menu → "Add to Home screen" / "Install app") and works **offline after the first visit** — the service worker caches all app files.
- No app store, no account, no payment.

### 🗓️ Weekly Planner
- Week view (Monday–Sunday, or Sunday start if you choose) with tasks on each day
- Quick-add a task to any day
- **Weekly Reset checklist** — plan, tidy, review
- **Week Review** — "What went well?" and "What will I change next week?" (saved per week)

### 📆 Monthly Planner
- Month calendar with tasks and habit marks on each day
- Month goals with a target number and progress bar

### 🏆 Yearly Planner
- 12-month overview: tasks done and habit checks per month (click a month to open it)
- Year goals with progress
- Habits for the whole year with streaks

### ✅ Habit Tracker
- Add habits with your own colour
- Tick each day you do it; streaks are counted automatically
- Week grid, month marks and yearly totals

### 🧩 Templates (one click)
Six built-in templates for different ADHD needs — applying one fills that day (or week) with ready tasks, and you can edit everything afterwards:
1. **ADHD Daily Focus** — morning routine, Top 3, focus blocks, dopamine breaks
2. **Student Day** — classes, homework in 25-minute blocks, rest
3. **Work Day** — plan, focus blocks, meetings, clear finish
4. **Parent Day** — school runs, meals, play, bedtime routine
5. **Low-Energy Day** — only 3 small things, lots of rest, no guilt
6. **Weekly Reset** — plan the week, tidy, review, set one goal

### 🧩 My Routines
Save your own routine (a list of tasks) and apply it to any day.

### 🎨 Fully Customisable
- 4 themes: Calm, Focus, Warm, Dark — each with its own accent colour, plus your own accent colour
- Add, edit and delete task categories (each with its own colour)
- Text size: Normal or Large
- Week starts on Monday or Sunday
- Show or hide sections: Brain Dump, Dopamine Menu, Today's Habits
- Low-Energy Day mode on/off
- Celebrations on/off, daily reminder time
- All settings are saved on the server and stay after restart

### 💾 Data — Export & Import
- All data is saved in a SQLite database through a real REST API
- **Export** (Settings → Export my data): downloads a JSON backup of everything
- **Import** (Settings → Import data): restores a JSON backup

### 🖨️ Print for Paper Use
Every planner view has a **Print button** (Daily, Weekly, Monthly, Yearly):
1. Open the view you want (Daily, Weekly, Monthly or Yearly)
2. Click **🖨 Print this day / week / month / year**
3. In the print dialog, choose your printer (or "Save as PDF")

What the printed page looks like:
- Clean black-and-white layout that uses little ink — no buttons, navigation or colours
- The title and date range at the top (e.g. "Daily Plan — Tuesday 2 December 2026")
- Tasks with **empty checkboxes** to tick by hand, habit check boxes, and **blank writing lines** for notes
- A4 pages; a day (or a week/month cell) is never cut in half across pages

## How to Run

You need **Node.js 18 or newer** and **npm**.

```bash
npm install
npm start
```

Then open **http://localhost:3000** in your browser. The app works on a phone browser too.

The database file is created automatically at `data/adhd-planner.db`. To use a different file, set `ADHD_DB_PATH` before starting:

```bash
ADHD_DB_PATH=/path/to/my-planner.db npm start
```

To run on a different port:

```bash
PORT=8080 npm start
```

## How to Use Each View

- **Daily** — plan today. Add tasks, star your Top 3, dump thoughts in the Brain Dump, pick a reward from the Dopamine Menu when you finish a focus block. Use the arrows to move between days.
- **Weekly** — see the whole week. Click a day column to add a quick task. Use the Weekly Reset template on Monday, and write the Week Review on Sunday.
- **Monthly** — the calendar shows every task and habit mark. Add month goals (e.g. "Read 4 books") and update progress as you go.
- **Yearly** — the big picture: all 12 months, year goals, and habit streaks for the year.
- **Habits** — add a habit, then tick each day you do it. Streaks grow one day at a time; missing one day is okay.
- **Templates** — pick a date, then "Apply this template". Everything it adds can be edited or deleted.
- **Settings** — themes, colours, text size, week start, show/hide sections, categories, export/import.

## API

All data goes through a REST API (JSON). Examples:

| Method | Endpoint | What it does |
|--------|----------|--------------|
| GET | `/api/tasks?date=2026-12-02` | Tasks for a day |
| GET | `/api/tasks?from=2026-12-01&to=2026-12-07` | Tasks in a range |
| POST | `/api/tasks` | Add a task |
| PUT | `/api/tasks/:id` | Edit a task |
| POST | `/api/tasks/:id/toggle` | Tick / untick a task |
| DELETE | `/api/tasks/:id` | Delete a task |
| GET/POST/DELETE | `/api/brain-dump` | Brain Dump items |
| POST | `/api/brain-dump/:id/convert` | Turn an idea into a task |
| GET/POST/DELETE | `/api/dopamine` | Dopamine Menu rewards |
| GET/POST/PUT/DELETE | `/api/habits` | Habits (with streaks) |
| POST | `/api/habits/:id/check` | Tick a habit for a date |
| GET/POST/PUT/DELETE | `/api/goals` | Month / year goals |
| GET/PUT | `/api/reviews/:weekStart` | Week review |
| GET/POST/PUT/DELETE | `/api/templates` | Templates |
| POST | `/api/templates/:id/apply` | Apply a template to a date |
| GET/POST/DELETE | `/api/categories` | Task categories |
| GET/POST/PUT/DELETE | `/api/routines` | Custom routines |
| POST | `/api/routines/:id/apply` | Apply a routine to a date |
| GET/PUT | `/api/settings` | Settings |
| GET | `/api/export` | Download all data (JSON) |
| POST | `/api/import` | Restore a JSON backup |
| GET | `/api/stats?year=2026` | Per-month totals for the year view |
| GET | `/api/health` | Server check |

## Tests

```bash
npm test
```

Runs the automated API tests (every endpoint) plus page-load and print-stylesheet checks. All tests must pass before a release.

## Project Layout

```
adhd-planner-app/
├── server.js            # entry point (npm start)
├── server/
│   ├── db.js            # SQLite schema + built-in templates + seeds
│   ├── app.js           # Express app + all REST routes
│   └── tests/
│       ├── api.test.js  # automated tests (node --test)
│       └── static-fallback.test.js  # no-server (localStorage) tests
├── scripts/
│   └── generate-seed-data.js  # regenerates public/seed-data.js from server/db.js
├── public/
│   ├── index.html       # all planner views
│   ├── styles.css       # themes + responsive + @media print
│   ├── app.js           # frontend logic (server API, or local storage when offline)
│   ├── local-store.js   # on-device storage: same API, saved in localStorage
│   └── seed-data.js     # built-in templates + seeds (generated from server/db.js)
├── data/                # SQLite database (created on first run)
├── README.md
└── LICENSE              # MIT
```

## Free for Everyone

This app is **free and open source (MIT licence)**. Use it, share it, change it. No account, no payment, no ads, no tracking, no data leaves your server.

## Privacy

No login, no cookies for tracking, no external requests. The frontend uses system fonts only. The only data stored is the planner data you enter yourself.
