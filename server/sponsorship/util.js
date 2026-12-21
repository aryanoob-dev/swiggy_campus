/**
 * sponsorship/util.js
 * Small shared helpers for the sponsorship routers: input parsing, an async route
 * wrapper that turns thrown errors into { error } JSON, ownership lookups and
 * in-app notifications.
 */

const db = require('../db');
const { DELIVERABLE_TYPES } = require('../config/sponsorship');

/** Error with an HTTP status, thrown from handlers and helpers. */
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/** Wraps an async handler: err.status errors become { error } replies, anything else is a logged 500. */
function route(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      console.error(`${req.method} ${req.originalUrl} failed:`, err);
      return res.status(500).json({ error: 'Something went wrong. Please try again.' });
    }
  };
}

/** Trimmed string or '' (cut to max length). */
function str(value, max = 2000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Integer >= min, or null when missing / invalid. */
const MAX_INT = 2000000000;
function int(value, min = 0) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  // Database integers are 32-bit: anything larger would crash the query with a 500, so reject it as bad input.
  if (Number.isInteger(n) && n > MAX_INT) throw httpError(400, 'That number is too large');
  return Number.isInteger(n) && n >= min ? n : null;
}

/** Positive integer route param, else 404 (do not reveal whether bad ids exist). */
function idParam(value) {
  const id = int(value, 1);
  if (!id) throw httpError(404, 'Not found');
  return id;
}

/** Restaurant id owned by this user, else 403. */
async function ownRestaurantId(userId) {
  const result = await db.query('SELECT id FROM restaurants WHERE owner_id = $1 LIMIT 1', [userId]);
  if (!result.rows[0]) throw httpError(403, 'No restaurant is linked to this account');
  return result.rows[0].id;
}

/** Create an in-app notification. `q` may be a transaction client. */
function notify(q, userId, title, body, link) {
  return (q || db).query(
    'INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4)',
    [userId, title, body || null, link || null]
  );
}

/**
 * Validates a deliverables array (packages and offers share this shape):
 * [{ type, description, quantity, owner, due_date, evidence_required }]
 */
function parseDeliverables(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 20) throw httpError(400, 'Deliverables must be a list of up to 20 items');
  return list.map((d, i) => {
    const item = {
      type: str(d && d.type, 40),
      description: str(d && d.description, 500),
      quantity: d && d.quantity !== '' && d.quantity != null ? int(d.quantity, 1) : null,
      owner: d && d.owner === 'RESTAURANT' ? 'RESTAURANT' : 'ORGANISER',
      due_date: d && /^\d{4}-\d{2}-\d{2}$/.test(d.due_date || '') ? d.due_date : null,
      evidence_required: !(d && d.evidence_required === false),
    };
    if (!DELIVERABLE_TYPES[item.type]) throw httpError(400, `Deliverable ${i + 1}: choose a valid type`);
    if (!item.description) throw httpError(400, `Deliverable ${i + 1}: description is required`);
    if (d.quantity !== '' && d.quantity != null && item.quantity === null) {
      throw httpError(400, `Deliverable ${i + 1}: quantity must be a whole number above 0`);
    }
    return item;
  });
}

/** Validates offer / package money terms: { cashAmount, inkindDescription, inkindValue }. */
function parseTerms(body) {
  const cash = int(body.cashAmount, 0);
  const inkindValue = body.inkindValue === '' || body.inkindValue == null ? 0 : int(body.inkindValue, 0);
  if (cash === null) throw httpError(400, 'Cash amount must be whole rupees (0 or more)');
  if (inkindValue === null) throw httpError(400, 'In-kind value must be whole rupees (0 or more)');
  const inkindDescription = str(body.inkindDescription, 500);
  if (cash === 0 && !inkindDescription) throw httpError(400, 'Offer some cash or describe an in-kind contribution');
  return {
    cash_amount: cash,
    inkind_description: inkindDescription || null,
    inkind_value: inkindValue,
    deliverables: parseDeliverables(body.deliverables),
  };
}

/** Runs fn(client) inside BEGIN/COMMIT; rolls back and rethrows on any error. */
async function inTransaction(fn) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  httpError, route, str, int, idParam, ownRestaurantId, notify, parseDeliverables, parseTerms, inTransaction,
};
