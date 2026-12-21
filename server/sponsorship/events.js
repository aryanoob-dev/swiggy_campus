/**
 * sponsorship/events.js
 * College events: organiser create / edit / submit, evidence links, the restaurant
 * event marketplace (filters + match scores) and the event detail view.
 * Visibility: drafts and pending events are visible to their organiser and verifiers only.
 * Packages (up to 3 tiers per event, each with deliverable templates) also live here.
 */

const express = require('express');
const db = require('../db');
const config = require('../config/sponsorship');
const { requireAuth, requireRole } = require('../auth');
const { transition } = require('./status');
const { scoreMatch, fitsBudget, eventAsk } = require('./matching');
const { httpError, route, str, int, idParam, ownRestaurantId, parseTerms } = require('./util');

const router = express.Router();

// Every event read uses this shape. Dates come back as 'YYYY-MM-DD' strings (no timezone drift).
const EVENT_SELECT = `
  SELECT e.id, e.organiser_id, e.college_id, e.name, e.description, e.category, e.venue, e.city,
         to_char(e.event_date, 'YYYY-MM-DD') AS event_date, e.expected_footfall,
         e.verified_registrations, e.funding_needed, e.audience_notes, e.status, e.verifier_note,
         e.created_at, e.updated_at,
         c.name AS college_name, c.verification_status AS college_status,
         op.club_name, u.name AS organiser_name,
         (SELECT MIN(p.cash_amount) FROM sponsorship_packages p WHERE p.event_id = e.id) AS min_package_cash,
         (SELECT COUNT(*)::int FROM event_evidence ev WHERE ev.event_id = e.id) AS evidence_count,
         (SELECT ROUND(AVG(rv.rating), 1) FROM reviews rv WHERE rv.reviewee_id = e.organiser_id) AS organiser_rating_avg,
         (SELECT COUNT(*)::int FROM reviews rv WHERE rv.reviewee_id = e.organiser_id) AS organiser_rating_count
  FROM events e
  JOIN colleges c ON c.id = e.college_id
  JOIN users u ON u.id = e.organiser_id
  LEFT JOIN organiser_profiles op ON op.user_id = e.organiser_id`;

const SPONSOR_PROFILE_SELECT = `
  SELECT budget_min, budget_max, preferred_categories, preferred_cities, objectives
  FROM sponsor_profiles WHERE restaurant_id = $1`;

const today = () => new Date().toISOString().slice(0, 10);

/** Validates the full event form; returns clean values or throws 400. */
function parseEvent(body) {
  const values = {
    name: str(body.name, 150),
    description: str(body.description),
    category: str(body.category, 50),
    venue: str(body.venue, 200),
    city: str(body.city, 100),
    event_date: str(body.eventDate, 10),
    expected_footfall: int(body.expectedFootfall, 1),
    funding_needed: int(body.fundingNeeded, 1),
    audience_notes: str(body.audienceNotes),
  };
  if (!values.name) throw httpError(400, 'Event name is required');
  if (!config.EVENT_CATEGORIES.includes(values.category)) throw httpError(400, 'Choose a valid category');
  if (!values.city) throw httpError(400, 'City is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.event_date) || Number.isNaN(Date.parse(values.event_date))) {
    throw httpError(400, 'Event date is required (YYYY-MM-DD)');
  }
  if (values.event_date < today()) throw httpError(400, 'Event date cannot be in the past');
  if (!values.expected_footfall) throw httpError(400, 'Expected footfall must be a whole number above 0');
  if (!values.funding_needed) throw httpError(400, 'Funding needed must be a whole number of rupees above 0');
  return values;
}

/** Loads an event the caller may see, else 404. Owners and verifiers see every status. */
async function loadVisibleEvent(id, user) {
  const event = (await db.query(`${EVENT_SELECT} WHERE e.id = $1`, [id])).rows[0];
  if (!event) throw httpError(404, 'Event not found');
  const isOwner = event.organiser_id === user.id;
  if (!isOwner && user.role !== 'verifier' && !['VERIFIED', 'CLOSED'].includes(event.status)) {
    throw httpError(404, 'Event not found');
  }
  return { event, isOwner };
}

/** Loads the caller's own event, else 404 (other organisers' events are not revealed). */
async function loadOwnEvent(id, userId) {
  const event = (await db.query(`${EVENT_SELECT} WHERE e.id = $1 AND e.organiser_id = $2`, [id, userId])).rows[0];
  if (!event) throw httpError(404, 'Event not found');
  return event;
}

/** Adds { ask, fits_budget, match } to an event for a sponsor profile (or nulls without one). */
function withMatch(event, sponsor) {
  if (!sponsor) return { ...event, ask: eventAsk(event), fits_budget: null, match: null };
  return { ...event, ask: eventAsk(event), fits_budget: fitsBudget(event, sponsor), match: scoreMatch(event, sponsor) };
}

// POST /api/events — organiser creates a DRAFT event at their own college
router.post('/events', requireAuth, requireRole('customer'), route(async (req, res) => {
  const profile = (await db.query('SELECT college_id FROM organiser_profiles WHERE user_id = $1', [req.user.id])).rows[0];
  if (!profile) throw httpError(400, 'Set up your organiser profile first');
  const v = parseEvent(req.body);
  const result = await db.query(
    `INSERT INTO events (organiser_id, college_id, name, description, category, venue, city, event_date,
                         expected_footfall, funding_needed, audience_notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [req.user.id, profile.college_id, v.name, v.description || null, v.category, v.venue || null, v.city,
      v.event_date, v.expected_footfall, v.funding_needed, v.audience_notes || null]
  );
  return res.status(201).json(await loadOwnEvent(result.rows[0].id, req.user.id));
}));

// PUT /api/events/:id — edit own event while it is a DRAFT (incl. after a verifier rejection)
router.put('/events/:id', requireAuth, requireRole('customer'), route(async (req, res) => {
  const event = await loadOwnEvent(idParam(req.params.id), req.user.id);
  if (event.status !== 'DRAFT') throw httpError(400, 'Only draft events can be edited');
  const v = parseEvent(req.body);
  await db.query(
    `UPDATE events SET name = $1, description = $2, category = $3, venue = $4, city = $5, event_date = $6,
            expected_footfall = $7, funding_needed = $8, audience_notes = $9, updated_at = NOW()
     WHERE id = $10`,
    [v.name, v.description || null, v.category, v.venue || null, v.city, v.event_date,
      v.expected_footfall, v.funding_needed, v.audience_notes || null, event.id]
  );
  return res.json(await loadOwnEvent(event.id, req.user.id));
}));

// POST /api/events/:id/submit — DRAFT -> PENDING_VERIFICATION (needs at least one evidence item)
router.post('/events/:id/submit', requireAuth, requireRole('customer'), route(async (req, res) => {
  const event = await loadOwnEvent(idParam(req.params.id), req.user.id);
  transition('event', event.status, 'PENDING_VERIFICATION');
  if (event.evidence_count === 0) throw httpError(400, 'Add at least one piece of evidence before submitting');
  if (event.event_date < today()) throw httpError(400, 'Event date is in the past. Edit the date first.');
  await db.query(
    "UPDATE events SET status = 'PENDING_VERIFICATION', verifier_note = NULL, updated_at = NOW() WHERE id = $1",
    [event.id]
  );
  return res.json(await loadOwnEvent(event.id, req.user.id));
}));

// GET /api/events/mine — organiser's own events, newest first
router.get('/events/mine', requireAuth, requireRole('customer'), route(async (req, res) => {
  const result = await db.query(`${EVENT_SELECT} WHERE e.organiser_id = $1 ORDER BY e.created_at DESC`, [req.user.id]);
  return res.json(result.rows);
}));

/**
 * GET /api/events — restaurant event marketplace (VERIFIED, upcoming events only)
 * Query: category, city, dateFrom, dateTo, minFootfall, maxFunding, verifiedOnly, q,
 *        fitsBudget (default true), sort = match | date | funding, limit
 * Response: { needsProfile, events: [{ ...event, ask, fits_budget, match: { score, reasons } }] }
 */
router.get('/events', requireAuth, requireRole('restaurant'), route(async (req, res) => {
  const restaurantId = await ownRestaurantId(req.user.id);
  const sponsor = (await db.query(SPONSOR_PROFILE_SELECT, [restaurantId])).rows[0] || null;

  const where = ["e.status = 'VERIFIED'", 'e.event_date >= CURRENT_DATE'];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`)); // every ? is the same value
  };
  const q = req.query;
  if (q.category) add('e.category = ?', str(q.category, 50));
  if (q.city) add('LOWER(e.city) = LOWER(?)', str(q.city, 100));
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.dateFrom || '')) add('e.event_date >= ?', q.dateFrom);
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.dateTo || '')) add('e.event_date <= ?', q.dateTo);
  if (int(q.minFootfall, 1)) add('COALESCE(e.verified_registrations, e.expected_footfall) >= ?', int(q.minFootfall, 1));
  if (int(q.maxFunding, 1)) add('e.funding_needed <= ?', int(q.maxFunding, 1));
  if (q.verifiedOnly === 'true') where.push('e.verified_registrations IS NOT NULL');
  if (q.q) add("(e.name ILIKE '%' || ? || '%' OR c.name ILIKE '%' || ? || '%')", str(q.q, 100));

  // shortcut: filters/sorts the match score in JS over all upcoming verified events; move to SQL if this grows past a few thousand rows
  const rows = (await db.query(`${EVENT_SELECT} WHERE ${where.join(' AND ')}`, params)).rows;
  let events = rows.map((e) => withMatch(e, sponsor));
  if (sponsor && q.fitsBudget !== 'false') events = events.filter((e) => e.fits_budget);

  const sorters = {
    date: (a, b) => a.event_date.localeCompare(b.event_date),
    funding: (a, b) => a.ask - b.ask,
    match: (a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0) || a.event_date.localeCompare(b.event_date),
  };
  events.sort(sorters[q.sort] || sorters.match);
  const limit = int(q.limit, 1);
  return res.json({ needsProfile: !sponsor, events: limit ? events.slice(0, limit) : events });
}));

// GET /api/events/:id — detail; restaurants also get the match for their saved budget
router.get('/events/:id', requireAuth, route(async (req, res) => {
  const { event, isOwner } = await loadVisibleEvent(idParam(req.params.id), req.user);
  if (req.user.role === 'restaurant') {
    const restaurantId = await ownRestaurantId(req.user.id);
    const sponsor = (await db.query(SPONSOR_PROFILE_SELECT, [restaurantId])).rows[0] || null;
    return res.json({ ...withMatch(event, sponsor), is_owner: false });
  }
  return res.json({ ...event, is_owner: isOwner });
}));

// POST /api/events/:id/evidence — add an evidence link while DRAFT or PENDING_VERIFICATION
router.post('/events/:id/evidence', requireAuth, requireRole('customer'), route(async (req, res) => {
  const event = await loadOwnEvent(idParam(req.params.id), req.user.id);
  if (!['DRAFT', 'PENDING_VERIFICATION'].includes(event.status)) {
    throw httpError(400, 'Evidence can only be added before the event is verified');
  }
  const type = str(req.body.type, 30);
  const title = str(req.body.title, 150);
  const url = str(req.body.url, 1000);
  if (!config.EVIDENCE_TYPES[type]) throw httpError(400, 'Choose a valid evidence type');
  if (!/^https?:\/\/\S+$/i.test(url)) throw httpError(400, 'Evidence link must start with http:// or https://');
  const result = await db.query(
    `INSERT INTO event_evidence (event_id, type, title, url) VALUES ($1, $2, $3, $4)
     RETURNING id, event_id, type, title, url, review_status, reviewer_note, created_at`,
    [event.id, type, title || null, url]
  );
  return res.status(201).json(result.rows[0]);
}));

// GET /api/events/:id/evidence — owner and verifiers see everything; others see approved items only
router.get('/events/:id/evidence', requireAuth, route(async (req, res) => {
  const { event, isOwner } = await loadVisibleEvent(idParam(req.params.id), req.user);
  const onlyApproved = !isOwner && req.user.role !== 'verifier';
  const result = await db.query(
    `SELECT id, event_id, type, title, url, review_status, reviewer_note, created_at
     FROM event_evidence WHERE event_id = $1 ${onlyApproved ? "AND review_status = 'APPROVED'" : ''}
     ORDER BY created_at`,
    [event.id]
  );
  return res.json(result.rows);
}));

/* ---------- Sponsorship packages ---------- */

const PACKAGE_COLUMNS = 'id, event_id, name, cash_amount, inkind_description, inkind_value, description, deliverables';

/** Validates a package body: name + money terms + deliverables. */
function parsePackage(body) {
  const name = str(body.name, 80);
  if (!name) throw httpError(400, 'Package name is required');
  return { name, description: str(body.description) || null, ...parseTerms(body) };
}

/** Loads a package whose event belongs to this organiser and is still open for changes. */
async function loadOwnPackage(packageId, userId) {
  const pkg = (await db.query(
    `SELECT p.id, p.event_id, e.status FROM sponsorship_packages p JOIN events e ON e.id = p.event_id
     WHERE p.id = $1 AND e.organiser_id = $2`,
    [packageId, userId]
  )).rows[0];
  if (!pkg) throw httpError(404, 'Package not found');
  if (['CLOSED', 'CANCELLED'].includes(pkg.status)) throw httpError(400, 'This event is closed');
  return pkg;
}

// GET /api/events/:id/packages — anyone who can see the event
router.get('/events/:id/packages', requireAuth, route(async (req, res) => {
  const { event } = await loadVisibleEvent(idParam(req.params.id), req.user);
  const result = await db.query(
    `SELECT ${PACKAGE_COLUMNS} FROM sponsorship_packages WHERE event_id = $1 ORDER BY cash_amount, id`,
    [event.id]
  );
  return res.json(result.rows);
}));

// POST /api/events/:id/packages — organiser adds a tier (max per event in config)
router.post('/events/:id/packages', requireAuth, requireRole('customer'), route(async (req, res) => {
  const event = await loadOwnEvent(idParam(req.params.id), req.user.id);
  if (['CLOSED', 'CANCELLED'].includes(event.status)) throw httpError(400, 'This event is closed');
  const count = (await db.query('SELECT COUNT(*)::int AS n FROM sponsorship_packages WHERE event_id = $1', [event.id])).rows[0].n;
  if (count >= config.MAX_PACKAGES_PER_EVENT) {
    throw httpError(400, `An event can have at most ${config.MAX_PACKAGES_PER_EVENT} packages`);
  }
  const p = parsePackage(req.body);
  const result = await db.query(
    `INSERT INTO sponsorship_packages (event_id, name, cash_amount, inkind_description, inkind_value, description, deliverables)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${PACKAGE_COLUMNS}`,
    [event.id, p.name, p.cash_amount, p.inkind_description, p.inkind_value, p.description, JSON.stringify(p.deliverables)]
  );
  return res.status(201).json(result.rows[0]);
}));

// PUT /api/packages/:id — edit a tier. Proposals already sent keep their own snapshot of the terms.
router.put('/packages/:id', requireAuth, requireRole('customer'), route(async (req, res) => {
  const pkg = await loadOwnPackage(idParam(req.params.id), req.user.id);
  const p = parsePackage(req.body);
  const result = await db.query(
    `UPDATE sponsorship_packages SET name = $1, cash_amount = $2, inkind_description = $3, inkind_value = $4,
            description = $5, deliverables = $6
     WHERE id = $7 RETURNING ${PACKAGE_COLUMNS}`,
    [p.name, p.cash_amount, p.inkind_description, p.inkind_value, p.description, JSON.stringify(p.deliverables), pkg.id]
  );
  return res.json(result.rows[0]);
}));

// DELETE /api/packages/:id — proposals keep their offer history (package_id becomes NULL)
router.delete('/packages/:id', requireAuth, requireRole('customer'), route(async (req, res) => {
  const pkg = await loadOwnPackage(idParam(req.params.id), req.user.id);
  await db.query('DELETE FROM sponsorship_packages WHERE id = $1', [pkg.id]);
  return res.json({ ok: true });
}));

module.exports = { router, EVENT_SELECT, loadOwnEvent };
