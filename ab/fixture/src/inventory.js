const { products } = require('./products');

function stockOf(id) {
  const p = products.find(x => x.id === id);
  if (!p) throw new Error('Unknown product ' + id);
  return p.stock;
}

function reserve(id, qty) {
  const p = products.find(x => x.id === id);
  if (!p) throw new Error('Unknown product ' + id);
  if (qty > p.stock) throw new Error('Not enough stock for ' + id);
  p.stock -= qty;
  return p.stock;
}

function release(id, qty) {
  const p = products.find(x => x.id === id);
  if (!p) throw new Error('Unknown product ' + id);
  p.stock += qty;
  return p.stock;
}

function lowStock(threshold = 5) {
  return products.filter(p => p.stock <= threshold).map(p => p.id);
}

module.exports = { stockOf, reserve, release, lowStock };
