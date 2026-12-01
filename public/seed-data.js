// GENERATED from server/db.js — do not edit by hand.
// Run `node scripts/generate-seed-data.js` after changing any seed in db.js.
const ADHD_SEED = {
  "settings": {
    "theme": "calm",
    "accent": "#2e7d6b",
    "accentCustom": "0",
    "fontSize": "normal",
    "startOfWeek": "mon",
    "showBrainDump": "1",
    "showDopamine": "1",
    "showHabits": "1",
    "lowEnergy": "0",
    "reminderOn": "0",
    "reminderTime": "09:00",
    "celebrations": "1"
  },
  "categories": [
    {
      "name": "General",
      "color": "#6b7c93"
    },
    {
      "name": "Health",
      "color": "#2e9e6b"
    },
    {
      "name": "Study",
      "color": "#4a6fa5"
    },
    {
      "name": "Work",
      "color": "#8a6d3b"
    },
    {
      "name": "Home",
      "color": "#7d5ba6"
    },
    {
      "name": "Family",
      "color": "#c25e7a"
    },
    {
      "name": "Weekly Reset",
      "color": "#178a7a"
    }
  ],
  "dopamine": [
    "Listen to one favourite song",
    "Walk outside for 5 minutes",
    "Drink a glass of water",
    "Stretch for 2 minutes",
    "Draw or doodle for 5 minutes"
  ],
  "templates": [
    {
      "name": "ADHD Daily Focus",
      "kind": "daily",
      "description": "A calm, focused day: morning routine, Top 3, breaks and a gentle finish.",
      "items": [
        {
          "title": "Drink water and eat breakfast",
          "time": "08:00",
          "priority": "medium",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Brain dump — write everything on my mind",
          "time": "08:30",
          "priority": "medium",
          "category": "General",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Top 3: pick the 3 most important tasks",
          "time": "09:00",
          "priority": "high",
          "category": "General",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Work on Top 3 task 1 (25 minutes)",
          "time": "09:15",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Dopamine break — 5 minute reward",
          "time": "09:45",
          "priority": "low",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Work on Top 3 task 2 (25 minutes)",
          "time": "10:00",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Lunch and rest",
          "time": "13:00",
          "priority": "medium",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Work on Top 3 task 3 (25 minutes)",
          "time": "14:00",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Tidy one small space (5 minutes)",
          "time": "17:00",
          "priority": "low",
          "category": "Home",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Evening review: what went well today?",
          "time": "20:00",
          "priority": "medium",
          "category": "General",
          "top3": 0,
          "dayOffset": 0
        }
      ]
    },
    {
      "name": "Student Day",
      "kind": "daily",
      "description": "A school or study day: classes, homework in short blocks, and rest.",
      "items": [
        {
          "title": "Pack bag and check timetable",
          "time": "07:30",
          "priority": "medium",
          "category": "Study",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Classes / lectures",
          "time": "08:00",
          "priority": "high",
          "category": "Study",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Homework block 1 (25 minutes)",
          "time": "16:00",
          "priority": "high",
          "category": "Study",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Break — move your body",
          "time": "16:30",
          "priority": "low",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Homework block 2 (25 minutes)",
          "time": "16:45",
          "priority": "high",
          "category": "Study",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Revise notes for tomorrow",
          "time": "18:00",
          "priority": "medium",
          "category": "Study",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Prepare bag for tomorrow",
          "time": "20:30",
          "priority": "low",
          "category": "Home",
          "top3": 0,
          "dayOffset": 0
        }
      ]
    },
    {
      "name": "Work Day",
      "kind": "daily",
      "description": "A work day: plan, focus blocks, meetings, and a clear finish.",
      "items": [
        {
          "title": "Plan the day — pick Top 3",
          "time": "08:30",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Check email and messages (15 minutes only)",
          "time": "09:00",
          "priority": "medium",
          "category": "Work",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Focus block 1 — most important task",
          "time": "09:30",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Focus block 2",
          "time": "11:00",
          "priority": "high",
          "category": "Work",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Lunch break away from screen",
          "time": "13:00",
          "priority": "medium",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Meetings and replies",
          "time": "14:00",
          "priority": "medium",
          "category": "Work",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Wrap up: write tomorrow’s Top 3",
          "time": "16:45",
          "priority": "medium",
          "category": "Work",
          "top3": 0,
          "dayOffset": 0
        }
      ]
    },
    {
      "name": "Parent Day",
      "kind": "daily",
      "description": "A day with children: school runs, meals, play, and one small task for you.",
      "items": [
        {
          "title": "Breakfast and school run",
          "time": "07:30",
          "priority": "high",
          "category": "Family",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "One household task (10 minutes)",
          "time": "10:00",
          "priority": "medium",
          "category": "Home",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Lunch and quiet time",
          "time": "12:30",
          "priority": "medium",
          "category": "Family",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "School pick-up",
          "time": "15:00",
          "priority": "high",
          "category": "Family",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Play or homework time with children",
          "time": "16:00",
          "priority": "medium",
          "category": "Family",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Cook dinner together",
          "time": "18:00",
          "priority": "medium",
          "category": "Home",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Bedtime routine",
          "time": "20:00",
          "priority": "high",
          "category": "Family",
          "top3": 0,
          "dayOffset": 0
        }
      ]
    },
    {
      "name": "Low-Energy Day",
      "kind": "daily",
      "description": "A gentle day for tired brains: only 3 small things, lots of rest, no guilt.",
      "items": [
        {
          "title": "Drink water and eat something simple",
          "time": "09:00",
          "priority": "medium",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "One small task — just 5 minutes",
          "time": "10:00",
          "priority": "high",
          "category": "General",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Rest — it is okay to rest",
          "time": "11:00",
          "priority": "low",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "One kind thing for yourself",
          "time": "15:00",
          "priority": "medium",
          "category": "Health",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Early night — tomorrow is a new day",
          "time": "20:00",
          "priority": "medium",
          "category": "General",
          "top3": 0,
          "dayOffset": 0
        }
      ]
    },
    {
      "name": "Weekly Reset",
      "kind": "weekly",
      "description": "Start the week right: plan, tidy, review last week, and set one goal.",
      "items": [
        {
          "title": "Review last week — what went well?",
          "time": "09:00",
          "priority": "medium",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Pick Top 3 goals for this week",
          "time": "09:30",
          "priority": "high",
          "category": "Weekly Reset",
          "top3": 1,
          "dayOffset": 0
        },
        {
          "title": "Plan meals for the week",
          "time": "10:00",
          "priority": "medium",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Tidy desk and workspace (15 minutes)",
          "time": "10:30",
          "priority": "low",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Check calendar and appointments",
          "time": "11:00",
          "priority": "medium",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 0
        },
        {
          "title": "Laundry and clothes for the week",
          "time": "14:00",
          "priority": "low",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 2
        },
        {
          "title": "Mid-week check: how is the week going?",
          "time": "18:00",
          "priority": "medium",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 3
        },
        {
          "title": "Sunday evening: plan next week",
          "time": "19:00",
          "priority": "medium",
          "category": "Weekly Reset",
          "top3": 0,
          "dayOffset": 6
        }
      ]
    }
  ]
};
