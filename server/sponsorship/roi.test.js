/**
 * roi.test.js
 * Unit tests for the ROI estimator.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { estimateRoi } = require('./roi');

test('uses the documented formula with default assumptions', () => {
  const r = estimateRoi({ audience: 1000, cost: 5000 });
  assert.equal(r.label, 'ESTIMATED');
  const e = r.scenarios.expected; // reach 600, 5% -> 30 orders x ₹180 = ₹5,400; (5400*0.35-5000)/5000
  assert.deepEqual([e.reach, e.conversions, e.revenue], [600, 30, 5400]);
  assert.equal(e.roi, -0.622);
  assert.ok(r.scenarios.optimistic.revenue > e.revenue && e.revenue > r.scenarios.conservative.revenue);
});

test('assumptions are editable and validated', () => {
  const r = estimateRoi({ audience: 100, cost: 1000, assumptions: { reachFactor: 1, conversionRate: { expected: 0.5 }, averageOrderValue: 200, contributionMargin: 0.5 } });
  assert.deepEqual(r.scenarios.expected, { reach: 100, conversions: 50, revenue: 10000, roi: 4 });
  assert.throws(() => estimateRoi({ audience: 100, cost: 1, assumptions: { reachFactor: 2 } }), (e) => e.status === 400);
});

test('ROI is undefined, not infinite, when cost is zero', () => {
  assert.equal(estimateRoi({ audience: 100, cost: 0 }).scenarios.expected.roi, null);
});
