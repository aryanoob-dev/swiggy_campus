/**
 * seed.sponsorship.js
 * Idempotent demo data for the Campus Connect sponsorship module. Run AFTER seed.js
 * (it reuses the seeded student and restaurant owners). Safe to run repeatedly.
 * Seeds: verifier, colleges, organiser profiles, sponsor budgets, events across statuses
 * with evidence, Bronze/Silver/Gold packages, and proposals in three states
 * (fresh, mid-negotiation with 3 versions, accepted). Agreements beyond "accepted",
 * campaigns and DEMO_SAMPLE metrics come in Phase D.
 * Evidence links point at example.org placeholders: they are demo data, not real documents.
 */

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const DEMO_PASSWORD = 'password123';

const COLLEGES = [
  { key: 'coep', name: 'College of Engineering Pune', city: 'Pune', location: 'Shivajinagar', verified: true },
  { key: 'iitb', name: 'IIT Bombay', city: 'Mumbai', location: 'Powai', verified: true },
  { key: 'nitk', name: 'NIT Karnataka', city: 'Surathkal', location: 'NH 66', verified: false },
];

// student@campus.com already exists (seed.js); the other two are created here.
const ORGANISERS = [
  { email: 'student@campus.com', name: 'Aarav Sharma', college: 'coep', club: 'Cultural Committee', bio: 'We run Mind Spark, the annual cultural fest.' },
  { email: 'ananya@campus.com', name: 'Ananya Iyer', college: 'iitb', club: 'Tech Club', bio: 'Hackathons and robotics workshops.' },
  { email: 'kabir@campus.com', name: 'Kabir Singh', college: 'nitk', club: 'Sports Council', bio: 'Inter-college football and athletics.' },
];

// Varied budgets so discovery has small, mid and large sponsors.
const SPONSORS = [
  { owner: 'owner1@campus.com', min: 20000, max: 80000, categories: ['Fest', 'Cultural'], cities: ['Pune', 'Mumbai'], objectives: ['AWARENESS', 'SALES'], about: 'Big on fests: we bring a live biryani counter.' },
  { owner: 'owner2@campus.com', min: 5000, max: 20000, categories: ['Tech', 'Workshop'], cities: ['Pune'], objectives: ['ACQUISITION', 'REPEAT'], about: 'Breakfast partner for hackathons.' },
  { owner: 'owner3@campus.com', min: 3000, max: 15000, categories: ['Cultural', 'Fest'], cities: ['Mumbai', 'Pune'], objectives: ['ACQUISITION'], about: 'Momos for every late-night rehearsal.' },
  { owner: 'owner4@campus.com', min: 8000, max: 30000, categories: ['Sports', 'Fest'], cities: ['Surathkal', 'Pune'], objectives: ['SALES', 'AWARENESS'], about: 'Pizza for the whole squad.' },
  { owner: 'owner5@campus.com', min: 1000, max: 5000, categories: ['Workshop', 'Tech', 'Cultural'], cities: ['Pune'], objectives: ['ACQUISITION', 'REPEAT'], about: 'Small cafe, big on students. Coupons and chai.' },
];

// Event dates are offsets from today so the demo never shows past events.
const EVENTS = [
  { organiser: 'student@campus.com', name: 'Mind Spark 2027', category: 'Fest', city: 'Pune', venue: 'COEP Main Ground', days: 54, footfall: 2000, verified: 1650, funding: 50000, status: 'VERIFIED',
    description: 'Three-day cultural fest with dance, music and food courts.', audience: 'Mostly UG students, 18-22, from 30+ Pune colleges' },
  { organiser: 'student@campus.com', name: 'Open Mic Evening', category: 'Cultural', city: 'Pune', venue: 'Central Lawn', days: 20, footfall: 150, verified: null, funding: 4500, status: 'VERIFIED',
    description: 'Poetry, stand-up and acoustic sets on a Friday evening.', audience: 'COEP students, mostly first and second year' },
  { organiser: 'student@campus.com', name: 'Rhythm Night', category: 'Cultural', city: 'Pune', venue: 'Auditorium', days: 75, footfall: 600, verified: null, funding: 8000, status: 'VERIFIED',
    description: 'Inter-college band competition.', audience: 'UG and PG students' },
  { organiser: 'student@campus.com', name: 'Pune Design Meetup', category: 'Workshop', city: 'Pune', venue: 'Design Lab', days: 40, footfall: 80, verified: null, funding: 4000, status: 'DRAFT',
    description: 'Hands-on UI/UX session.', audience: 'Design and CS students' },
  { organiser: 'ananya@campus.com', name: 'CodeSprint Hackathon', category: 'Tech', city: 'Mumbai', venue: 'IITB KReSIT', days: 41, footfall: 300, verified: 280, funding: 15000, status: 'VERIFIED',
    description: '24-hour hackathon with mentors from startups.', audience: 'Engineering students, 19-23' },
  { organiser: 'ananya@campus.com', name: 'Startup Founders Workshop', category: 'Workshop', city: 'Mumbai', venue: 'SJMSOM Hall', days: 30, footfall: 120, verified: null, funding: 3000, status: 'VERIFIED',
    description: 'Founders talk about building on campus.', audience: 'Entrepreneurship cell members' },
  { organiser: 'ananya@campus.com', name: 'Robotics Expo', category: 'Tech', city: 'Mumbai', venue: 'Convocation Hall', days: 60, footfall: 800, verified: 750, funding: 20000, status: 'VERIFIED',
    description: 'Student robotics projects and competitions.', audience: 'School and college students, families' },
  { organiser: 'student@campus.com', name: 'Winter Quiz Night', category: 'Cultural', city: 'Pune', venue: 'Seminar Hall', days: -21, footfall: 180, verified: 170, funding: 2000, status: 'CLOSED',
    description: 'Inter-department quiz that ran last month.', audience: 'COEP students' },
  { organiser: 'kabir@campus.com', name: 'Inter-NIT Football Cup', category: 'Sports', city: 'Surathkal', venue: 'NITK Stadium', days: 45, footfall: 1500, verified: null, funding: 25000, status: 'PENDING_VERIFICATION',
    description: 'Football tournament with 16 NIT teams.', audience: 'Students and players from 16 NITs' },
];

// Deliverable shorthand: [type, description, quantity, owner]
const d = (type, description, quantity = null, owner = 'ORGANISER') => ({
  type, description, quantity, owner, due_date: null, evidence_required: true,
});

// Small tiers (₹1,500-₹5,000) so a ₹1k-5k sponsor still has options, plus large ones.
const PACKAGES = {
  'Mind Spark 2027': [
    { name: 'Bronze', cash: 3000, deliverables: [d('COUPONS', 'Discount coupons in every welcome kit', 500), d('FLYERS', 'QR flyers at the food court', 300)] },
    { name: 'Silver', cash: 15000, deliverables: [d('STALL', 'Food stall for all 3 days', 1, 'RESTAURANT'), d('LOGO', 'Logo on main stage banner'), d('SOCIAL_MEDIA', 'Instagram posts on the fest page', 3)] },
    { name: 'Gold', cash: 40000, inkind: '200 meal boxes for volunteers', inkindValue: 20000,
      deliverables: [d('STALL', 'Prime food stall near main stage', 1, 'RESTAURANT'), d('LOGO', 'Title sponsor logo on all posters'), d('ANNOUNCEMENT', 'Stage announcements each evening', 6), d('SOCIAL_MEDIA', 'Dedicated sponsor reel', 1), d('COUPONS', 'App coupons for all attendees', 2000)] },
  ],
  'Open Mic Evening': [
    { name: 'Chai Partner', cash: 2000, deliverables: [d('ANNOUNCEMENT', 'Shout-out between sets', 3), d('COUPONS', 'Coupons for the audience', 150)] },
    { name: 'Headline', cash: 4500, deliverables: [d('LOGO', 'Logo on the stage backdrop'), d('SOCIAL_MEDIA', 'Event poster with your logo', 2), d('COUPONS', 'Coupons for the audience', 150)] },
  ],
  'Rhythm Night': [
    { name: 'Bronze', cash: 2500, deliverables: [d('FLYERS', 'QR flyers on every seat', 600)] },
    { name: 'Silver', cash: 8000, deliverables: [d('STALL', 'Snack stall in the foyer', 1, 'RESTAURANT'), d('LOGO', 'Logo on tickets'), d('ANNOUNCEMENT', 'Mention before each band', 8)] },
  ],
  'CodeSprint Hackathon': [
    { name: 'Breakfast Partner', cash: 5000, inkind: '300 breakfast boxes', inkindValue: 9000, deliverables: [d('LOGO', 'Logo on hacker badges'), d('SOCIAL_MEDIA', 'Thank-you post', 1)] },
    { name: 'Title Partner', cash: 15000, deliverables: [d('LOGO', 'Title logo on all hackathon material'), d('SOCIAL_MEDIA', 'Sponsor posts before and after', 4), d('COUPONS', 'Late-night order coupons', 300), d('ANNOUNCEMENT', 'Opening ceremony mention', 1)] },
  ],
  'Startup Founders Workshop': [
    { name: 'Coffee Partner', cash: 1500, deliverables: [d('ANNOUNCEMENT', 'Mention at the start', 1), d('COUPONS', 'Coupons for attendees', 120)] },
    { name: 'Lead Partner', cash: 3000, deliverables: [d('LOGO', 'Logo on slides and certificates'), d('COUPONS', 'Coupons for attendees', 120)] },
  ],
  'Winter Quiz Night': [
    { name: 'Chai Partner', cash: 2000, deliverables: [d('ANNOUNCEMENT', 'Shout-outs between rounds', 3), d('COUPONS', 'Coupons for participants', 150)] },
  ],
  'Robotics Expo': [
    { name: 'Supporter', cash: 5000, deliverables: [d('FLYERS', 'QR flyers at the entrance', 800)] },
    { name: 'Presenting Partner', cash: 20000, deliverables: [d('STALL', 'Food stall for both days', 1, 'RESTAURANT'), d('LOGO', 'Logo on entry arch'), d('SOCIAL_MEDIA', 'Posts on the expo page', 3)] },
  ],
};

const SPONSORSHIP_TABLES =
  'notifications, reviews, campaign_metrics, campaigns, deliverable_evidence, deliverables, agreements, ' +
  'offer_versions, proposals, sponsorship_packages, event_evidence, events, sponsor_profiles, ' +
  'organiser_profiles, colleges';

async function seed() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(`TRUNCATE TABLE ${SPONSORSHIP_TABLES} RESTART IDENTITY CASCADE`);

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const upsertUser = async (name, email, role) => {
      const result = await client.query(
        `INSERT INTO users (name, email, phone, password_hash, role)
         VALUES ($1, $2, '9000000000', $3, $4)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role
         RETURNING id`,
        [name, email, passwordHash, role]
      );
      return result.rows[0].id;
    };

    const verifierId = await upsertUser('Swiggy Reviewer', 'verifier@campus.com', 'verifier');

    const collegeIds = {};
    for (const c of COLLEGES) {
      const result = await client.query(
        `INSERT INTO colleges (name, city, location, verification_status, verified_by, verified_at)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [c.name, c.city, c.location, c.verified ? 'VERIFIED' : 'PENDING',
          c.verified ? verifierId : null, c.verified ? new Date() : null]
      );
      collegeIds[c.key] = result.rows[0].id;
    }

    for (const o of ORGANISERS) {
      const userId = await upsertUser(o.name, o.email, 'customer');
      await client.query(
        'INSERT INTO organiser_profiles (user_id, college_id, club_name, bio) VALUES ($1, $2, $3, $4)',
        [userId, collegeIds[o.college], o.club, o.bio]
      );
    }

    const userIds = {};
    for (const o of ORGANISERS) {
      userIds[o.email] = (await client.query('SELECT id FROM users WHERE email = $1', [o.email])).rows[0].id;
    }
    const eventIds = {};
    for (const e of EVENTS) {
      const organiser = ORGANISERS.find((o) => o.email === e.organiser);
      const result = await client.query(
        `INSERT INTO events (organiser_id, college_id, name, description, category, venue, city, event_date,
                             expected_footfall, verified_registrations, funding_needed, audience_notes, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_DATE + $8::int, $9, $10, $11, $12, $13) RETURNING id`,
        [userIds[e.organiser], collegeIds[organiser.college], e.name, e.description, e.category, e.venue, e.city,
          e.days, e.footfall, e.verified, e.funding, e.audience, e.status]
      );
      eventIds[e.name] = result.rows[0].id;
      if (e.status === 'DRAFT') continue;
      const reviewed = e.status === 'VERIFIED' || e.status === 'CLOSED';
      const slug = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const evidence = [
        ['COLLEGE_PROOF', 'Club letter signed by faculty advisor'],
        ['PAST_FOOTFALL', 'Last year attendance report'],
        ['PHOTO', 'Photos from the previous edition'],
      ];
      if (e.verified) evidence.push(['REGISTRATIONS', 'Registration export']);
      for (const [type, title] of evidence) {
        await client.query(
          `INSERT INTO event_evidence (event_id, type, title, url, review_status, reviewed_by)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [result.rows[0].id, type, title, `https://example.org/demo-evidence/${slug}/${type.toLowerCase()}`,
            reviewed ? 'APPROVED' : 'PENDING', reviewed ? verifierId : null]
        );
      }
    }

    for (const s of SPONSORS) {
      const result = await client.query(
        `INSERT INTO sponsor_profiles
           (restaurant_id, budget_min, budget_max, preferred_categories, preferred_cities, objectives, about)
         SELECT r.id, $2, $3, $4, $5, $6, $7
         FROM restaurants r JOIN users u ON u.id = r.owner_id WHERE u.email = $1`,
        [s.owner, s.min, s.max, s.categories, s.cities, s.objectives, s.about]
      );
      if (result.rowCount !== 1) throw new Error(`Restaurant for ${s.owner} not found. Run seed.js first.`);
    }

    const packageIds = {};
    for (const [eventName, tiers] of Object.entries(PACKAGES)) {
      for (const t of tiers) {
        const result = await client.query(
          `INSERT INTO sponsorship_packages (event_id, name, cash_amount, inkind_description, inkind_value, deliverables)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [eventIds[eventName], t.name, t.cash, t.inkind || null, t.inkindValue || 0, JSON.stringify(t.deliverables)]
        );
        packageIds[`${eventName}/${t.name}`] = { id: result.rows[0].id, ...t };
      }
    }

    // Proposals: each step is [role, action, cash, deliverables, message]; history is append-only.
    const ownerId = async (email) => (await client.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
    const restaurantOf = async (email) =>
      (await client.query('SELECT r.id FROM restaurants r JOIN users u ON u.id = r.owner_id WHERE u.email = $1', [email])).rows[0].id;
    const PROPOSALS = [
      { pkg: 'Mind Spark 2027/Bronze', organiser: 'student@campus.com', owner: 'owner5@campus.com', status: 'PROPOSAL_SENT',
        steps: [['ORGANISER', 'PROPOSE', null, null, 'Hi Chai & Chill! 2,000 students, and your coupons in every welcome kit.']] },
      { pkg: 'CodeSprint Hackathon/Title Partner', organiser: 'ananya@campus.com', owner: 'owner2@campus.com', status: 'NEGOTIATION',
        steps: [
          ['ORGANISER', 'PROPOSE', null, null, 'Title partner for CodeSprint: 280 verified registrations.'],
          ['RESTAURANT', 'COUNTER', 10000, (dl) => dl.filter((x) => x.type !== 'ANNOUNCEMENT'), 'We can do ₹10,000 without the opening mention.'],
          ['ORGANISER', 'COUNTER', 12000, (dl) => dl, 'Meet at ₹12,000 with the opening mention back in?'],
        ] },
      { pkg: 'Rhythm Night/Silver', organiser: 'student@campus.com', owner: 'owner3@campus.com', status: 'ACCEPTED',
        steps: [
          ['ORGANISER', 'PROPOSE', null, null, 'Momos at Rhythm Night?'],
          ['RESTAURANT', 'ACCEPT', null, null, 'Deal! Looking forward to it.'],
        ] },
      { pkg: 'Robotics Expo/Presenting Partner', organiser: 'ananya@campus.com', owner: 'owner2@campus.com', status: 'ACCEPTED', live: true,
        steps: [
          ['ORGANISER', 'PROPOSE', null, null, 'Presenting partner for Robotics Expo?'],
          ['RESTAURANT', 'ACCEPT', null, null, 'Yes, let us run a coupon campaign with it.'],
        ] },
      { pkg: 'Winter Quiz Night/Chai Partner', organiser: 'student@campus.com', owner: 'owner5@campus.com', status: 'ACCEPTED', completed: true,
        steps: [
          ['ORGANISER', 'PROPOSE', null, null, 'Chai for the quiz night?'],
          ['RESTAURANT', 'ACCEPT', null, null, 'Happy to.'],
        ] },
    ];
    const agreementIds = {};
    for (const pr of PROPOSALS) {
      const pkg = packageIds[pr.pkg];
      const orgId = await ownerId(pr.organiser);
      const restOwnerId = await ownerId(pr.owner);
      const proposal = await client.query(
        `INSERT INTO proposals (event_id, restaurant_id, package_id, initiated_by, status, expires_at)
         VALUES ((SELECT event_id FROM sponsorship_packages WHERE id = $1), $2, $1, 'ORGANISER', $3, NOW() + INTERVAL '14 days')
         RETURNING id`,
        [pkg.id, await restaurantOf(pr.owner), pr.status]
      );
      const proposalId = proposal.rows[0].id;
      let terms = { cash: pkg.cash, inkind: pkg.inkind || null, inkindValue: pkg.inkindValue || 0, deliverables: pkg.deliverables };
      let offerId = null;
      for (const [i, [role, action, cash, editDeliverables, message]] of pr.steps.entries()) {
        if (cash !== null) terms = { ...terms, cash };
        // counters edit the ORIGINAL package list so a removed item can come back in a later version
        if (editDeliverables) terms = { ...terms, deliverables: editDeliverables(pkg.deliverables) };
        const acceptedOfferId = offerId;
        offerId = (await client.query(
          `INSERT INTO offer_versions (proposal_id, version_no, sender_role, sender_id, cash_amount, inkind_description,
                                       inkind_value, deliverables, message, action, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW() - make_interval(hours => $11)) RETURNING id`,
          [proposalId, i + 1, role, role === 'ORGANISER' ? orgId : restOwnerId, terms.cash, terms.inkind, terms.inkindValue,
            JSON.stringify(terms.deliverables), message, action, (pr.steps.length - i) * 20]
        )).rows[0].id;
        if (action === 'ACCEPT') {
          await client.query(
            `INSERT INTO agreements (proposal_id, final_offer_id, final_cash, final_inkind_description, final_inkind_value)
             VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [proposalId, acceptedOfferId, terms.cash, terms.inkind, terms.inkindValue]
          ).then((r) => { agreementIds[pr.pkg] = { id: r.rows[0].id, terms, orgId, restOwnerId, pr }; });
        }
      }
      await client.query('UPDATE proposals SET current_offer_id = $1 WHERE id = $2', [offerId, proposalId]);
      const lastRole = pr.steps[pr.steps.length - 1][0];
      await client.query('INSERT INTO notifications (user_id, title, link) VALUES ($1, $2, $3)', [
        lastRole === 'ORGANISER' ? restOwnerId : orgId,
        pr.status === 'ACCEPTED' ? `Proposal accepted: ${pr.pkg.split('/')[0]}` : `Your turn: ${pr.pkg.split('/')[0]}`,
        `/campus/proposals/${proposalId}`,
      ]);
    }

    // Demo campaign state. Every metric is DEMO_SAMPLE data, labelled as such in the UI.
    const deliverable = (agreementId, d0, status) => client.query(
      `INSERT INTO deliverables (agreement_id, type, description, quantity, owner, evidence_required, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [agreementId, d0.type, d0.description, d0.quantity, d0.owner, d0.evidence_required, status]
    ).then((r) => r.rows[0].id);
    const evidence = (deliverableId, uploader, link, status, note) => client.query(
      `INSERT INTO deliverable_evidence (deliverable_id, uploader_id, link_url, note, review_status, reviewer_note)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [deliverableId, uploader, link, 'Demo evidence', status, note || null]
    );
    const metric = (campaignId, name, value, quality, daysAgoStart, daysAgoEnd) => client.query(
      `INSERT INTO campaign_metrics (campaign_id, metric_name, value, source, quality, period_start, period_end)
       VALUES ($1, $2, $3, 'DEMO_SAMPLE', $4, CURRENT_DATE - $5::int, CURRENT_DATE - $6::int)`,
      [campaignId, name, value, quality, daysAgoStart, daysAgoEnd]
    );
    const campaign = (agreementId, type, title, code, status, start, end) => client.query(
      `INSERT INTO campaigns (agreement_id, type, title, coupon_code, status, start_date, end_date)
       VALUES ($1, $2, $3, $4, $5, CURRENT_DATE + $6::int, CURRENT_DATE + $7::int) RETURNING id`,
      [agreementId, type, title, code, status, start, end]
    ).then((r) => r.rows[0].id);
    const confirm = (agreementId, status) => client.query(
      `UPDATE agreements SET status = $2, organiser_confirmed_at = NOW() - INTERVAL '5 days',
                             restaurant_confirmed_at = NOW() - INTERVAL '5 days' WHERE id = $1`,
      [agreementId, status]
    );

    // Live: Robotics Expo x Dosa Corner. One approved, one needing changes, one pending.
    const live = agreementIds['Robotics Expo/Presenting Partner'];
    const [logo, social, stall] = [...live.terms.deliverables].sort((a, b) => ['LOGO', 'SOCIAL_MEDIA', 'STALL'].indexOf(a.type) - ['LOGO', 'SOCIAL_MEDIA', 'STALL'].indexOf(b.type));
    await confirm(live.id, 'CAMPAIGN_LIVE');
    const logoId = await deliverable(live.id, logo, 'APPROVED');
    await evidence(logoId, live.orgId, 'https://example.org/demo-evidence/robotics/logo-arch', 'APPROVED', 'Looks great.');
    const socialId = await deliverable(live.id, social, 'CHANGES_REQUESTED');
    await evidence(socialId, live.orgId, 'https://example.org/demo-evidence/robotics/post-1', 'CHANGES_REQUESTED', 'Please tag our handle in the caption.');
    await deliverable(live.id, stall, 'PENDING');
    const liveCampaign = await campaign(live.id, 'COUPON', 'Robotics Expo 20% off', 'ROBO20', 'LIVE', -6, 7);
    const orders = [14, 22, 19, 31, 27, 38];
    const redemptions = [9, 15, 12, 20, 18, 26];
    for (let i = 0; i < 6; i++) {
      const ago = 6 - i;
      await metric(liveCampaign, 'ORDERS', orders[i], 'ESTIMATED', ago, ago);
      await metric(liveCampaign, 'COUPON_REDEMPTIONS', redemptions[i], 'ESTIMATED', ago, ago);
      await metric(liveCampaign, 'SALES', orders[i] * 240, 'ESTIMATED', ago, ago);
    }
    await metric(liveCampaign, 'NEW_CUSTOMERS', 41, 'ESTIMATED', 6, 0);
    await metric(liveCampaign, 'REACH', 1900, 'ESTIMATED', 6, 0);
    await metric(liveCampaign, 'IMPRESSIONS', 5200, 'ESTIMATED', 6, 0);

    // Completed: Winter Quiz Night x Chai & Chill, reviewed by the sponsor.
    const done = agreementIds['Winter Quiz Night/Chai Partner'];
    await confirm(done.id, 'COMPLETED');
    for (const x of done.terms.deliverables) {
      const id = await deliverable(done.id, x, 'APPROVED');
      await evidence(id, x.owner === 'RESTAURANT' ? done.restOwnerId : done.orgId, `https://example.org/demo-evidence/quiz/${x.type.toLowerCase()}`, 'APPROVED', 'Approved.');
    }
    const endedCampaign = await campaign(done.id, 'COUPON', 'Quiz night 15% off', 'QUIZ15', 'ENDED', -28, -14);
    for (let i = 0; i < 5; i++) {
      const ago = 26 - i * 3;
      await metric(endedCampaign, 'ORDERS', [8, 11, 9, 13, 7][i], 'ESTIMATED', ago, ago);
      await metric(endedCampaign, 'SALES', [8, 11, 9, 13, 7][i] * 210, 'ESTIMATED', ago, ago);
    }
    await metric(endedCampaign, 'COUPON_REDEMPTIONS', 38, 'ESTIMATED', 28, 14);
    await metric(endedCampaign, 'NEW_CUSTOMERS', 22, 'ESTIMATED', 28, 14);
    await metric(endedCampaign, 'REPEAT_PURCHASES', 9, 'ESTIMATED', 28, 0);
    await client.query(
      `INSERT INTO reviews (agreement_id, reviewer_id, reviewee_id, rating, comment) VALUES ($1, $2, $3, 5, $4)`,
      [done.id, done.restOwnerId, done.orgId, 'Well organised and delivered everything promised.']
    );

    await client.query('COMMIT');

    console.log('\nSponsorship demo data seeded!\n');
    console.log('--- Campus Connect logins (password for all: password123) ---');
    console.log('Verifier          : verifier@campus.com');
    ORGANISERS.forEach((o) => console.log(`Student organiser : ${o.email}  (${o.club})`));
    console.log('Small sponsor     : owner5@campus.com  (Chai & Chill, Rs 1,000-5,000)');
    console.log('Large sponsor     : owner1@campus.com  (Biryani Junction, Rs 20,000-80,000)');
    console.log('--------------------------------------------------------------\n');
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '42P01') {
      console.error('Sponsorship tables missing. Run sponsorship.sql first (psql -f sponsorship.sql).');
    } else {
      console.error('Sponsorship seed failed:', err);
    }
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
