/**
 * orders.js
 * Customer order routes (/api/orders) and Restaurant owner order routes (/api/restaurant/orders):
 * - Customer: POST /, GET /, GET /:id
 * - Owner:    GET /orders?status=, PATCH /orders/:id/status
 */

const express = require('express');
const db = require('./db');
const { requireAuth, requireRole } = require('./auth');

const customerRouter = express.Router();
const restaurantRouter = express.Router();

const DELIVERY_FEE = 20;
const PHONE_REGEX = /^\+?[0-9][0-9\s-]{7,13}$/;
const MAX_CART_LINES = 50;
const MAX_QTY_PER_ITEM = 20;
const MAX_PLACE_LENGTH = 200;
const MAX_NOTE_LENGTH = 300;

const ALLOWED_TRANSITIONS = {
  PLACED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['PREPARING'],
  PREPARING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
};

/**
 * Helper: attach order_items to a list of order rows cleanly.
 */
async function attachOrderItems(orders) {
  if (orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const itemsResult = await db.query(
    `SELECT id, order_id, menu_item_id, name, price_at_order, quantity
     FROM order_items
     WHERE order_id = ANY($1::int[])
     ORDER BY id ASC`,
    [orderIds]
  );

  const itemsByOrder = new Map();
  for (const item of itemsResult.rows) {
    if (!itemsByOrder.has(item.order_id)) {
      itemsByOrder.set(item.order_id, []);
    }
    itemsByOrder.get(item.order_id).push(item);
  }

  return orders.map((order) => ({
    ...order,
    items: itemsByOrder.get(order.id) || [],
  }));
}

// ---------------- CUSTOMER ROUTES ----------------
customerRouter.use(requireAuth, requireRole('customer'));

/**
 * POST /api/orders
 * Places an order after verifying stock, restaurant availability, min_order,
 * and computing item prices + total strictly on the server.
 */
customerRouter.post('/', async (req, res) => {
  const restaurantId = Number.parseInt(req.body.restaurantId, 10);
  const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
  const deliveryPlace =
    typeof req.body.deliveryPlace === 'string' ? req.body.deliveryPlace.trim() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';

  if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
    return res.status(400).json({ error: 'Valid restaurantId is required' });
  }
  if (rawItems.length === 0) {
    return res.status(400).json({ error: 'Cart cannot be empty' });
  }
  if (rawItems.length > MAX_CART_LINES) {
    return res.status(400).json({ error: `A cart can have at most ${MAX_CART_LINES} different items` });
  }
  if (!deliveryPlace || deliveryPlace.length > MAX_PLACE_LENGTH) {
    return res.status(400).json({ error: `Delivery place (hostel/block/room) is required, up to ${MAX_PLACE_LENGTH} characters` });
  }
  if (!PHONE_REGEX.test(phone)) {
    return res.status(400).json({ error: 'Valid contact phone number is required' });
  }
  if (note.length > MAX_NOTE_LENGTH) {
    return res.status(400).json({ error: `Note can be at most ${MAX_NOTE_LENGTH} characters` });
  }

  // Merge duplicate menuItemId entries and validate quantities
  const qtyByMenuItem = new Map();
  for (const entry of rawItems) {
    const menuItemId = Number.parseInt(entry.menuItemId, 10);
    const quantity = Number.parseInt(entry.quantity, 10);

    if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
      return res.status(400).json({ error: 'Invalid menuItemId in order items' });
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM) {
      return res.status(400).json({ error: `Item quantity must be between 1 and ${MAX_QTY_PER_ITEM}` });
    }

    qtyByMenuItem.set(menuItemId, (qtyByMenuItem.get(menuItemId) || 0) + quantity);
  }

  const menuItemIds = Array.from(qtyByMenuItem.keys());
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Check restaurant exists and is open
    const restResult = await client.query(
      'SELECT id, name, min_order, is_open FROM restaurants WHERE id = $1',
      [restaurantId]
    );
    if (restResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const restaurant = restResult.rows[0];
    if (!restaurant.is_open) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `${restaurant.name} is currently closed` });
    }

    // 2. Fetch authoritative prices and stock from menu_items
    const menuResult = await client.query(
      `SELECT id, restaurant_id, name, price, in_stock
       FROM menu_items
       WHERE id = ANY($1::int[])
       FOR SHARE`, // blocks an owner marking a dish out of stock mid-checkout, so the stock check below stays true until COMMIT
      [menuItemIds]
    );

    if (menuResult.rows.length !== menuItemIds.length) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'One or more menu items were not found' });
    }

    let itemSubtotal = 0;
    const verifiedItems = [];

    for (const dbItem of menuResult.rows) {
      if (dbItem.restaurant_id !== restaurantId) {
        await client.query('ROLLBACK');
        return res
          .status(400)
          .json({ error: `"${dbItem.name}" does not belong to ${restaurant.name}` });
      }
      if (!dbItem.in_stock) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: `"${dbItem.name}" is currently out of stock` });
      }

      const quantity = qtyByMenuItem.get(dbItem.id);
      itemSubtotal += dbItem.price * quantity;
      verifiedItems.push({
        menuItemId: dbItem.id,
        name: dbItem.name,
        priceAtOrder: dbItem.price,
        quantity,
      });
    }

    if (itemSubtotal < restaurant.min_order) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Minimum order for ${restaurant.name} is ₹${restaurant.min_order} (current item total: ₹${itemSubtotal})`,
      });
    }

    const total = itemSubtotal + DELIVERY_FEE;

    // 3. Insert order row
    const orderResult = await client.query(
      `INSERT INTO orders (user_id, restaurant_id, delivery_place, phone, note, total, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'PLACED')
       RETURNING id, user_id, restaurant_id, delivery_place, phone, note, total, status, created_at`,
      [req.user.id, restaurantId, deliveryPlace, phone, note || null, total]
    );
    const createdOrder = orderResult.rows[0];

    // 4. Insert order_items rows
    const insertedItems = [];
    for (const item of verifiedItems) {
      const itemResult = await client.query(
        `INSERT INTO order_items (order_id, menu_item_id, name, price_at_order, quantity)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, order_id, menu_item_id, name, price_at_order, quantity`,
        [createdOrder.id, item.menuItemId, item.name, item.priceAtOrder, item.quantity]
      );
      insertedItems.push(itemResult.rows[0]);
    }

    await client.query('COMMIT');

    return res.status(201).json({
      ...createdOrder,
      restaurant_name: restaurant.name,
      items: insertedItems,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Place order error:', err);
    return res.status(500).json({ error: 'Failed to place order' });
  } finally {
    client.release();
  }
});

/**
 * GET /api/orders
 * Lists all orders placed by the logged-in customer, newest first.
 */
customerRouter.get('/', async (req, res) => {
  try {
    const ordersResult = await db.query(
      `SELECT o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name,
              o.delivery_place, o.phone, o.note, o.total, o.status, o.created_at
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC, o.id DESC`,
      [req.user.id]
    );

    const ordersWithItems = await attachOrderItems(ordersResult.rows);
    return res.json(ordersWithItems);
  } catch (err) {
    console.error('Fetch customer orders error:', err);
    return res.status(500).json({ error: 'Failed to load orders' });
  }
});

/**
 * GET /api/orders/:id
 * Returns a single order with items and restaurant info (only if owned by req.user.id).
 */
customerRouter.get('/:id', async (req, res) => {
  try {
    const orderId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const orderResult = await db.query(
      `SELECT o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name,
              r.location AS restaurant_location, r.delivery_mins,
              o.delivery_place, o.phone, o.note, o.total, o.status, o.created_at
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.id = $1`,
      [orderId]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];
    if (order.user_id !== req.user.id) {
      return res.status(403).json({ error: 'You do not have permission to view this order' });
    }

    const [withItems] = await attachOrderItems([order]);
    return res.json(withItems);
  } catch (err) {
    console.error('Fetch single order error:', err);
    return res.status(500).json({ error: 'Failed to load order status' });
  }
});

// ---------------- RESTAURANT OWNER ROUTES ----------------
restaurantRouter.use(requireAuth, requireRole('restaurant'));

/**
 * Helper: look up the restaurant owned by req.user.id.
 */
async function findOwnerRestaurant(ownerId) {
  const result = await db.query(
    'SELECT id, name FROM restaurants WHERE owner_id = $1 LIMIT 1',
    [ownerId]
  );
  return result.rows[0] || null;
}

/**
 * GET /api/restaurant/orders?status=
 * Lists incoming and past orders for the logged-in owner's restaurant, newest first.
 */
restaurantRouter.get('/orders', async (req, res) => {
  try {
    const owned = await findOwnerRestaurant(req.user.id);
    if (!owned) {
      return res.status(404).json({ error: 'No restaurant linked to this owner account' });
    }

    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';

    const params = [owned.id];
    let statusCondition = '';
    if (statusFilter) {
      params.push(statusFilter);
      statusCondition = `AND o.status = $${params.length}`;
    }

    const ordersResult = await db.query(
      `SELECT o.id, o.user_id, o.restaurant_id, u.name AS customer_name,
              o.delivery_place, o.phone, o.note, o.total, o.status, o.created_at
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.restaurant_id = $1
       ${statusCondition}
       ORDER BY o.created_at DESC, o.id DESC`,
      params
    );

    const ordersWithItems = await attachOrderItems(ordersResult.rows);
    return res.json(ordersWithItems);
  } catch (err) {
    console.error('Fetch restaurant orders error:', err);
    return res.status(500).json({ error: 'Failed to load restaurant orders' });
  }
});

/**
 * PATCH /api/restaurant/orders/:id/status
 * Body: { status }
 * Enforces valid status transitions and prevents cross-restaurant updates.
 */
restaurantRouter.patch('/orders/:id/status', async (req, res) => {
  try {
    const orderId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const nextStatus =
      typeof req.body.status === 'string' ? req.body.status.trim().toUpperCase() : '';
    if (!nextStatus) {
      return res.status(400).json({ error: 'status is required' });
    }

    const owned = await findOwnerRestaurant(req.user.id);
    if (!owned) {
      return res.status(404).json({ error: 'No restaurant linked to this owner account' });
    }

    const orderResult = await db.query(
      'SELECT id, restaurant_id, status FROM orders WHERE id = $1',
      [orderId]
    );
    if (orderResult.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderResult.rows[0];
    if (order.restaurant_id !== owned.id) {
      return res.status(403).json({ error: 'You do not have permission to update this order' });
    }

    const validNext = ALLOWED_TRANSITIONS[order.status] || [];
    if (!validNext.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid status change' });
    }

    // Re-checks the old status inside the UPDATE so two simultaneous requests cannot both move the same order.
    const updated = await db.query(
      `UPDATE orders
       SET status = $1
       WHERE id = $2 AND status = $3
       RETURNING id, user_id, restaurant_id, delivery_place, phone, note, total, status, created_at`,
      [nextStatus, orderId, order.status]
    );
    if (updated.rows.length === 0) {
      return res.status(409).json({ error: 'The order changed in the meantime. Refresh and try again.' });
    }

    return res.json(updated.rows[0]);
  } catch (err) {
    console.error('Update order status error:', err);
    return res.status(500).json({ error: 'Failed to update order status' });
  }
});

module.exports = {
  ordersRouter: customerRouter,
  restaurantOrdersRouter: restaurantRouter,
};
