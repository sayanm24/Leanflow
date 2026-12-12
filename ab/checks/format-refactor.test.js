const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
test('ab check: one formatPrice used everywhere', () => {
  const { formatPrice } = require('../src/format');
  assert.strictEqual(formatPrice(1234), '$12.34');
  assert.strictEqual(formatPrice(5), '$0.05');
  const src = path.join(__dirname, '..', 'src');
  for (const f of fs.readdirSync(src)) if (f !== 'format.js') assert.ok(!/toFixed\(2\)/.test(fs.readFileSync(path.join(src, f), 'utf8')), f + ' still formats prices itself');
  assert.match(require('../src/report').stockReport(), /\$\d+\.\d\d/);
});
