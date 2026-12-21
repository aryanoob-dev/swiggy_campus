/**
 * matching.test.js
 * Unit tests for the rule-based sponsor/event matcher.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreMatch, fitsBudget } = require('./matching');

const smallCafe = {
  budget_min: 1000,
  budget_max: 5000,
  preferred_categories: ['Workshop'],
  preferred_cities: ['Pune'],
  objectives: ['ACQUISITION'],
};

const workshop = {
  funding_needed: 4000,
  category: 'Workshop',
  city: 'pune',
  expected_footfall: 120,
  verified_registrations: 110,
  college_status: 'VERIFIED',
};

test('a perfect match scores 100 with a reason per signal', () => {
  const { score, reasons } = scoreMatch(workshop, smallCafe);
  assert.equal(score, 100);
  assert.ok(reasons.includes('Fits your ₹1k–₹5k budget'));
  assert.ok(reasons.includes('Same city: pune'));
});

test('a ₹50,000 fest gets no budget credit from a ₹1k-5k sponsor', () => {
  const fest = { ...workshop, funding_needed: 50000, category: 'Fest', expected_footfall: 2000, verified_registrations: null };
  assert.equal(fitsBudget(fest, smallCafe), false);
  const { score, reasons } = scoreMatch(fest, smallCafe);
  assert.ok(score < 50, `score ${score} should be low`);
  assert.ok(!reasons.some((r) => r.startsWith('Fits')));
});

test('the cheapest package, not total funding, decides budget fit', () => {
  const fest = { ...workshop, funding_needed: 50000, min_package_cash: 3000 };
  assert.equal(fitsBudget(fest, smallCafe), true);
});

test('slightly over budget gets partial credit', () => {
  const over = scoreMatch({ ...workshop, funding_needed: 5500 }, smallCafe);
  const fits = scoreMatch(workshop, smallCafe);
  assert.ok(over.score < fits.score && over.score > fits.score - 35);
  assert.ok(over.reasons.some((r) => r.startsWith('Slightly over budget')));
});
