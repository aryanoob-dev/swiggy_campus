/**
 * sponsorship/proposals.js
 * Proposals and negotiation. Every action (propose, counter, accept, reject, withdraw)
 * APPENDS an offer_versions row; past versions are never updated or deleted.
 * Rules: only the party who did NOT send the current offer may accept / reject / counter;
 * the sender may withdraw. Accepting creates the agreement (confirmed in Phase D).
 * Expiry is applied lazily whenever proposals are read or acted on.
 */

const express = require('express');
const db = require('../db');
const config = require('../config/sponsorship');
const { requireAuth, requireRole } = require('../auth');
const { transition, lifecycleStage } = require('./status');
const { EVENT_SELECT } = require('./events');
const { httpError, route, str, idParam, ownRestaurantId, notify, parseTerms, inTransaction } = require('./util');

const router = express.Router();
const OPEN = ['PROPOSAL_SENT', 'NEGOTIATION'];
const EXPIRY = `NOW() + INTERVAL '${Number(config.PROPOSAL_EXPIRY_DAYS)} days'`;

const PROPOSAL_SELECT = `
  SELECT p.id, p.event_id, p.restaurant_id, p.package_id, p.initiated_by, p.status, p.current_offer_id,
         p.expires_at, p.created_at, p.updated_at,
         e.organiser_id, e.name AS event_name, to_char(e.event_date, 'YYYY-MM-DD') AS event_date,
         op.club_name, r.name AS restaurant_name, r.owner_id AS restaurant_owner_id, pk.name AS package_name,
         o.cash_amount AS current_cash, o.inkind_value AS current_inkind_value,
         o.sender_role AS current_sender_role, o.version_no AS current_version,
         a.id AS agreement_id, a.status AS agreement_status
  FROM proposals p
  JOIN events e ON e.id = p.event_id
  JOIN restaurants r ON r.id = p.restaurant_id
  LEFT JOIN organiser_profiles op ON op.user_id = e.organiser_id
  LEFT JOIN sponsorship_packages pk ON pk.id = p.package_id
  LEFT JOIN offer_versions o ON o.id = p.current_offer_id
  LEFT JOIN agreements a ON a.proposal_id = p.id`;

// shortcut: expires every overdue proposal on each read; move to a scheduled job if proposals grow large
const expireDue = (q) =>
  q.query(`UPDATE proposals SET status = 'EXPIRED', updated_at = NOW()
           WHERE status IN ('PROPOSAL_SENT','NEGOTIATION') AND expires_at < NOW()`);

const roleOf = (p, user) =>
  p.organiser_id === user.id ? 'ORGANISER' : p.restaurant_owner_id === user.id ? 'RESTAURANT' : null;

/** Adds the caller's role, allowed actions and the single lifecycle stage. */
function summarize(p, role) {
  const open = OPEN.includes(p.status);
  const theirTurn = open && p.current_sender_role !== role;
  const can = { accept: theirTurn, reject: theirTurn, counter: theirTurn, withdraw: open && p.current_sender_role === role };
  const agreement = p.agreement_id ? { status: p.agreement_status } : null;
  const { organiser_id, restaurant_owner_id, ...rest } = p;
  return { ...rest, my_role: role, can, needs_action: theirTurn, stage: lifecycleStage({ proposal: p, agreement }) };
}

/** Full proposal thread for one of its two parties, else 404. */
async function loadDetail(id, user) {
  await expireDue(db);
  const p = (await db.query(`${PROPOSAL_SELECT} WHERE p.id = $1`, [id])).rows[0];
  const role = p && roleOf(p, user);
  if (!role) throw httpError(404, 'Proposal not found');

  const [offers, event, restaurant, pkg] = await Promise.all([
    db.query('SELECT * FROM offer_versions WHERE proposal_id = $1 ORDER BY version_no', [id]),
    db.query(`${EVENT_SELECT} WHERE e.id = $1`, [p.event_id]),
    db.query(
      `SELECT r.id, r.name, r.cuisine, r.location, sp.budget_min, sp.budget_max
       FROM restaurants r LEFT JOIN sponsor_profiles sp ON sp.restaurant_id = r.id WHERE r.id = $1`,
      [p.restaurant_id]
    ),
    p.package_id ? db.query('SELECT * FROM sponsorship_packages WHERE id = $1', [p.package_id]) : { rows: [] },
  ]);
  return {
    ...summarize(p, role),
    offers: offers.rows,
    current_offer: offers.rows.find((o) => o.id === p.current_offer_id),
    event: event.rows[0],
    restaurant: restaurant.rows[0],
    package: pkg.rows[0] || null,
  };
}

/** Appends an offer version and returns its id. */
async function appendOffer(client, proposalId, senderRole, senderId, terms, action, message) {
  const result = await client.query(
    `INSERT INTO offer_versions (proposal_id, version_no, sender_role, sender_id, cash_amount, inkind_description,
                                 inkind_value, deliverables, message, action)
     VALUES ($1, (SELECT COALESCE(MAX(version_no), 0) + 1 FROM offer_versions WHERE proposal_id = $1),
             $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [proposalId, senderRole, senderId, terms.cash_amount, terms.inkind_description, terms.inkind_value,
      JSON.stringify(terms.deliverables), message || null, action]
  );
  return result.rows[0].id;
}

/**
 * POST /api/proposals — organiser sends one of their packages to a restaurant
 * Body: { eventId, restaurantId, packageId, message }
 */
router.post('/proposals', requireAuth, requireRole('customer'), route(async (req, res) => {
  const eventId = idParam(req.body.eventId);
  const restaurantId = idParam(req.body.restaurantId);
  const packageId = idParam(req.body.packageId);
  const message = str(req.body.message, 1000);

  const event = (await db.query(`${EVENT_SELECT} WHERE e.id = $1 AND e.organiser_id = $2`, [eventId, req.user.id])).rows[0];
  if (!event) throw httpError(404, 'Event not found');
  if (event.status !== 'VERIFIED') throw httpError(400, 'Only verified events can send proposals');
  const pkg = (await db.query('SELECT * FROM sponsorship_packages WHERE id = $1 AND event_id = $2', [packageId, eventId])).rows[0];
  if (!pkg) throw httpError(400, 'Choose one of this event\'s packages');
  const sponsor = (await db.query(
    `SELECT r.id, r.name, r.owner_id FROM restaurants r JOIN sponsor_profiles sp ON sp.restaurant_id = r.id
     WHERE r.id = $1 AND sp.open_to_sponsorship`,
    [restaurantId]
  )).rows[0];
  if (!sponsor) throw httpError(400, 'This restaurant is not accepting sponsorship proposals');

  await expireDue(db);
  const proposalId = await inTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO proposals (event_id, restaurant_id, package_id, initiated_by, expires_at)
       VALUES ($1, $2, $3, 'ORGANISER', ${EXPIRY}) RETURNING id`,
      [eventId, restaurantId, packageId]
    ).catch((err) => {
      if (err.code === '23505') throw httpError(409, 'You already have an open proposal with this restaurant for this event');
      throw err;
    });
    const id = inserted.rows[0].id;
    const offerId = await appendOffer(client, id, 'ORGANISER', req.user.id, pkg, 'PROPOSE', message);
    await client.query('UPDATE proposals SET current_offer_id = $1 WHERE id = $2', [offerId, id]);
    await notify(client, sponsor.owner_id, `New sponsorship proposal: ${event.name}`,
      `${event.club_name || event.organiser_name} proposed the ${pkg.name} package (₹${pkg.cash_amount.toLocaleString('en-IN')}).`,
      `/campus/proposals/${id}`);
    return id;
  });
  return res.status(201).json(await loadDetail(proposalId, req.user));
}));

// GET /api/proposals?status= — the caller's proposals (organiser: their events, restaurant: received)
router.get('/proposals', requireAuth, requireRole('customer', 'restaurant'), route(async (req, res) => {
  await expireDue(db);
  const scope = req.user.role === 'customer'
    ? { sql: 'e.organiser_id = $1', value: req.user.id }
    : { sql: 'p.restaurant_id = $1', value: await ownRestaurantId(req.user.id) };
  const params = [scope.value];
  let filter = '';
  if (req.query.status) {
    params.push(String(req.query.status).split(','));
    filter = 'AND p.status = ANY($2)';
  }
  const rows = (await db.query(`${PROPOSAL_SELECT} WHERE ${scope.sql} ${filter} ORDER BY p.updated_at DESC`, params)).rows;
  const role = req.user.role === 'customer' ? 'ORGANISER' : 'RESTAURANT';
  return res.json(rows.map((p) => summarize(p, role)));
}));

// GET /api/proposals/:id — full thread with every offer version
router.get('/proposals/:id', requireAuth, route(async (req, res) => {
  return res.json(await loadDetail(idParam(req.params.id), req.user));
}));

const NEXT_STATUS = { ACCEPT: 'ACCEPTED', REJECT: 'REJECTED', WITHDRAW: 'WITHDRAWN', COUNTER: 'NEGOTIATION' };
const VERB = { ACCEPT: 'accepted', REJECT: 'rejected', WITHDRAW: 'withdrew', COUNTER: 'sent a counteroffer on' };

/** Shared handler for accept / reject / counter / withdraw. */
function action(kind) {
  return route(async (req, res) => {
    const id = idParam(req.params.id);
    const newTerms = kind === 'COUNTER' ? parseTerms(req.body) : null;
    const message = str(req.body.message, 1000);

    await inTransaction(async (client) => {
      await expireDue(client);
      const p = (await client.query(`${PROPOSAL_SELECT} WHERE p.id = $1 FOR UPDATE OF p`, [id])).rows[0];
      const role = p && roleOf(p, req.user);
      if (!role) throw httpError(404, 'Proposal not found');
      if (p.status === 'EXPIRED') throw httpError(400, 'This proposal has expired');
      const next = transition('proposal', p.status, NEXT_STATUS[kind]);

      const isSender = p.current_sender_role === role;
      if (kind === 'WITHDRAW' && !isSender) throw httpError(403, 'Only the party who sent the current offer can withdraw it');
      if (kind !== 'WITHDRAW' && isSender) throw httpError(403, 'Waiting for the other party to respond to your offer');

      const current = (await client.query('SELECT * FROM offer_versions WHERE id = $1', [p.current_offer_id])).rows[0];
      const offerId = await appendOffer(client, id, role, req.user.id, newTerms || current, kind, message);
      await client.query(
        `UPDATE proposals SET status = $1, current_offer_id = $2, updated_at = NOW()
                              ${kind === 'COUNTER' ? `, expires_at = ${EXPIRY}` : ''}
         WHERE id = $3`,
        [next, offerId, id]
      );

      if (kind === 'ACCEPT') {
        // The accepted terms become the agreement; both parties confirm it in Phase D.
        await client.query(
          `INSERT INTO agreements (proposal_id, final_offer_id, final_cash, final_inkind_description, final_inkind_value)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, current.id, current.cash_amount, current.inkind_description, current.inkind_value]
        );
      }

      const actorName = role === 'ORGANISER' ? p.club_name || 'The organiser' : p.restaurant_name;
      const otherUserId = role === 'ORGANISER' ? p.restaurant_owner_id : p.organiser_id;
      await notify(client, otherUserId, `${actorName} ${VERB[kind]} ${kind === 'COUNTER' ? '' : 'the proposal for '}${p.event_name}`,
        message || null, `/campus/proposals/${id}`);
    });

    return res.json(await loadDetail(id, req.user));
  });
}

const parties = [requireAuth, requireRole('customer', 'restaurant')];
router.post('/proposals/:id/accept', parties, action('ACCEPT'));
router.post('/proposals/:id/reject', parties, action('REJECT'));
router.post('/proposals/:id/counter', parties, action('COUNTER'));
router.post('/proposals/:id/withdraw', parties, action('WITHDRAW'));

module.exports = router;
