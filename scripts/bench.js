#!/usr/bin/env node
// LEANFLOW benchmark from real Claude Code logs. Measured token counts, not estimates.
// Usage:
//   node scripts/bench.js                         # LEANFLOW on vs off (sessions in ~/.leanflow/sessions.log = on)
//   node scripts/bench.js --by version            # one column per LEANFLOW version (4.4.1+ logs the version)
//   node scripts/bench.js --split 2026-11-28,2026-12-04   # periods by date (e.g. install dates)
//   node scripts/bench.js --project eutopia --since 2026-11-16 --json
const { measure, table } = require('../hooks/bench.js');
const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const { root, res } = measure({
  root: opt('--dir'), since: opt('--since') ? Date.parse(opt('--since')) : 0, project: opt('--project'),
  splits: (opt('--split') || '').split(',').filter(Boolean).map(d => Date.parse(d)), by: opt('--by')
});
if (args.includes('--json')) { console.log(JSON.stringify(res, null, 2)); process.exit(0); }
const t = table(res);
if (!t) { console.log(`No Claude Code sessions found in ${root}.`); process.exit(0); }
console.log(`LEANFLOW bench — ${root}${opt('--project') ? ' (project: ' + opt('--project') + ')' : ''}\n`);
console.log(t);
console.log('\nNot a controlled test unless both groups did the same tasks. For a fair A/B, run node scripts/ab.js.');
