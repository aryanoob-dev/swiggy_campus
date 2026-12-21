/**
 * sponsorship/analytics.js
 * Campaign analytics from the single campaign_metrics table. Every metric carries its
 * period, source and quality (VERIFIED / ESTIMATED). A metric with no rows is reported as
 * unavailable with a reason, never as zero. Realised ROI appears only when attributed sales
 * and cost both exist; otherwise the ROI estimator's output is shown, labelled as an estimate.
 * Demo rows have source DEMO_SAMPLE and make the response carry demo = true.
 */

const express = require('express');
const db = require('../db');
const { ROI_DEFAULTS } = require('../config/sponsorship');
const { requireAuth, requireRole } = require('../auth');
const { estimateRoi } = require('./roi');
const { loadCampaign } = require('./agreements');
const { route, idParam } = require('./util');

const router = express.Router();
const COUNTED = ['COUPON_REDEMPTIONS', 'NEW_CUSTOMERS', 'ORDERS', 'SALES', 'REPEAT_PURCHASES', 'IMPRESSIONS', 'REACH', 'QR_SCANS'];
const SERIES = ['ORDERS', 'COUPON_REDEMPTIONS', 'SALES'];

const UNAVAILABLE_REASON = {
  COUPON_REDEMPTIONS: 'No coupon redemptions have been recorded yet.',
  NEW_CUSTOMERS: 'New-customer counts need Swiggy transaction data, which is not connected for this campaign.',
  ORDERS: 'No orders have been recorded for this campaign yet.',
  SALES: 'Attributed sales have not been recorded yet.',
  REPEAT_PURCHASES: 'Repeat purchases appear after customers reorder, which takes a few weeks.',
  IMPRESSIONS: 'No impressions estimate has been added yet.',
  REACH: 'No reach estimate has been added yet.',
  QR_SCANS: 'No QR scans have been recorded yet.',
};

const METRIC_ROWS = `
  SELECT m.campaign_id, m.metric_name, m.value::float AS value, m.source, m.quality,
         to_char(m.period_start, 'YYYY-MM-DD') AS period_start, to_char(m.period_end, 'YYYY-MM-DD') AS period_end
  FROM campaign_metrics m`;

/** One KPI per metric: summed value, period, sources and quality, or { available: false, reason }. */
function buildKpis(rows) {
  const kpis = {};
  for (const name of COUNTED) {
    const own = rows.filter((r) => r.metric_name === name);
    if (own.length === 0) {
      kpis[name] = { available: false, reason: UNAVAILABLE_REASON[name] };
      continue;
    }
    const starts = own.map((r) => r.period_start).filter(Boolean).sort();
    const ends = own.map((r) => r.period_end).filter(Boolean).sort();
    kpis[name] = {
      available: true,
      value: own.reduce((sum, r) => sum + r.value, 0),
      quality: own.every((r) => r.quality === 'VERIFIED') ? 'VERIFIED' : 'ESTIMATED',
      sources: [...new Set(own.map((r) => r.source))],
      period_start: starts[0] || null,
      period_end: ends[ends.length - 1] || null,
    };
  }
  return kpis;
}

/** Daily points (rows covering a single day), summed across campaigns, oldest first. */
function buildSeries(rows) {
  const series = {};
  for (const name of SERIES) {
    const byDate = new Map();
    for (const r of rows) {
      if (r.metric_name === name && r.period_start && r.period_start === r.period_end) {
        byDate.set(r.period_start, (byDate.get(r.period_start) || 0) + r.value);
      }
    }
    series[name] = [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
  }
  return series;
}

/**
 * Realised ROI = (attributed sales x assumed margin - cost) / cost, only when both exist.
 * Always quality ESTIMATED because the margin is an assumption. Otherwise the estimator's expected scenario.
 */
function buildRoi(kpis, cost, audience) {
  if (kpis.SALES.available && cost > 0) {
    const roi = (kpis.SALES.value * ROI_DEFAULTS.contributionMargin - cost) / cost;
    return {
      kind: 'REALISED', value: Math.round(roi * 1000) / 1000, quality: 'ESTIMATED', cost,
      note: `Attributed sales and cost are recorded; the ${Math.round(ROI_DEFAULTS.contributionMargin * 100)}% contribution margin is an assumption.`,
    };
  }
  const expected = audience > 0 ? estimateRoi({ audience, cost }).scenarios.expected : null;
  return {
    kind: 'ESTIMATE', value: expected ? expected.roi : null, quality: 'ESTIMATED', cost,
    note: 'No attributed sales yet. This is the estimator\'s expected scenario, not a measured result.',
  };
}

const isDemo = (rows) => rows.some((r) => r.source === 'DEMO_SAMPLE');

/** Rolls a set of campaigns up into KPIs, daily series, spend and ROI. */
async function rollup(campaignRows, rows) {
  const agreementIds = [...new Set(campaignRows.map((c) => c.agreement_id))];
  const cost = campaignRows.length === 0 ? 0 : (await db.query(
    `SELECT COALESCE(SUM(a.final_cash + a.final_inkind_value), 0)::int AS cost,
            COALESCE(SUM(COALESCE(e.verified_registrations, e.expected_footfall)), 0)::int AS audience
     FROM agreements a JOIN proposals p ON p.id = a.proposal_id JOIN events e ON e.id = p.event_id
     WHERE a.id = ANY($1)`,
    [agreementIds]
  )).rows[0];
  const kpis = buildKpis(rows);
  return {
    demo: isDemo(rows),
    kpis,
    series: buildSeries(rows),
    spend: campaignRows.length ? cost.cost : 0,
    roi: buildRoi(kpis, campaignRows.length ? cost.cost : 0, campaignRows.length ? cost.audience : 0),
    campaigns: campaignRows.map((c) => {
      const own = buildKpis(rows.filter((r) => r.campaign_id === c.id));
      return {
        id: c.id, title: c.title, type: c.type, status: c.status, event_name: c.event_name, agreement_id: c.agreement_id,
        orders: own.ORDERS.available ? own.ORDERS.value : null,
        sales: own.SALES.available ? own.SALES.value : null,
      };
    }),
  };
}

/** Campaigns (with event name) for a scope SQL fragment, plus all their metric rows. */
async function loadScope(whereSql, param) {
  const campaigns = (await db.query(
    `SELECT c.id, c.agreement_id, c.title, c.type, c.status, e.name AS event_name
     FROM campaigns c JOIN agreements a ON a.id = c.agreement_id JOIN proposals p ON p.id = a.proposal_id
     JOIN events e ON e.id = p.event_id JOIN restaurants r ON r.id = p.restaurant_id
     WHERE ${whereSql} ORDER BY c.id`,
    [param]
  )).rows;
  const rows = campaigns.length
    ? (await db.query(`${METRIC_ROWS} WHERE m.campaign_id = ANY($1)`, [campaigns.map((c) => c.id)])).rows
    : [];
  return { campaigns, rows };
}

// GET /api/campaigns/:id/analytics — either party of the agreement
router.get('/campaigns/:id/analytics', requireAuth, requireRole('customer', 'restaurant'), route(async (req, res) => {
  const c = await loadCampaign(db, idParam(req.params.id), req.user);
  const rows = (await db.query(`${METRIC_ROWS} WHERE m.campaign_id = $1`, [c.id])).rows;
  const agreement = (await db.query(
    `SELECT a.id, a.status, a.final_cash, a.final_inkind_description, a.final_inkind_value,
            e.name AS event_name, COALESCE(e.verified_registrations, e.expected_footfall) AS audience,
            e.verified_registrations IS NOT NULL AS audience_verified,
            r.name AS restaurant_name, op.club_name
     FROM agreements a JOIN proposals p ON p.id = a.proposal_id JOIN events e ON e.id = p.event_id
     JOIN restaurants r ON r.id = p.restaurant_id LEFT JOIN organiser_profiles op ON op.user_id = e.organiser_id
     WHERE a.id = $1`,
    [c.agreement_id]
  )).rows[0];
  const deliverables = (await db.query(
    'SELECT id, type, description, quantity, owner, status, evidence_required FROM deliverables WHERE agreement_id = $1 ORDER BY id',
    [c.agreement_id]
  )).rows;

  const kpis = buildKpis(rows);
  const cost = agreement.final_cash + agreement.final_inkind_value;
  return res.json({
    campaign: { id: c.id, title: c.title, type: c.type, status: c.status, coupon_code: c.coupon_code, start_date: c.start_date, end_date: c.end_date },
    agreement,
    demo: isDemo(rows),
    kpis,
    series: buildSeries(rows),
    spend: cost,
    roi: buildRoi(kpis, cost, agreement.audience),
    deliverables,
  });
}));

// GET /api/restaurant/analytics — rollup across the restaurant's campaigns
router.get('/restaurant/analytics', requireAuth, requireRole('restaurant'), route(async (req, res) => {
  const { campaigns, rows } = await loadScope('r.owner_id = $1', req.user.id);
  return res.json({
    ...(await rollup(campaigns, rows)),
    live_campaigns: campaigns.filter((c) => c.status === 'LIVE').length,
  });
}));

// GET /api/organiser/analytics — reach and outcomes of the organiser's sponsorships
router.get('/organiser/analytics', requireAuth, requireRole('customer'), route(async (req, res) => {
  const { campaigns, rows } = await loadScope('e.organiser_id = $1', req.user.id);
  const secured = (await db.query(
    `SELECT COALESCE(SUM(a.final_cash), 0)::int AS cash, COALESCE(SUM(a.final_inkind_value), 0)::int AS inkind,
            COUNT(*)::int AS agreements
     FROM agreements a JOIN proposals p ON p.id = a.proposal_id JOIN events e ON e.id = p.event_id
     WHERE e.organiser_id = $1 AND a.status NOT IN ('AWAITING_CONFIRMATION', 'CANCELLED')`,
    [req.user.id]
  )).rows[0];
  return res.json({
    ...(await rollup(campaigns, rows)),
    secured_cash: secured.cash,
    secured_inkind: secured.inkind,
    agreements: secured.agreements,
  });
}));

module.exports = { router, buildKpis, buildRoi };
