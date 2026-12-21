/**
 * sponsorship/status.js
 * The one place that knows which status changes are legal, and how the
 * event / proposal / agreement statuses combine into the single lifecycle
 * stage users see. Labels and colours for each stage live in client/src/lib/status.js.
 */

const TRANSITIONS = {
  event: {
    DRAFT: ['PENDING_VERIFICATION', 'CANCELLED'],
    PENDING_VERIFICATION: ['VERIFIED', 'DRAFT', 'CANCELLED'], // DRAFT = verifier rejected
    VERIFIED: ['CLOSED', 'CANCELLED'],
    CLOSED: [],
    CANCELLED: [],
  },
  proposal: {
    PROPOSAL_SENT: ['NEGOTIATION', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
    NEGOTIATION: ['NEGOTIATION', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'],
    ACCEPTED: [],
    REJECTED: [],
    WITHDRAWN: [],
    EXPIRED: [],
  },
  agreement: {
    AWAITING_CONFIRMATION: ['CONFIRMED', 'CANCELLED'],
    CONFIRMED: ['CAMPAIGN_LIVE', 'DELIVERABLES_UNDER_REVIEW', 'COMPLETED', 'CANCELLED'],
    CAMPAIGN_LIVE: ['CONFIRMED', 'DELIVERABLES_UNDER_REVIEW', 'COMPLETED'],
    DELIVERABLES_UNDER_REVIEW: ['CONFIRMED', 'CAMPAIGN_LIVE', 'COMPLETED'],
    COMPLETED: ['REVIEWED'],
    REVIEWED: [],
    CANCELLED: [],
  },
};

/**
 * Throws an Error with .status = 400 when `from -> to` is not allowed for the entity.
 * Route handlers catch it and reply { error: 'Invalid status change' }.
 */
function transition(entity, from, to) {
  const allowed = TRANSITIONS[entity] && TRANSITIONS[entity][from];
  if (!allowed || !allowed.includes(to)) {
    const err = new Error('Invalid status change');
    err.status = 400;
    throw err;
  }
  return to;
}

/**
 * Single user-facing lifecycle stage, from most advanced record to least.
 * Pass whatever exists: { event, proposal, agreement } (each with .status).
 */
function lifecycleStage({ event, proposal, agreement } = {}) {
  if (agreement) {
    if (agreement.status === 'AWAITING_CONFIRMATION') return 'ACCEPTED';
    if (agreement.status === 'CONFIRMED') return 'AGREEMENT_CONFIRMED';
    return agreement.status; // CAMPAIGN_LIVE, DELIVERABLES_UNDER_REVIEW, COMPLETED, REVIEWED, CANCELLED
  }
  if (proposal) return proposal.status;
  if (event) return event.status; // DRAFT, PENDING_VERIFICATION, VERIFIED, CLOSED, CANCELLED
  return 'DRAFT';
}

module.exports = { TRANSITIONS, transition, lifecycleStage };
