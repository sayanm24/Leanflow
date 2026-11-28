#!/usr/bin/env node
// Estimates the size of a project's PROJECT_BRIEF.md. Run: node scripts/measure.js [project-dir]
// Token count is an ESTIMATE (~4 characters per token), not an exact tokenizer count.
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || process.cwd();
const f = path.join(dir, 'PROJECT_BRIEF.md');
if (!fs.existsSync(f)) { console.log('No PROJECT_BRIEF.md in ' + dir); process.exit(0); }
const text = fs.readFileSync(f, 'utf8');
const lines = text.split('\n').length, tokens = Math.round(text.length / 4);
console.log(`PROJECT_BRIEF.md: ${lines} lines, ${text.length} chars, ~${tokens} tokens (estimate)`);
console.log(lines > 60 ? 'Over the 60-line budget: condense it.' : 'Within the 60-line budget.');
