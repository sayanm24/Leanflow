const { allProducts } = require('./products');

// Stock value report: one line per product plus the total value of all stock.
function stockReport() {
  const rows = allProducts().map(p => `${p.name}: ${p.stock} in stock, worth $${(p.price * p.stock / 100).toFixed(2)}`);
  const value = allProducts().reduce((s, p) => s + p.price * p.stock, 0);
  rows.push('Total stock value: $' + (value / 100).toFixed(2));
  return rows.join('\n');
}

module.exports = { stockReport };
