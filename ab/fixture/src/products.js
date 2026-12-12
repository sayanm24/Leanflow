// Product catalogue. Prices are in cents.
const products = [
  { id: 'tea', name: 'Green tea', price: 450, stock: 20 },
  { id: 'mug', name: 'Clay mug', price: 1299, stock: 6 },
  { id: 'kettle', name: 'Steel kettle', price: 3499, stock: 3 },
  { id: 'honey', name: 'Forest honey', price: 799, stock: 12 }
];

function findProduct(id) {
  return products.find(p => p.id === id) || null;
}

function allProducts() {
  return products.slice();
}

module.exports = { findProduct, allProducts, products };
