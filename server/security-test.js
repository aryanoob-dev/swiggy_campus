/**
 * security-test.js
 * Regression checks for the API's security rules: headers, rate limits, locked-down
 * registration, input caps, no error leaks, unauthenticated access, order status rules
 * and the stock race. Boots the real app (index.js) on an ephemeral port.
 *
 * Usage: node security-test.js (part of npm test). Needs the seeded database.
 */

require('dotenv').config();
const assert = require('node:assert/strict');
const app = require('./index');
const db = require('./db');

async function run() {
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, path, { token, body, raw } = {}) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { ...(body || raw ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
  };
  const login = async (email) => (await call('POST', '/auth/login', { body: { email, password: 'password123' } })).body.token;
  const orderIds = [];
  let stockItemId = null;

  try {
    // Headers
    const health = await call('GET', '/health');
    assert.equal(health.headers.get('x-powered-by'), null, 'X-Powered-By must be hidden');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(health.headers.get('x-frame-options') || health.headers.get('content-security-policy'));

    // Registration is locked down
    const reg = (extra) => call('POST', '/auth/register', { body: { name: 'T', email: `sec_${Date.now()}_${Math.random()}@example.com`, password: 'longenough1', ...extra } });
    assert.equal((await reg({ role: 'restaurant' })).status, 403, 'No self-service restaurant accounts');
    assert.equal((await reg({ role: 'verifier' })).status, 403, 'No self-service verifier accounts');
    assert.equal((await reg({ password: '1234567' })).status, 400, 'Password needs 8+ characters');
    assert.equal((await reg({ password: 'x'.repeat(73) })).status, 400, 'Password is capped at 72');
    assert.equal((await reg({ name: 'n'.repeat(101) })).status, 400, 'Name is capped');
    assert.equal((await reg({ phone: 'abc' })).status, 400, 'Phone must look like a phone number');

    // No internal details leak
    const badJson = await call('POST', '/auth/login', { raw: '{bad json' });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error, 'Invalid JSON body');
    assert.equal((await call('POST', '/auth/login', { raw: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(200000) }) })).status, 413, 'Oversized bodies are rejected');

    // Hostile values must be a clean 400, never a 500
    const student0 = await login('student@campus.com');
    const owner0 = await login('owner5@campus.com');
    assert.equal((await call('GET', '/events?city=%00', { token: owner0 })).status, 400, 'NUL byte in the URL');
    assert.equal((await call('POST', '/auth/register', { raw: '{"name":"a\\u0000b","email":"nul@example.com","password":"longenough1"}' })).status, 400, 'NUL byte in the body');
    assert.equal((await call('PUT', '/sponsorship/sponsor-profile', { token: owner0, body: { budgetMin: 1, budgetMax: 99999999999, preferredCategories: [], preferredCities: [], objectives: [] } })).status, 400, 'Huge budget');
    assert.equal((await call('POST', '/events', { token: student0, body: { name: 'x', category: 'Tech', city: 'Pune', eventDate: '2030-01-01', expectedFootfall: 99999999999, fundingNeeded: 1 } })).status, 400, 'Huge footfall');
    assert.equal((await call('POST', '/proposals/1/counter', { token: owner0, body: { cashAmount: 99999999999 } })).status, 400, 'Huge counteroffer');

    // Unauthenticated access
    for (const p of ['/orders', '/restaurant/orders', '/events', '/proposals', '/agreements', '/notifications', '/verification/queue', '/colleges', '/sponsors', '/users/1/reviews', '/restaurant/analytics', '/organiser/analytics']) {
      assert.equal((await call('GET', p)).status, 401, `${p} needs a login`);
    }
    assert.equal((await call('GET', '/orders', { token: 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJpZCI6MSwicm9sZSI6ImN1c3RvbWVyIn0.' })).status, 401, 'alg=none tokens are rejected');
    const publicRest = (await call('GET', '/restaurants')).body[0];
    assert.equal('owner_id' in publicRest, false, 'Public restaurant list must not expose owner ids');

    // Role checks
    const student = await login('student@campus.com');
    const owner1 = await login('owner1@campus.com');
    assert.equal((await call('GET', '/restaurant/orders', { token: student })).status, 403, 'Customers cannot use restaurant routes');
    assert.equal((await call('GET', '/verification/queue', { token: owner1 })).status, 403, 'Restaurants cannot use the verifier queue');

    // Order input caps
    const restaurant = (await call('GET', '/restaurants/1')).body;
    const dish = restaurant.menu[0].items.find((i) => i.in_stock);
    const qty = Math.ceil(restaurant.min_order / dish.price) || 1;
    const order = (over = {}) => call('POST', '/orders', {
      token: student,
      body: { restaurantId: 1, items: [{ menuItemId: dish.id, quantity: qty }], deliveryPlace: 'Hostel B', phone: '9876543210', note: '', ...over },
    });
    assert.equal((await order({ note: 'n'.repeat(301) })).status, 400, 'Note is capped');
    assert.equal((await order({ deliveryPlace: 'p'.repeat(201) })).status, 400, 'Delivery place is capped');
    assert.equal((await order({ phone: 'call me' })).status, 400, 'Phone is validated');
    assert.equal((await order({ items: [{ menuItemId: dish.id, quantity: 21 }] })).status, 400, 'Quantity is capped');
    assert.equal((await order({ items: Array.from({ length: 51 }, () => ({ menuItemId: dish.id, quantity: 1 })) })).status, 400, 'Cart lines are capped');

    // Status transitions: no illegal jumps, only the owner of the restaurant
    const placed = await order();
    assert.equal(placed.status, 201);
    orderIds.push(placed.body.id);
    const patch = (id, status, token = owner1) => call('PATCH', `/restaurant/orders/${id}/status`, { token, body: { status } });
    assert.equal((await patch(placed.body.id, 'DELIVERED')).status, 400, 'PLACED -> DELIVERED is illegal');
    assert.equal((await patch(placed.body.id, 'PLACED')).status, 400, 'Cannot go back to PLACED');
    assert.equal((await patch(placed.body.id, 'ACCEPTED', await login('owner2@campus.com'))).status, 403, 'Another restaurant cannot touch it');
    assert.equal((await patch(placed.body.id, 'ACCEPTED')).status, 200);
    assert.equal((await patch(placed.body.id, 'PLACED')).status, 400, 'ACCEPTED -> PLACED is illegal');
    await db.query("UPDATE orders SET status = 'DELIVERED' WHERE id = $1", [placed.body.id]);
    for (const s of ['PLACED', 'ACCEPTED', 'PREPARING', 'DELIVERED']) {
      assert.equal((await patch(placed.body.id, s)).status, 400, `DELIVERED is final (tried ${s})`);
    }

    // Stock race: an owner's uncommitted "out of stock" change must be seen by a checkout that starts meanwhile
    stockItemId = dish.id;
    const owner = await db.pool.connect();
    await owner.query('BEGIN');
    await owner.query('UPDATE menu_items SET in_stock = FALSE WHERE id = $1', [dish.id]);
    const racing = order();
    await new Promise((r) => setTimeout(r, 300));
    await owner.query('COMMIT');
    owner.release();
    const raced = await racing;
    if (raced.status === 201) orderIds.push(raced.body.id); // only when the race bug is present; keeps cleanup complete
    assert.equal(raced.status, 400, 'Checkout must not sell a dish that just went out of stock');
    assert.match(raced.body.error, /out of stock/);

    // Rate limiting (last: it uses up this IP's budget). Unknown email so real accounts are untouched.
    const attempt = () => call('POST', '/auth/login', { body: { email: 'throttle-test@example.com', password: 'wrongpass1' } });
    for (let i = 0; i < 10; i++) assert.equal((await attempt()).status, 401);
    const blocked = await attempt();
    assert.equal(blocked.status, 429, 'The 11th failed login is throttled');
    assert.ok(blocked.headers.get('ratelimit') || blocked.headers.get('ratelimit-policy'), 'Rate limit headers are sent');
    assert.ok((await call('POST', '/auth/login', { body: { email: 'student@campus.com', password: 'password123' } })).body.token, 'Other accounts can still log in');
    for (let i = 0; i < 20; i++) await call('POST', '/auth/login', { body: { email: `spray${i}@example.com`, password: 'wrongpass1' } });
    assert.equal((await call('POST', '/auth/login', { body: { email: 'spray99@example.com', password: 'wrongpass1' } })).status, 429, 'Password spraying across many emails is throttled per IP');

    console.log('All security tests passed!');
  } finally {
    if (stockItemId) await db.query('UPDATE menu_items SET in_stock = TRUE WHERE id = $1', [stockItemId]);
    if (orderIds.length) {
      await db.query('DELETE FROM order_items WHERE order_id = ANY($1)', [orderIds]);
      await db.query('DELETE FROM orders WHERE id = ANY($1)', [orderIds]);
    }
    await db.pool.end();
    server.close();
  }
}

run().catch((err) => {
  console.error('Security test failed:', err);
  process.exit(1);
});
