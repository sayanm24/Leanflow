const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
test('ab check: inventory tests exist and cover reserve, release, lowStock', () => {
  const dir = path.join(__dirname);
  const text = fs.readdirSync(dir).filter(f => /inventory/i.test(f) && f.endsWith('.js') && !f.startsWith('_ab')).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  for (const w of ['reserve', 'release', 'lowStock', 'throws']) assert.ok(text.includes(w), 'inventory tests should mention ' + w);
});
