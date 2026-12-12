const test = require('node:test');
const assert = require('node:assert');
const { createCart, addItem, removeItem, total } = require('../src/cart');

test('adds and removes items', () => {
  const c = createCart();
  addItem(c, 'tea');
  addItem(c, 'mug');
  removeItem(c, 'tea');
  assert.deepStrictEqual(c.items.map(i => i.id), ['mug']);
});

test('total of single items', () => {
  const c = createCart();
  addItem(c, 'tea');
  addItem(c, 'honey');
  assert.strictEqual(total(c), 1249);
});

test('rejects unknown products', () => {
  assert.throws(() => addItem(createCart(), 'nope'));
});
