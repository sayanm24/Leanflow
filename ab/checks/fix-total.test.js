const test = require('node:test'); const assert = require('node:assert');
const { createCart, addItem, total } = require('../src/cart');
test('ab check: total counts quantity', () => {
  const c = createCart(); addItem(c, 'tea', 3); addItem(c, 'mug', 2); addItem(c, 'tea');
  assert.strictEqual(total(c), 450 * 4 + 1299 * 2);
});
