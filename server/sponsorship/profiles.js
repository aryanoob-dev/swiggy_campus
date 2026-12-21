/**
 * sponsorship/profiles.js
 * Onboarding and sponsor discovery: module config, the caller's profile, colleges,
 * organiser profile, sponsor budget / preferences, and the sponsor list students browse.
 */

const express = require('express');
const db = require('../db');
const config = require('../config/sponsorship');
const { requireAuth, requireRole } = require('../auth');
const { scoreMatch, fitsBudget } = require('./matching');
const { EVENT_SELECT } = require('./events');
const { httpError, route, str, int, idParam, ownRestaurantId } = require('./util');

const router = express.Router();

// GET /api/sponsorship/config — enums and helper text, so the client never hardcodes them
router.get('/sponsorship/config', (req, res) => {
  const { MATCH_WEIGHTS, MATCH_BUDGET_TOLERANCE, MATCH_LARGE_AUDIENCE, ...publicConfig } = config;
  return res.json(publicConfig);
});

/**
 * GET /api/sponsorship/me
 * customer   -> { role, organiserProfile: {...college} | null }
 * restaurant -> { role, restaurant, sponsorProfile | null }
 * verifier   -> { role }
 */
router.get('/sponsorship/me', requireAuth, async (req, res) => {
  try {
    const { id, role } = req.user;

    if (role === 'customer') {
      const result = await db.query(
        `SELECT op.club_name, op.bio, c.id AS college_id, c.name AS college_name, c.city,
                c.verification_status AS college_status
         FROM organiser_profiles op JOIN colleges c ON c.id = op.college_id
         WHERE op.user_id = $1`,
        [id]
      );
      return res.json({ role, organiserProfile: result.rows[0] || null });
    }

    if (role === 'restaurant') {
      const result = await db.query(
        `SELECT r.id, r.name, r.location, sp.budget_min, sp.budget_max, sp.preferred_categories,
                sp.preferred_cities, sp.objectives, sp.open_to_sponsorship, sp.about,
                sp.restaurant_id IS NOT NULL AS has_profile
         FROM restaurants r LEFT JOIN sponsor_profiles sp ON sp.restaurant_id = r.id
         WHERE r.owner_id = $1 LIMIT 1`,
        [id]
      );
      const row = result.rows[0];
      if (!row) return res.json({ role, restaurant: null, sponsorProfile: null });
      const { has_profile, budget_min, budget_max, preferred_categories, preferred_cities,
        objectives, open_to_sponsorship, about, ...restaurant } = row;
      return res.json({
        role,
        restaurant,
        sponsorProfile: has_profile
          ? { budget_min, budget_max, preferred_categories, preferred_cities, objectives, open_to_sponsorship, about }
          : null,
      });
    }

    return res.json({ role });
  } catch (err) {
    console.error('Sponsorship me error:', err);
    return res.status(500).json({ error: 'Failed to load sponsorship profile' });
  }
});

// GET /api/colleges — verified colleges plus the caller's own pending ones
router.get('/colleges', requireAuth, route(async (req, res) => {
  const result = await db.query(
    `SELECT id, name, city, location, verification_status FROM colleges
     WHERE verification_status = 'VERIFIED' OR created_by = $1 ORDER BY name`,
    [req.user.id]
  );
  return res.json(result.rows);
}));

// POST /api/colleges — add a college; it stays PENDING until a verifier approves it
router.post('/colleges', requireAuth, requireRole('customer'), route(async (req, res) => {
  const name = str(req.body.name, 150);
  const city = str(req.body.city, 100);
  if (!name || !city) throw httpError(400, 'College name and city are required');
  const result = await db.query(
    `INSERT INTO colleges (name, city, location, created_by) VALUES ($1, $2, $3, $4)
     RETURNING id, name, city, location, verification_status`,
    [name, city, str(req.body.location, 200) || null, req.user.id]
  );
  return res.status(201).json(result.rows[0]);
}));

// POST /api/sponsorship/organiser-profile — create or update { collegeId, clubName, bio }
router.post('/sponsorship/organiser-profile', requireAuth, requireRole('customer'), route(async (req, res) => {
  const collegeId = int(req.body.collegeId, 1);
  const clubName = str(req.body.clubName, 120);
  if (!clubName) throw httpError(400, 'Club name is required');
  const college = collegeId && (await db.query(
    "SELECT id FROM colleges WHERE id = $1 AND (verification_status = 'VERIFIED' OR created_by = $2)",
    [collegeId, req.user.id]
  )).rows[0];
  if (!college) throw httpError(400, 'Choose a college');
  await db.query(
    `INSERT INTO organiser_profiles (user_id, college_id, club_name, bio) VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET college_id = EXCLUDED.college_id, club_name = EXCLUDED.club_name, bio = EXCLUDED.bio`,
    [req.user.id, collegeId, clubName, str(req.body.bio) || null]
  );
  return res.json({ ok: true });
}));

// PUT /api/sponsorship/sponsor-profile — budget range, preferences and objectives
router.put('/sponsorship/sponsor-profile', requireAuth, requireRole('restaurant'), route(async (req, res) => {
  const restaurantId = await ownRestaurantId(req.user.id);
  const budgetMin = int(req.body.budgetMin, 0);
  const budgetMax = int(req.body.budgetMax, 1);
  if (budgetMin === null || budgetMax === null || budgetMax < budgetMin) {
    throw httpError(400, 'Budget must be whole rupees with maximum at least the minimum');
  }
  const pick = (list, allowed) => (Array.isArray(list) ? [...new Set(list)].filter((x) => allowed.includes(x)) : []);
  const categories = pick(req.body.preferredCategories, config.EVENT_CATEGORIES);
  const objectives = pick(req.body.objectives, Object.keys(config.OBJECTIVES));
  const cities = Array.isArray(req.body.preferredCities)
    ? [...new Set(req.body.preferredCities.map((c) => str(c, 100)).filter(Boolean))].slice(0, 20)
    : [];
  await db.query(
    `INSERT INTO sponsor_profiles (restaurant_id, budget_min, budget_max, preferred_categories, preferred_cities,
                                   objectives, open_to_sponsorship, about)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (restaurant_id) DO UPDATE SET budget_min = EXCLUDED.budget_min, budget_max = EXCLUDED.budget_max,
       preferred_categories = EXCLUDED.preferred_categories, preferred_cities = EXCLUDED.preferred_cities,
       objectives = EXCLUDED.objectives, open_to_sponsorship = EXCLUDED.open_to_sponsorship, about = EXCLUDED.about`,
    [restaurantId, budgetMin, budgetMax, categories, cities, objectives, req.body.openToSponsorship !== false,
      str(req.body.about) || null]
  );
  return res.json({ ok: true });
}));

// Sponsor card data: profile + past sponsorship count + rating computed from reviews
const SPONSOR_SELECT = `
  SELECT r.id AS restaurant_id, r.name, r.cuisine, r.location, r.image_url, r.owner_id,
         sp.budget_min, sp.budget_max, sp.preferred_categories, sp.preferred_cities, sp.objectives, sp.about,
         (SELECT COUNT(*)::int FROM agreements a JOIN proposals p ON p.id = a.proposal_id
          WHERE p.restaurant_id = r.id AND a.status NOT IN ('AWAITING_CONFIRMATION','CANCELLED')) AS past_sponsorships,
         (SELECT ROUND(AVG(rv.rating), 1) FROM reviews rv WHERE rv.reviewee_id = r.owner_id) AS rating_avg,
         (SELECT COUNT(*)::int FROM reviews rv WHERE rv.reviewee_id = r.owner_id) AS rating_count
  FROM restaurants r JOIN sponsor_profiles sp ON sp.restaurant_id = r.id`;

/**
 * GET /api/sponsors — sponsors for students. Query: city, category, q, eventId, budgetFits, limit.
 * With eventId (one of the caller's events) each sponsor gets { match, fits_budget } and the list is ranked.
 */
router.get('/sponsors', requireAuth, requireRole('customer'), route(async (req, res) => {
  const where = ['sp.open_to_sponsorship'];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replaceAll('?', `$${params.length}`));
  };
  if (req.query.city) add('LOWER(?) = ANY(SELECT LOWER(x) FROM unnest(sp.preferred_cities) x)', str(req.query.city, 100));
  if (req.query.category) add('? = ANY(sp.preferred_categories)', str(req.query.category, 50));
  if (req.query.q) add("(r.name ILIKE '%' || ? || '%' OR r.cuisine ILIKE '%' || ? || '%')", str(req.query.q, 100));

  let sponsors = (await db.query(`${SPONSOR_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.name`, params)).rows;

  if (req.query.eventId) {
    const event = (await db.query(`${EVENT_SELECT} WHERE e.id = $1 AND e.organiser_id = $2`,
      [idParam(req.query.eventId), req.user.id])).rows[0];
    if (!event) throw httpError(404, 'Event not found');
    sponsors = sponsors
      .map((s) => ({ ...s, fits_budget: fitsBudget(event, s), match: scoreMatch(event, s) }))
      .filter((s) => req.query.budgetFits !== 'true' || s.fits_budget)
      .sort((a, b) => b.match.score - a.match.score);
  }
  const limit = int(req.query.limit, 1);
  return res.json(limit ? sponsors.slice(0, limit) : sponsors);
}));

// GET /api/sponsors/:restaurantId — one sponsor's public profile
router.get('/sponsors/:restaurantId', requireAuth, route(async (req, res) => {
  const sponsor = (await db.query(`${SPONSOR_SELECT} WHERE r.id = $1`, [idParam(req.params.restaurantId)])).rows[0];
  if (!sponsor) throw httpError(404, 'Sponsor not found');
  return res.json(sponsor);
}));

module.exports = router;
