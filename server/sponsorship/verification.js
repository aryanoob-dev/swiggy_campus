/**
 * sponsorship/verification.js
 * Swiggy verifier tools: the pending queue, college approval, event verification
 * (with optional verified registrations) and event-evidence review.
 * Review policy (what proof is enough) is deliberately left to the verifier.
 */

const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../auth');
const { transition } = require('./status');
const { EVENT_SELECT } = require('./events');
const { httpError, route, str, int, idParam, notify } = require('./util');

const router = express.Router();
const verifierOnly = [requireAuth, requireRole('verifier')];

/** Body { approve: true|false, note } -> { approve, note }; rejecting needs a note. */
function parseDecision(body) {
  if (typeof body.approve !== 'boolean') throw httpError(400, 'approve must be true or false');
  const note = str(body.note, 1000);
  if (!body.approve && !note) throw httpError(400, 'Add a note explaining the rejection');
  return { approve: body.approve, note: note || null };
}

// GET /api/verification/queue — pending colleges and events (each event with all its evidence)
router.get('/verification/queue', verifierOnly, route(async (req, res) => {
  const colleges = await db.query(
    `SELECT c.id, c.name, c.city, c.location, c.created_at, u.name AS created_by_name
     FROM colleges c LEFT JOIN users u ON u.id = c.created_by
     WHERE c.verification_status = 'PENDING' ORDER BY c.created_at`
  );
  const events = await db.query(
    `SELECT q.*, COALESCE((
       SELECT json_agg(json_build_object('id', ev.id, 'type', ev.type, 'title', ev.title, 'url', ev.url,
                                         'review_status', ev.review_status, 'reviewer_note', ev.reviewer_note)
                       ORDER BY ev.id)
       FROM event_evidence ev WHERE ev.event_id = q.id), '[]') AS evidence
     FROM (${EVENT_SELECT} WHERE e.status = 'PENDING_VERIFICATION') q
     ORDER BY q.updated_at`
  );
  return res.json({ colleges: colleges.rows, events: events.rows });
}));

// POST /api/colleges/:id/verify — { approve, note }
router.post('/colleges/:id/verify', verifierOnly, route(async (req, res) => {
  const { approve, note } = parseDecision(req.body);
  const result = await db.query(
    `UPDATE colleges SET verification_status = $1, verifier_note = $2, verified_by = $3, verified_at = NOW()
     WHERE id = $4 AND verification_status = 'PENDING' RETURNING id, name, created_by`,
    [approve ? 'VERIFIED' : 'REJECTED', note, req.user.id, idParam(req.params.id)]
  );
  const college = result.rows[0];
  if (!college) throw httpError(400, 'College is not pending verification');
  if (college.created_by) {
    await notify(null, college.created_by, `${college.name} was ${approve ? 'verified' : 'rejected'}`, note, '/campus/student');
  }
  return res.json({ ok: true });
}));

/**
 * POST /api/events/:id/verify — { approve, note, verifiedRegistrations? }
 * Approve: PENDING_VERIFICATION -> VERIFIED (now discoverable); the college must be verified first.
 * Reject:  back to DRAFT with the note so the organiser can fix and resubmit.
 */
router.post('/events/:id/verify', verifierOnly, route(async (req, res) => {
  const { approve, note } = parseDecision(req.body);
  const event = (await db.query(`${EVENT_SELECT} WHERE e.id = $1`, [idParam(req.params.id)])).rows[0];
  if (!event) throw httpError(404, 'Event not found');
  const next = transition('event', event.status, approve ? 'VERIFIED' : 'DRAFT');

  const hasRegistrations = req.body.verifiedRegistrations !== undefined && req.body.verifiedRegistrations !== '';
  const registrations = hasRegistrations ? int(req.body.verifiedRegistrations, 0) : null;
  if (hasRegistrations && registrations === null) throw httpError(400, 'Verified registrations must be a whole number');
  if (approve && event.college_status !== 'VERIFIED') throw httpError(400, 'Verify the college first');

  await db.query(
    `UPDATE events SET status = $1, verifier_note = $2,
            verified_registrations = COALESCE($3, verified_registrations), updated_at = NOW()
     WHERE id = $4`,
    [next, note, approve ? registrations : null, event.id]
  );
  await notify(
    null,
    event.organiser_id,
    approve ? `"${event.name}" is verified and now visible to sponsors` : `"${event.name}" needs changes`,
    note,
    `/campus/events/${event.id}`
  );
  return res.json({ ok: true, status: next });
}));

// POST /api/evidence/:id/review-verification — { approve, note } on an event's verification evidence
router.post('/evidence/:id/review-verification', verifierOnly, route(async (req, res) => {
  const { approve, note } = parseDecision(req.body);
  const result = await db.query(
    `UPDATE event_evidence SET review_status = $1, reviewer_note = $2, reviewed_by = $3
     WHERE id = $4 RETURNING id, review_status`,
    [approve ? 'APPROVED' : 'REJECTED', note, req.user.id, idParam(req.params.id)]
  );
  if (!result.rows[0]) throw httpError(404, 'Evidence not found');
  return res.json(result.rows[0]);
}));

module.exports = router;
