'use strict';
/** Generate public/seed-data.js from server/db.js so the static (no-server)
 *  version of the app uses exactly the same seeds as the Node backend.
 *  Run: node scripts/generate-seed-data.js
 *  (after changing any seed in db.js, re-run this and commit the result.) */
const fs = require('fs');
const path = require('path');

const dbSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'db.js'), 'utf8');

function extractArrayLiteral(name) {
  const re = new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\n\\]);');
  const m = dbSrc.match(re);
  if (!m) throw new Error('could not find ' + name + ' in server/db.js');
  return Function('"use strict"; return (' + m[1] + ');')();
}

const { DEFAULT_SETTINGS, BUILTIN_TEMPLATES } = require('../server/db');

const seed = {
  settings: DEFAULT_SETTINGS,
  categories: extractArrayLiteral('DEFAULT_CATEGORIES'),
  dopamine: extractArrayLiteral('DEFAULT_DOPAMINE'),
  templates: BUILTIN_TEMPLATES,
};

const out = '// GENERATED from server/db.js — do not edit by hand.\n'
  + '// Run `node scripts/generate-seed-data.js` after changing any seed in db.js.\n'
  + 'const ADHD_SEED = ' + JSON.stringify(seed, null, 2) + ';\n';

fs.writeFileSync(path.join(__dirname, '..', 'public', 'seed-data.js'), out);
console.log('wrote public/seed-data.js (' + seed.templates.length + ' templates, '
  + seed.categories.length + ' categories, ' + seed.dopamine.length + ' rewards)');
