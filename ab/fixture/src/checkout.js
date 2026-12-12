const { total } = require('./cart');
const { reserve, release } = require('./inventory');

// Reserves stock for every line, then builds a receipt. If any line fails, earlier reservations are released.
function checkout(cart) {
  const done = [];
  try {
    for (const line of cart.items) {
      reserve(line.id, line.qty);
      done.push(line);
    }
  } catch (e) {
    for (const line of done) release(line.id, line.qty);
    throw e;
  }
  const lines = cart.items.map(i => `${i.qty} x ${i.name}  $${(i.price * i.qty / 100).toFixed(2)}`);
  return { lines, total: '$' + (total(cart) / 100).toFixed(2), paid: false };
}

module.exports = { checkout };
