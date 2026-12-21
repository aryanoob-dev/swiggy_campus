/**
 * config/sponsorship.js
 * Every default the spec leaves open lives here (see docs/ASSUMPTIONS.md).
 * The client reads the public part via GET /api/sponsorship/config, so the
 * values are defined once.
 */

module.exports = {
  EVENT_CATEGORIES: ['Cultural', 'Tech', 'Sports', 'Fest', 'Workshop', 'Other'],

  OBJECTIVES: {
    SALES: 'Drive sales',
    AWARENESS: 'Brand awareness',
    ACQUISITION: 'New customers',
    REPEAT: 'Repeat purchases',
  },

  EVIDENCE_TYPES: {
    COLLEGE_PROOF: 'College / club proof',
    PAST_FOOTFALL: 'Past footfall',
    PAST_SPONSOR: 'Past sponsor',
    REGISTRATIONS: 'Registrations list',
    PHOTO: 'Photos',
    OTHER: 'Other',
  },

  // Helper text shown in the package builder and analytics measurement table.
  // `backing`: TRANSACTION = measured from orders, ESTIMATE = estimated reach + evidence, EVIDENCE = evidence only.
  DELIVERABLE_TYPES: {
    STALL: { label: 'Food stall', backing: 'TRANSACTION', value: 'Direct sales and sampling at the event', measured: 'Sales and transactions (transaction-backed)' },
    LOGO: { label: 'Logo placement', backing: 'ESTIMATE', value: 'Brand visibility on posters and banners', measured: 'Estimated impressions + photo evidence' },
    SOCIAL_MEDIA: { label: 'Social media posts', backing: 'ESTIMATE', value: 'Online reach among students', measured: 'Reach and engagement (screenshots as evidence)' },
    ANNOUNCEMENT: { label: 'Stage announcements', backing: 'ESTIMATE', value: 'Live mentions to the audience', measured: 'Estimated reach + evidence' },
    FUTURE_VISITS: { label: 'Future visits', backing: 'TRANSACTION', value: 'Students visit or order after the event', measured: 'Repeat orders (transaction-backed)' },
    COUPONS: { label: 'Coupons', backing: 'TRANSACTION', value: 'Trackable discounts that bring new customers', measured: 'Coupon redemptions (transaction-backed)' },
    FLYERS: { label: 'Flyers / QR codes', backing: 'ESTIMATE', value: 'Printed promotion with a trackable QR', measured: 'QR scans + estimated distribution' },
    OTHER: { label: 'Other', backing: 'EVIDENCE', value: 'Custom deliverable', measured: 'Agreed evidence' },
  },

  CAMPAIGN_TYPES: {
    COUPON: 'Coupon',
    SPONSORED_MEAL: 'Sponsored meal',
    FOOD_STALL: 'Food stall',
    EVENT_OFFER: 'Event offer',
  },

  BUDGET_SLIDER: { min: 1000, max: 100000 },
  MAX_PACKAGES_PER_EVENT: 3,
  PROPOSAL_EXPIRY_DAYS: 14,

  // Matching weights (sum to 100). Budget "slightly over" = up to this fraction above budget_max.
  MATCH_WEIGHTS: { budget: 35, category: 20, city: 20, audience: 15, credibility: 10 },
  MATCH_BUDGET_TOLERANCE: 0.2,
  // Footfall at or above this counts as "large" (fits AWARENESS); below fits ACQUISITION.
  MATCH_LARGE_AUDIENCE: 1000,

  // ROI estimator: every value is an editable assumption, not a measured figure.
  ROI_DEFAULTS: {
    reachFactor: 0.6, // share of footfall that notices the sponsor
    conversionRate: { conservative: 0.02, expected: 0.05, optimistic: 0.1 },
    averageOrderValue: 180, // campus default, rupees
    contributionMargin: 0.35,
  },
};
