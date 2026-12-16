import { createHash } from 'node:crypto';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateOrder(body) {
  const requestId = body?.requestId;
  if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) {
    throw new RequestError(400, 'An order request ID is required.');
  }
  const customer = body.customer;
  const name = typeof customer?.name === 'string' ? customer.name.trim() : '';
  const email = typeof customer?.email === 'string' ? customer.email.trim() : '';
  const address = typeof customer?.address === 'string' ? customer.address.trim() : '';
  if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      address.length < 10 || address.length > 500) {
    throw new RequestError(400, 'Enter a valid name, email, and complete shipping address.');
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 25) {
    throw new RequestError(400, 'Add between 1 and 25 different objects to your bag.');
  }

  const productIds = new Set();
  const items = body.items.map(item => {
    const id = item?.id;
    const quantity = item?.quantity;
    if (!Number.isInteger(id) || id < 1 || id > 4294967295 || productIds.has(id) ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw new RequestError(400, 'Each object must have a unique ID and a quantity between 1 and 10.');
    }
    productIds.add(id);
    return { id, quantity };
  }).sort((a, b) => a.id - b.id);
  const expectedTotalCents = body.expectedTotalCents;
  if (!Number.isSafeInteger(expectedTotalCents) || expectedTotalCents < 0 || expectedTotalCents > 4294967295) {
    throw new RequestError(400, 'The bag total is required.');
  }

  const order = { name, email, address, items, expectedTotalCents };
  const hash = createHash('sha256').update(JSON.stringify(order)).digest('hex');
  return { ...order, hash, requestId: requestId.toLowerCase() };
}

export async function placeOrder(pool, body) {
  const order = validateOrder(body);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    let orderId;
    try {
      const [insert] = await connection.execute(
        'INSERT INTO orders (request_id, request_hash, customer_name, email, shipping_address) VALUES (?, ?, ?, ?, ?)',
        [order.requestId, order.hash, order.name, order.email, order.address]
      );
      orderId = String(insert.insertId);
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      await connection.rollback();
      const [[existing]] = await connection.execute(
        'SELECT id, request_hash, total_cents FROM orders WHERE request_id = ?', [order.requestId]
      );
      if (existing?.request_hash !== order.hash) {
        throw new RequestError(409, 'This request ID was already used for a different order.');
      }
      return { orderId: String(existing.id), totalCents: existing.total_cents, repeated: true };
    }

    let subtotal = 0;
    for (const { id, quantity } of order.items) {
      const [[product]] = await connection.execute(
        'SELECT name, price_cents, stock FROM products WHERE id = ? AND active = TRUE FOR UPDATE', [id]
      );
      if (!product || quantity > product.stock) {
        throw new RequestError(409, 'An object in your bag is no longer available in that quantity. Refresh the collection and update your bag.');
      }
      subtotal += product.price_cents * quantity;
      await connection.execute(
        'INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price_cents) VALUES (?, ?, ?, ?, ?)',
        [orderId, id, product.name, quantity, product.price_cents]
      );
      await connection.execute('UPDATE products SET stock = stock - ? WHERE id = ?', [quantity, id]);
    }

    const shipping = subtotal > 10000 ? 0 : 700;
    const total = subtotal + shipping;
    if (total !== order.expectedTotalCents) {
      throw new RequestError(409, 'Prices have changed. Refresh the collection and review your bag before placing your order.');
    }
    await connection.execute(
      'UPDATE orders SET subtotal_cents = ?, shipping_cents = ?, total_cents = ? WHERE id = ?',
      [subtotal, shipping, total, orderId]
    );
    await connection.commit();
    return { orderId, totalCents: total, repeated: false };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
