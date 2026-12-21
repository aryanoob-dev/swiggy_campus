/**
 * sponsorship/roi.js
 * Transparent ROI ESTIMATOR. The spec defines no formula, so every input is an
 * editable assumption (defaults in config) and every output is labelled ESTIMATED.
 * It is never mixed into verified analytics.
 *
 *   reach       = audience × reachFactor
 *   conversions = reach × conversionRate        (per scenario)
 *   revenue     = conversions × averageOrderValue
 *   roi         = (revenue × contributionMargin − cost) / cost
 */

const express = require('express');
const { ROI_DEFAULTS } = require('../config/sponsorship');
const { requireAuth } = require('../auth');
const { httpError, route, int } = require('./util');

const router = express.Router();

/** Number within [min, max] or the default when missing; throws 400 when invalid. */
function num(value, fallback, min, max, label) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw httpError(400, `${label} must be between ${min} and ${max}`);
  return n;
}

/** Pure estimator: { audience, cost, assumptions? } -> { label, assumptions, scenarios } */
function estimateRoi({ audience, cost, assumptions = {} }) {
  const a = {
    reachFactor: num(assumptions.reachFactor, ROI_DEFAULTS.reachFactor, 0, 1, 'Reach factor'),
    averageOrderValue: num(assumptions.averageOrderValue, ROI_DEFAULTS.averageOrderValue, 1, 100000, 'Average order value'),
    contributionMargin: num(assumptions.contributionMargin, ROI_DEFAULTS.contributionMargin, 0, 1, 'Contribution margin'),
    conversionRate: {},
  };
  for (const scenario of ['conservative', 'expected', 'optimistic']) {
    a.conversionRate[scenario] = num(assumptions.conversionRate?.[scenario], ROI_DEFAULTS.conversionRate[scenario], 0, 1,
      `${scenario} conversion rate`);
  }

  const reach = Math.round(audience * a.reachFactor);
  const scenarios = {};
  for (const [scenario, rate] of Object.entries(a.conversionRate)) {
    const conversions = Math.round(reach * rate);
    const revenue = conversions * a.averageOrderValue;
    const roi = cost > 0 ? (revenue * a.contributionMargin - cost) / cost : null;
    scenarios[scenario] = { reach, conversions, revenue: Math.round(revenue), roi: roi === null ? null : Math.round(roi * 1000) / 1000 };
  }
  return { label: 'ESTIMATED', audience, cost, assumptions: a, scenarios };
}

// POST /api/roi/estimate — stateless. Body: { audience, cost, assumptions? }
router.post('/roi/estimate', requireAuth, route(async (req, res) => {
  const audience = int(req.body.audience, 1);
  const cost = int(req.body.cost, 0);
  if (!audience) throw httpError(400, 'Audience must be a whole number above 0');
  if (cost === null) throw httpError(400, 'Cost must be whole rupees (0 or more)');
  return res.json(estimateRoi({ audience, cost, assumptions: req.body.assumptions || {} }));
}));

module.exports = { router, estimateRoi };
