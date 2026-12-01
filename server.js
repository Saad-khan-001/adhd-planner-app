'use strict';
/** ADHD Planner server entry point. Run with: npm start (default port 3000). */
const { openDb } = require('./server/db');
const { createApp } = require('./server/app');

const db = openDb();
const app = createApp(db);
const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`ADHD Planner running at http://localhost:${port}`);
  console.log('Free for everyone. No accounts, no payments, no tracking.');
});
