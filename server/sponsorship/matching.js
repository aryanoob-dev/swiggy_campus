/**
 * sponsorship/matching.js
 * Transparent rule-based matcher: scoreMatch(event, sponsor) -> { score 0-100, reasons[] }.
 * This is the seam where AI matching (P1) can plug in later with the same signature.
 * Weights live in config/sponsorship.js.
 */

const {
  MATCH_WEIGHTS: W,
  MATCH_BUDGET_TOLERANCE,
  MATCH_LARGE_AUDIENCE,
} = require('../config/sponsorship');

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const short = (n) => (n >= 1000 ? `₹${+(n / 1000).toFixed(1)}k` : `₹${n}`);

/**
 * What the event asks a sponsor for: the cheapest package's cash if packages exist,
 * otherwise the total funding needed.
 */
function eventAsk(event) {
  return event.min_package_cash != null ? Number(event.min_package_cash) : Number(event.funding_needed);
}

/** True when the ask sits inside the sponsor's budget range. */
function fitsBudget(event, sponsor) {
  const ask = eventAsk(event);
  return ask >= sponsor.budget_min && ask <= sponsor.budget_max;
}

/**
 * @param event   { funding_needed, min_package_cash?, category, city, expected_footfall,
 *                  verified_registrations?, college_status? }
 * @param sponsor { budget_min, budget_max, preferred_categories[], preferred_cities[], objectives[] }
 */
function scoreMatch(event, sponsor) {
  const reasons = [];
  let score = 0;

  // Budget fit
  const ask = eventAsk(event);
  const range = `${short(sponsor.budget_min)}–${short(sponsor.budget_max)}`;
  if (ask >= sponsor.budget_min && ask <= sponsor.budget_max) {
    score += W.budget;
    reasons.push(`Fits your ${range} budget`);
  } else if (ask < sponsor.budget_min) {
    score += Math.round(W.budget * 0.7);
    reasons.push(`Below your usual ${short(sponsor.budget_min)} minimum`);
  } else if (ask <= sponsor.budget_max * (1 + MATCH_BUDGET_TOLERANCE)) {
    const overBy = (ask - sponsor.budget_max) / (sponsor.budget_max * MATCH_BUDGET_TOLERANCE);
    score += Math.round(W.budget * 0.5 * (1 - overBy));
    reasons.push(`Slightly over budget (${inr(ask)})`);
  }

  // Category preference (no preference = half credit)
  const categories = sponsor.preferred_categories || [];
  if (categories.includes(event.category)) {
    score += W.category;
    reasons.push(`${event.category} is a preferred category`);
  } else if (categories.length === 0) {
    score += W.category / 2;
  }

  // City match (no preference = half credit)
  const cities = (sponsor.preferred_cities || []).map((c) => c.toLowerCase());
  if (cities.includes(String(event.city).toLowerCase())) {
    score += W.city;
    reasons.push(`Same city: ${event.city}`);
  } else if (cities.length === 0) {
    score += W.city / 2;
  }

  // Audience size vs objectives: big crowds suit awareness/sales, small ones acquisition/repeat
  const audience = event.verified_registrations ?? event.expected_footfall;
  const objectives = sponsor.objectives || [];
  const large = audience >= MATCH_LARGE_AUDIENCE;
  if (large && (objectives.includes('AWARENESS') || objectives.includes('SALES'))) {
    score += W.audience;
    reasons.push(`Large audience (${audience.toLocaleString('en-IN')}) suits your awareness goals`);
  } else if (!large && (objectives.includes('ACQUISITION') || objectives.includes('REPEAT'))) {
    score += W.audience;
    reasons.push('Focused audience suits customer acquisition');
  } else {
    score += Math.round(W.audience / 2);
  }

  // Credibility
  if (event.verified_registrations != null) {
    score += W.credibility * 0.6;
    reasons.push('Registrations verified');
  }
  if (event.college_status === 'VERIFIED') {
    score += W.credibility * 0.4;
  }

  return { score: Math.round(Math.min(score, 100)), reasons };
}

module.exports = { scoreMatch, fitsBudget, eventAsk };
