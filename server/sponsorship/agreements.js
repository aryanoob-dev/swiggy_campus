/**
 * sponsorship/agreements.js
 * After a proposal is accepted: both parties confirm the agreement (seeing the final cash,
 * in-kind and the full deliverables list), deliverables become tracked commitments,
 * the responsible party adds evidence and the counterparty approves it or asks for changes,
 * the restaurant runs campaigns, and both sides review each other once it is COMPLETED.
 *
 * The agreement status is DERIVED from its deliverables and campaigns by syncStatus(), so
 * routes never set CAMPAIGN_LIVE / DELIVERABLES_UNDER_REVIEW / COMPLETED by hand.
 * Access: only the organiser and the restaurant owner of an agreement can see it (else 404).
 */

const express = require('express');
const db = require('../db');
const config = require('../config/sponsorship');
const { requireAuth, requireRole } = require('../auth');
const { transition, lifecycleStage } = require('./status');
const { httpError, route, str, int, idParam, notify, inTransaction } = require('./util');

const router = express.Router();
const ACTIVE = ['CONFIRMED', 'CAMPAIGN_LIVE', 'DELIVERABLES_UNDER_REVIEW'];
const parties = [requireAuth, requireRole('customer', 'restaurant')];
const isLink = (url) => /^https?:\/\/\S+$/i.test(url);

const AGREEMENT_SELECT = `
  SELECT a.id, a.proposal_id, a.final_offer_id, a.final_cash, a.final_inkind_description, a.final_inkind_value,
         a.organiser_confirmed_at, a.restaurant_confirmed_at, a.status, a.payment_mode, a.created_at, a.updated_at,
         p.event_id, p.restaurant_id, e.organiser_id, e.name AS event_name,
         to_char(e.event_date, 'YYYY-MM-DD') AS event_date,
         op.club_name, r.name AS restaurant_name, r.owner_id AS restaurant_owner_id,
         (SELECT COUNT(*)::int FROM deliverables d WHERE d.agreement_id = a.id) AS deliverables_total,
         (SELECT COUNT(*)::int FROM deliverables d WHERE d.agreement_id = a.id AND d.status = 'APPROVED') AS deliverables_approved,
         COALESCE((SELECT array_agg(rv.reviewer_id) FROM reviews rv WHERE rv.agreement_id = a.id), '{}') AS reviewer_ids
  FROM agreements a
  JOIN proposals p ON p.id = a.proposal_id
  JOIN events e ON e.id = p.event_id
  JOIN restaurants r ON r.id = p.restaurant_id
  LEFT JOIN organiser_profiles op ON op.user_id = e.organiser_id`;

const roleOf = (row, user) =>
  row.organiser_id === user.id ? 'ORGANISER' : row.restaurant_owner_id === user.id ? 'RESTAURANT' : null;

/** Adds the caller's role, what they can do next and the lifecycle stage. */
function summarize(a, role) {
  const mineConfirmed = role === 'ORGANISER' ? a.organiser_confirmed_at : a.restaurant_confirmed_at;
  const { organiser_id, restaurant_owner_id, reviewer_ids, ...rest } = a;
  return {
    ...rest,
    my_role: role,
    stage: lifecycleStage({ agreement: a }),
    can: {
      confirm: a.status === 'AWAITING_CONFIRMATION' && !mineConfirmed,
      create_campaign: role === 'RESTAURANT' && ACTIVE.includes(a.status),
      review: a.status === 'COMPLETED' && !reviewer_ids.includes(role === 'ORGANISER' ? organiser_id : restaurant_owner_id),
    },
  };
}

/** Agreement for one of its two parties, else 404. `lock` = SELECT ... FOR UPDATE inside a transaction. */
async function loadAgreement(id, user, q = db, lock = false) {
  const a = (await q.query(`${AGREEMENT_SELECT} WHERE a.id = $1 ${lock ? 'FOR UPDATE OF a' : ''}`, [id])).rows[0];
  const role = a && roleOf(a, user);
  if (!role) throw httpError(404, 'Agreement not found');
  return { ...a, my_role: role };
}

/** Deliverable (+ its agreement and the caller's role) for one of the two parties, else 404. */
async function loadDeliverable(q, id, user) {
  const d = (await q.query(
    `SELECT d.*, a.status AS agreement_status, e.organiser_id, e.name AS event_name, r.owner_id AS restaurant_owner_id
     FROM deliverables d
     JOIN agreements a ON a.id = d.agreement_id
     JOIN proposals p ON p.id = a.proposal_id
     JOIN events e ON e.id = p.event_id
     JOIN restaurants r ON r.id = p.restaurant_id
     WHERE d.id = $1 FOR UPDATE OF d`,
    [id]
  )).rows[0];
  const role = d && roleOf(d, user);
  if (!role) throw httpError(404, 'Deliverable not found');
  return { ...d, my_role: role };
}

/** The user id of the other party. */
const otherUserId = (row, role) => (role === 'ORGANISER' ? row.restaurant_owner_id : row.organiser_id);

/**
 * Re-derives the agreement status from its deliverables and campaigns:
 *   evidence waiting for review -> DELIVERABLES_UNDER_REVIEW
 *   else a live campaign        -> CAMPAIGN_LIVE
 *   else every evidence-required deliverable approved -> COMPLETED
 *   else                        -> CONFIRMED
 * shortcut: an agreement with no evidence-required deliverables completes when its campaign ends; add a manual "mark complete" if that is needed
 */
async function syncStatus(client, agreementId) {
  const a = (await client.query(
    `SELECT a.status, e.organiser_id, e.name AS event_name, r.owner_id AS restaurant_owner_id
     FROM agreements a JOIN proposals p ON p.id = a.proposal_id JOIN events e ON e.id = p.event_id
     JOIN restaurants r ON r.id = p.restaurant_id WHERE a.id = $1 FOR UPDATE OF a`,
    [agreementId]
  )).rows[0];
  if (!ACTIVE.includes(a.status)) return a.status;

  const d = (await client.query(
    `SELECT COUNT(*) FILTER (WHERE status = 'EVIDENCE_SUBMITTED')::int AS under_review,
            COUNT(*) FILTER (WHERE evidence_required AND status <> 'APPROVED')::int AS required_open
     FROM deliverables WHERE agreement_id = $1`,
    [agreementId]
  )).rows[0];
  const live = (await client.query(
    "SELECT COUNT(*)::int AS n FROM campaigns WHERE agreement_id = $1 AND status = 'LIVE'", [agreementId]
  )).rows[0].n;

  let next = 'CONFIRMED';
  if (d.under_review > 0) next = 'DELIVERABLES_UNDER_REVIEW';
  else if (live > 0) next = 'CAMPAIGN_LIVE';
  else if (d.required_open === 0) next = 'COMPLETED';

  if (next !== a.status) {
    transition('agreement', a.status, next);
    await client.query('UPDATE agreements SET status = $1, updated_at = NOW() WHERE id = $2', [next, agreementId]);
    if (next === 'COMPLETED') {
      for (const userId of [a.organiser_id, a.restaurant_owner_id]) {
        await notify(client, userId, `${a.event_name} sponsorship is complete`, 'Leave a review for the other party.',
          `/campus/agreements/${agreementId}`);
      }
    }
  }
  return next;
}

/** Deliverables of an agreement with their evidence and what the caller may do on each. */
async function loadDeliverables(a, role) {
  const items = (await db.query(
    `SELECT id, type, description, quantity, owner, to_char(due_date, 'YYYY-MM-DD') AS due_date, evidence_required, status
     FROM deliverables WHERE agreement_id = $1 ORDER BY id`,
    [a.id]
  )).rows;
  const evidence = items.length
    ? (await db.query(
      `SELECT id, deliverable_id, uploader_id, file_url, link_url, note, review_status, reviewer_note, created_at
       FROM deliverable_evidence WHERE deliverable_id = ANY($1) ORDER BY id`,
      [items.map((d) => d.id)]
    )).rows
    : [];
  const active = ACTIVE.includes(a.status);
  return items.map((d) => ({
    ...d,
    evidence: evidence.filter((ev) => ev.deliverable_id === d.id),
    can_upload: active && d.owner === role && ['PENDING', 'CHANGES_REQUESTED'].includes(d.status),
    can_review: active && d.owner !== role && d.status === 'EVIDENCE_SUBMITTED',
  }));
}

const CAMPAIGN_COLUMNS = `id, agreement_id, type, title, coupon_code,
  to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date, status`;

// GET /api/agreements — the caller's agreements, newest first
router.get('/agreements', parties, route(async (req, res) => {
  const scope = req.user.role === 'customer'
    ? { sql: 'e.organiser_id = $1', value: req.user.id, role: 'ORGANISER' }
    : { sql: 'r.owner_id = $1', value: req.user.id, role: 'RESTAURANT' };
  const rows = (await db.query(`${AGREEMENT_SELECT} WHERE ${scope.sql} ORDER BY a.updated_at DESC`, [scope.value])).rows;
  return res.json(rows.map((a) => summarize(a, scope.role)));
}));

// GET /api/agreements/:id — terms, deliverables with evidence, campaigns and reviews
router.get('/agreements/:id', parties, route(async (req, res) => {
  const a = await loadAgreement(idParam(req.params.id), req.user);
  const [offer, deliverables, campaigns, reviews] = await Promise.all([
    db.query('SELECT deliverables FROM offer_versions WHERE id = $1', [a.final_offer_id]),
    loadDeliverables(a, a.my_role),
    db.query(`SELECT ${CAMPAIGN_COLUMNS} FROM campaigns WHERE agreement_id = $1 ORDER BY id`, [a.id]),
    db.query(
      `SELECT rv.id, rv.rating, rv.comment, rv.created_at,
              CASE WHEN rv.reviewer_id = $2 THEN 'ORGANISER' ELSE 'RESTAURANT' END AS reviewer_role
       FROM reviews rv WHERE rv.agreement_id = $1 ORDER BY rv.id`,
      [a.id, a.organiser_id]
    ),
  ]);
  return res.json({
    ...summarize(a, a.my_role),
    final_deliverables: offer.rows[0].deliverables, // what confirming commits both sides to
    deliverables,
    campaigns: campaigns.rows,
    reviews: reviews.rows,
  });
}));

// GET /api/agreements/:id/deliverables
router.get('/agreements/:id/deliverables', parties, route(async (req, res) => {
  const a = await loadAgreement(idParam(req.params.id), req.user);
  return res.json(await loadDeliverables(a, a.my_role));
}));

/**
 * POST /api/agreements/:id/confirm — each side confirms once. When both have, the agreement
 * becomes CONFIRMED and the final offer's deliverables are copied into tracked deliverables.
 * Blocked while the deliverables list is empty.
 */
router.post('/agreements/:id/confirm', parties, route(async (req, res) => {
  const id = idParam(req.params.id);
  await inTransaction(async (client) => {
    const a = await loadAgreement(id, req.user, client, true);
    if (a.status !== 'AWAITING_CONFIRMATION') throw httpError(400, 'This agreement is already confirmed');
    const column = a.my_role === 'ORGANISER' ? 'organiser_confirmed_at' : 'restaurant_confirmed_at';
    if (a[column]) throw httpError(400, 'You have already confirmed this agreement');

    const offer = (await client.query('SELECT deliverables FROM offer_versions WHERE id = $1', [a.final_offer_id])).rows[0];
    if (offer.deliverables.length === 0) throw httpError(400, 'Agree on at least one deliverable before confirming');

    await client.query(`UPDATE agreements SET ${column} = NOW(), updated_at = NOW() WHERE id = $1`, [id]);
    const otherConfirmed = a.my_role === 'ORGANISER' ? a.restaurant_confirmed_at : a.organiser_confirmed_at;
    const link = `/campus/agreements/${id}`;

    if (otherConfirmed) {
      transition('agreement', a.status, 'CONFIRMED');
      await client.query("UPDATE agreements SET status = 'CONFIRMED' WHERE id = $1", [id]);
      for (const d of offer.deliverables) {
        await client.query(
          `INSERT INTO deliverables (agreement_id, type, description, quantity, owner, due_date, evidence_required)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, d.type, d.description, d.quantity, d.owner, d.due_date, d.evidence_required]
        );
      }
      for (const userId of [a.organiser_id, a.restaurant_owner_id]) {
        await notify(client, userId, `Agreement confirmed: ${a.event_name}`, 'Deliverables are now being tracked.', link);
      }
    } else {
      await notify(client, otherUserId(a, a.my_role), `${a.my_role === 'ORGANISER' ? a.club_name || 'The organiser' : a.restaurant_name} confirmed the agreement`,
        `Your turn to confirm ${a.event_name}.`, link);
    }
  });
  return res.json({ ok: true });
}));

/**
 * POST /api/deliverables/:id/evidence — the party responsible for the deliverable adds a link + note.
 * shortcut: links only (no file upload); add multer + a storage adapter when uploads are needed
 */
router.post('/deliverables/:id/evidence', parties, route(async (req, res) => {
  const linkUrl = str(req.body.linkUrl, 1000);
  const note = str(req.body.note, 1000);
  if (!isLink(linkUrl)) throw httpError(400, 'Evidence link must start with http:// or https://');

  const created = await inTransaction(async (client) => {
    const d = await loadDeliverable(client, idParam(req.params.id), req.user);
    if (!ACTIVE.includes(d.agreement_status)) throw httpError(400, 'Evidence can be added while the agreement is active');
    if (d.owner !== d.my_role) throw httpError(403, 'Only the party responsible for this deliverable can add evidence');
    if (d.status === 'EVIDENCE_SUBMITTED') throw httpError(400, 'Waiting for the other party to review your earlier evidence');
    if (d.status === 'APPROVED') throw httpError(400, 'This deliverable is already approved');

    const evidence = (await client.query(
      `INSERT INTO deliverable_evidence (deliverable_id, uploader_id, link_url, note) VALUES ($1, $2, $3, $4)
       RETURNING id, deliverable_id, link_url, note, review_status, created_at`,
      [d.id, req.user.id, linkUrl, note || null]
    )).rows[0];
    await client.query("UPDATE deliverables SET status = 'EVIDENCE_SUBMITTED' WHERE id = $1", [d.id]);
    await syncStatus(client, d.agreement_id);
    await notify(client, otherUserId(d, d.my_role), `Evidence to review: ${d.description}`, d.event_name,
      `/campus/agreements/${d.agreement_id}`);
    return evidence;
  });
  return res.status(201).json(created);
}));

// POST /api/evidence/:id/review — the OTHER party approves or requests changes: { approve, note }
router.post('/evidence/:id/review', parties, route(async (req, res) => {
  if (typeof req.body.approve !== 'boolean') throw httpError(400, 'approve must be true or false');
  const note = str(req.body.note, 1000);
  if (!req.body.approve && !note) throw httpError(400, 'Say what needs to change');

  await inTransaction(async (client) => {
    const ev = (await client.query('SELECT id, deliverable_id, review_status FROM deliverable_evidence WHERE id = $1', [idParam(req.params.id)])).rows[0];
    if (!ev) throw httpError(404, 'Evidence not found');
    const d = await loadDeliverable(client, ev.deliverable_id, req.user);
    if (d.owner === d.my_role) throw httpError(403, 'You cannot review your own evidence');
    if (!ACTIVE.includes(d.agreement_status)) throw httpError(400, 'This agreement is no longer active');
    if (ev.review_status !== 'PENDING' || d.status !== 'EVIDENCE_SUBMITTED') throw httpError(400, 'This evidence has already been reviewed');

    const outcome = req.body.approve ? 'APPROVED' : 'CHANGES_REQUESTED';
    await client.query('UPDATE deliverable_evidence SET review_status = $1, reviewer_note = $2 WHERE id = $3', [outcome, note || null, ev.id]);
    await client.query('UPDATE deliverables SET status = $1 WHERE id = $2', [outcome, d.id]);
    await syncStatus(client, d.agreement_id);
    await notify(client, otherUserId(d, d.my_role),
      req.body.approve ? `Evidence approved: ${d.description}` : `Changes requested: ${d.description}`, note || null,
      `/campus/agreements/${d.agreement_id}`);
  });
  return res.json({ ok: true });
}));

/* ---------- Campaigns (restaurant-run) ---------- */

/** Campaign + its agreement for one of the two parties, else 404. */
async function loadCampaign(q, id, user, lock = false) {
  const c = (await q.query(
    `SELECT c.id, c.agreement_id, c.type, c.title, c.coupon_code,
            to_char(c.start_date, 'YYYY-MM-DD') AS start_date, to_char(c.end_date, 'YYYY-MM-DD') AS end_date, c.status,
            a.status AS agreement_status, e.organiser_id, e.name AS event_name, r.owner_id AS restaurant_owner_id
     FROM campaigns c
     JOIN agreements a ON a.id = c.agreement_id
     JOIN proposals p ON p.id = a.proposal_id
     JOIN events e ON e.id = p.event_id
     JOIN restaurants r ON r.id = p.restaurant_id
     WHERE c.id = $1 ${lock ? 'FOR UPDATE OF c' : ''}`,
    [id]
  )).rows[0];
  const role = c && roleOf(c, user);
  if (!role) throw httpError(404, 'Campaign not found');
  return { ...c, my_role: role };
}

const optionalDate = (value, label) => {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw httpError(400, `${label} must be a date (YYYY-MM-DD)`);
  return value;
};

// POST /api/agreements/:id/campaigns — restaurant creates a DRAFT campaign on a confirmed agreement
router.post('/agreements/:id/campaigns', requireAuth, requireRole('restaurant'), route(async (req, res) => {
  const a = await loadAgreement(idParam(req.params.id), req.user);
  if (!ACTIVE.includes(a.status)) throw httpError(400, 'Campaigns can be created once the agreement is confirmed');
  const type = str(req.body.type, 30);
  const title = str(req.body.title, 120);
  const couponCode = str(req.body.couponCode, 30).toUpperCase();
  if (!config.CAMPAIGN_TYPES[type]) throw httpError(400, 'Choose a valid campaign type');
  if (!title) throw httpError(400, 'Campaign title is required');
  if (type === 'COUPON' && !/^[A-Z0-9]{3,30}$/.test(couponCode)) {
    throw httpError(400, 'Coupon campaigns need a code of 3-30 letters or numbers');
  }
  const start = optionalDate(str(req.body.startDate, 10), 'Start date');
  const end = optionalDate(str(req.body.endDate, 10), 'End date');
  if (start && end && end < start) throw httpError(400, 'End date cannot be before the start date');

  const result = await db.query(
    `INSERT INTO campaigns (agreement_id, type, title, coupon_code, start_date, end_date)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${CAMPAIGN_COLUMNS}`,
    [a.id, type, title, type === 'COUPON' ? couponCode : null, start, end]
  );
  return res.status(201).json(result.rows[0]);
}));

// GET /api/campaigns/:id — either party
router.get('/campaigns/:id', parties, route(async (req, res) => {
  const { organiser_id, restaurant_owner_id, my_role, ...c } = await loadCampaign(db, idParam(req.params.id), req.user);
  return res.json({ ...c, my_role });
}));

/** Shared launch / end handler: restaurant only, one allowed status change, agreement re-derived. */
function campaignAction(from, to, dateColumn, title) {
  return route(async (req, res) => {
    await inTransaction(async (client) => {
      const c = await loadCampaign(client, idParam(req.params.id), req.user, true);
      if (c.my_role !== 'RESTAURANT') throw httpError(403, 'Only the restaurant runs campaigns');
      if (c.status !== from) throw httpError(400, 'Invalid status change');
      if (!ACTIVE.includes(c.agreement_status)) throw httpError(400, 'The agreement is not active');
      await client.query(
        `UPDATE campaigns SET status = $1, ${dateColumn} = COALESCE(${dateColumn}, CURRENT_DATE) WHERE id = $2`,
        [to, c.id]
      );
      await syncStatus(client, c.agreement_id);
      await notify(client, c.organiser_id, `${title}: ${c.title}`, c.event_name, `/campus/campaigns/${c.id}`);
    });
    return res.json({ ok: true });
  });
}
router.post('/campaigns/:id/launch', requireAuth, requireRole('restaurant'), campaignAction('DRAFT', 'LIVE', 'start_date', 'Campaign is live'));
router.post('/campaigns/:id/end', requireAuth, requireRole('restaurant'), campaignAction('LIVE', 'ENDED', 'end_date', 'Campaign ended'));

/* ---------- Reviews ---------- */

// POST /api/agreements/:id/review — { rating 1-5, comment }; one per party, only after COMPLETED
router.post('/agreements/:id/review', parties, route(async (req, res) => {
  const rating = int(req.body.rating, 1);
  if (!rating || rating > 5) throw httpError(400, 'Rating must be a whole number from 1 to 5');
  const comment = str(req.body.comment, 1000);

  await inTransaction(async (client) => {
    const a = await loadAgreement(idParam(req.params.id), req.user, client, true);
    if (a.status !== 'COMPLETED') throw httpError(400, 'Reviews open once the sponsorship is completed');
    const reviewerId = req.user.id;
    if (a.reviewer_ids.includes(reviewerId)) throw httpError(409, 'You have already reviewed this sponsorship');

    await client.query(
      'INSERT INTO reviews (agreement_id, reviewer_id, reviewee_id, rating, comment) VALUES ($1, $2, $3, $4, $5)',
      [a.id, reviewerId, otherUserId(a, a.my_role), rating, comment || null]
    );
    if (a.reviewer_ids.length + 1 === 2) {
      transition('agreement', 'COMPLETED', 'REVIEWED');
      await client.query("UPDATE agreements SET status = 'REVIEWED', updated_at = NOW() WHERE id = $1", [a.id]);
    }
    await notify(client, otherUserId(a, a.my_role), `You received a ${rating}-star review`, comment || a.event_name,
      `/campus/agreements/${a.id}`);
  });
  return res.status(201).json({ ok: true });
}));

// GET /api/users/:id/reviews — public reviews a user has received, with their average
router.get('/users/:id/reviews', requireAuth, route(async (req, res) => {
  const userId = idParam(req.params.id);
  const result = await db.query(
    `SELECT rv.id, rv.rating, rv.comment, rv.created_at, e.name AS event_name,
            CASE WHEN rv.reviewer_id = e.organiser_id THEN COALESCE(op.club_name, u.name) ELSE r.name END AS reviewer_name
     FROM reviews rv
     JOIN agreements a ON a.id = rv.agreement_id
     JOIN proposals p ON p.id = a.proposal_id
     JOIN events e ON e.id = p.event_id
     JOIN restaurants r ON r.id = p.restaurant_id
     JOIN users u ON u.id = rv.reviewer_id
     LEFT JOIN organiser_profiles op ON op.user_id = rv.reviewer_id
     WHERE rv.reviewee_id = $1 ORDER BY rv.created_at DESC`,
    [userId]
  );
  const count = result.rows.length;
  const average = count ? Math.round((result.rows.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10 : null;
  return res.json({ average, count, reviews: result.rows });
}));

module.exports = { router, loadCampaign, roleOf, ACTIVE };
