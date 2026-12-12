const { findProduct } = require('./products');

function createCart() {
  return { items: [] };
}

function addItem(cart, id, qty = 1) {
  const p = findProduct(id);
  if (!p) throw new Error('Unknown product ' + id);
  if (!Number.isInteger(qty) || qty < 1) throw new Error('Quantity must be a positive whole number');
  const line = cart.items.find(i => i.id === id);
  if (line) line.qty += qty;
  else cart.items.push({ id, name: p.name, qty, price: p.price });
  return cart;
}

function removeItem(cart, id) {
  cart.items = cart.items.filter(i => i.id !== id);
  return cart;
}

// Total in cents.
function total(cart) {
  return cart.items.reduce((sum, i) => sum + i.price, 0);
}

module.exports = { createCart, addItem, removeItem, total };
