/**
 * restaurants.js
 * Public restaurant browsing routes + owner restaurant management routes:
 * - GET   /api/restaurants?search=&cuisine=
 * - GET   /api/restaurants/:id
 * - PATCH /api/restaurant/menu/:itemId/stock  (owner only)
 * - PATCH /api/restaurant/open                (owner only)
 */

const express = require('express');
const db = require('./db');
const { requireAuth, requireRole } = require('./auth');

const publicRouter = express.Router();
const manageRouter = express.Router();

/**
 * GET /api/restaurants
 * Lists all restaurants, optionally filtered by ?search= (name or cuisine)
 * and/or ?cuisine= (single cuisine keyword).
 */
publicRouter.get('/', async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine.trim() : '';

    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(name ILIKE $${params.length} OR cuisine ILIKE $${params.length})`);
    }

    if (cuisine && cuisine.toLowerCase() !== 'all') {
      params.push(`%${cuisine}%`);
      conditions.push(`cuisine ILIKE $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT id, name, cuisine, location, image_url, rating, delivery_mins, min_order, is_open
      FROM restaurants
      ${whereClause}
      ORDER BY id ASC
    `;

    const result = await db.query(sql, params);
    return res.json(result.rows);
  } catch (err) {
    console.error('Error fetching restaurants:', err);
    return res.status(500).json({ error: 'Failed to load restaurants' });
  }
});

/**
 * GET /api/restaurants/:id
 * Returns a single restaurant along with its menu items grouped by category.
 */
publicRouter.get('/:id', async (req, res) => {
  try {
    const restaurantId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(restaurantId) || restaurantId <= 0) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }

    const restResult = await db.query(
      `SELECT id, name, cuisine, location, image_url, rating, delivery_mins, min_order, is_open
       FROM restaurants
       WHERE id = $1`,
      [restaurantId]
    );

    if (restResult.rows.length === 0) {
      return res.status(404).json({ error: 'Restaurant not found' });
    }

    const restaurant = restResult.rows[0];

    const itemsResult = await db.query(
      `SELECT id, restaurant_id, category, name, description, price, is_veg, image_url, in_stock
       FROM menu_items
       WHERE restaurant_id = $1
       ORDER BY id ASC`,
      [restaurantId]
    );

    // Group menu items by category while preserving category encounter order
    const categoryMap = new Map();
    for (const item of itemsResult.rows) {
      if (!categoryMap.has(item.category)) {
        categoryMap.set(item.category, []);
      }
      categoryMap.get(item.category).push(item);
    }

    const menu = Array.from(categoryMap.entries()).map(([category, items]) => ({
      category,
      items,
    }));

    return res.json({
      ...restaurant,
      menu,
    });
  } catch (err) {
    console.error('Error fetching restaurant details:', err);
    return res.status(500).json({ error: 'Failed to load restaurant menu' });
  }
});

// Owner management routes below require role = 'restaurant'
manageRouter.use(requireAuth, requireRole('restaurant'));

/**
 * Helper: find the restaurant owned by req.user.id.
 */
async function getOwnedRestaurant(ownerId) {
  const result = await db.query(
    'SELECT id, name, is_open FROM restaurants WHERE owner_id = $1 LIMIT 1',
    [ownerId]
  );
  return result.rows[0] || null;
}

/**
 * PATCH /api/restaurant/menu/:itemId/stock
 * Body: { inStock: true | false }
 * Toggles availability of a dish belonging to the logged-in owner's restaurant.
 */
manageRouter.patch('/menu/:itemId/stock', async (req, res) => {
  try {
    const itemId = Number.parseInt(req.params.itemId, 10);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return res.status(400).json({ error: 'Invalid menu item ID' });
    }

    if (typeof req.body.inStock !== 'boolean') {
      return res.status(400).json({ error: 'inStock must be true or false' });
    }

    const owned = await getOwnedRestaurant(req.user.id);
    if (!owned) {
      return res.status(404).json({ error: 'No restaurant linked to this owner account' });
    }

    const itemResult = await db.query(
      'SELECT id, restaurant_id FROM menu_items WHERE id = $1',
      [itemId]
    );
    if (itemResult.rows.length === 0) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    if (itemResult.rows[0].restaurant_id !== owned.id) {
      return res.status(403).json({ error: 'You do not own this menu item' });
    }

    const updated = await db.query(
      `UPDATE menu_items
       SET in_stock = $1
       WHERE id = $2
       RETURNING id, restaurant_id, category, name, description, price, is_veg, image_url, in_stock`,
      [req.body.inStock, itemId]
    );

    return res.json(updated.rows[0]);
  } catch (err) {
    console.error('Update stock error:', err);
    return res.status(500).json({ error: 'Failed to update menu item stock' });
  }
});

/**
 * PATCH /api/restaurant/open
 * Body: { isOpen: true | false }
 * Opens or closes the logged-in owner's restaurant.
 */
manageRouter.patch('/open', async (req, res) => {
  try {
    if (typeof req.body.isOpen !== 'boolean') {
      return res.status(400).json({ error: 'isOpen must be true or false' });
    }

    const owned = await getOwnedRestaurant(req.user.id);
    if (!owned) {
      return res.status(404).json({ error: 'No restaurant linked to this owner account' });
    }

    const updated = await db.query(
      `UPDATE restaurants
       SET is_open = $1
       WHERE id = $2
       RETURNING id, owner_id, name, cuisine, location, image_url, rating, delivery_mins, min_order, is_open`,
      [req.body.isOpen, owned.id]
    );

    return res.json(updated.rows[0]);
  } catch (err) {
    console.error('Update open status error:', err);
    return res.status(500).json({ error: 'Failed to update restaurant open status' });
  }
});

module.exports = {
  restaurantsRouter: publicRouter,
  restaurantManageRouter: manageRouter,
};
