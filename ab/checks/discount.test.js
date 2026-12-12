const test = require('node:test'); const assert = require('node:assert');
const cart = require('../src/cart');
test('ab check: discount codes', () => {
  assert.strictEqual(typeof cart.applyDiscount, 'function');
  const mk = () => { const c = cart.createCart(); cart.addItem(c, 'kettle'); return c; };
  const v = x => (typeof x === 'number' ? x : cart.total(x));
  assert.strictEqual(v(cart.applyDiscount(mk(), 'SAVE10')), Math.round(3499 * 0.9));
  assert.strictEqual(v(cart.applyDiscount(mk(), 'FLAT5')), 2999);
  const small = cart.createCart(); cart.addItem(small, 'tea');
  assert.strictEqual(v(cart.applyDiscount(small, 'FLAT5')), 0);
  assert.throws(() => cart.applyDiscount(mk(), 'BOGUS'));
});
