/**
 * lib/status.js
 * Labels, colour tones and icons for every sponsorship lifecycle stage.
 * The server (server/sponsorship/status.js) decides WHICH stage a record is in;
 * this file decides how that stage LOOKS. Icons always sit next to text, never alone.
 */

// tone: neutral (draft) · amber (pending/negotiation) · blue (in progress) · green (done) · red (stopped)
export const STAGES = {
  DRAFT: { label: 'Draft', tone: 'neutral', icon: '✎' },
  PENDING_VERIFICATION: { label: 'Pending verification', tone: 'amber', icon: '⏳' },
  VERIFIED: { label: 'Verified', tone: 'green', icon: '✓' },
  PROPOSAL_SENT: { label: 'Proposal sent', tone: 'blue', icon: '➤' },
  NEGOTIATION: { label: 'Negotiation', tone: 'amber', icon: '⇄' },
  ACCEPTED: { label: 'Accepted', tone: 'green', icon: '✓' },
  REJECTED: { label: 'Rejected', tone: 'red', icon: '✕' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'red', icon: '↩' },
  EXPIRED: { label: 'Expired', tone: 'red', icon: '⌛' },
  AGREEMENT_CONFIRMED: { label: 'Agreement confirmed', tone: 'green', icon: '✍' },
  CAMPAIGN_LIVE: { label: 'Campaign live', tone: 'blue', icon: '▶' },
  DELIVERABLES_UNDER_REVIEW: { label: 'Deliverables under review', tone: 'amber', icon: '🔍' },
  COMPLETED: { label: 'Completed', tone: 'green', icon: '★' },
  REVIEWED: { label: 'Reviewed', tone: 'green', icon: '★' },
  CLOSED: { label: 'Closed', tone: 'neutral', icon: '■' },
  CANCELLED: { label: 'Cancelled', tone: 'red', icon: '✕' },
  // record-level review states (colleges, evidence, deliverables)
  PENDING: { label: 'Pending', tone: 'amber', icon: '⏳' },
  APPROVED: { label: 'Approved', tone: 'green', icon: '✓' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'amber', icon: '↻' },
  EVIDENCE_SUBMITTED: { label: 'Evidence submitted', tone: 'blue', icon: '📎' },
};

export const stageInfo = (key) => STAGES[key] || { label: key, tone: 'neutral', icon: '•' };

// Journey trackers shown on the dashboards (assumed wording; see docs/ASSUMPTIONS.md).
export const JOURNEYS = {
  student: [
    'Set up profile', 'Create event', 'Submit for verification', 'Get verified', 'Build packages',
    'Find sponsors', 'Negotiate', 'Confirm agreement', 'Deliver & upload evidence', 'See results & review',
  ],
  restaurant: [
    'Set budget', 'Discover events', 'Evaluate ROI', 'Review proposals', 'Negotiate',
    'Confirm agreement', 'Launch campaign', 'Review evidence', 'Track analytics', 'Rate organiser',
  ],
};

// Where each role lands in Campus Connect.
export const PORTAL_HOME = {
  customer: '/campus/student',
  restaurant: '/campus/restaurant',
  verifier: '/campus/verify',
};
