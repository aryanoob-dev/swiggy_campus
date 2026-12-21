/**
 * sponsorship-smoke-test.js
 * End-to-end API checks for the Campus Connect sponsorship module, including
 * role/ownership access rules. Needs a database prepared with schema.sql,
 * sponsorship.sql, seed.js and seed.sponsorship.js. Cleans up the rows it creates.
 *
 * Usage: node sponsorship-smoke-test.js (part of npm test)
 */

require('dotenv').config();
const assert = require('node:assert/strict');
const express = require('express');
const db = require('./db');
const { authRouter } = require('./auth');
const sponsorshipRouter = require('./sponsorship');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
  app.use('/api', sponsorshipRouter);
  return app;
}

const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function runTests() {
  const server = await new Promise((resolve) => {
    const s = createApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  /** Calls the API and returns { status, body }. */
  async function api(method, path, token, body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const login = async (email) => (await api('POST', '/auth/login', null, { email, password: 'password123' })).body.token;

  let tempUserId = null;
  let tempCollegeId = null;
  const tempProposalIds = [];

  try {
    // 1. Verifier cannot be self-registered
    const badReg = await api('POST', '/auth/register', null, {
      name: 'Sneaky', email: `ci_verifier_${Date.now()}@campus.com`, password: 'password123', role: 'verifier',
    });
    assert.equal(badReg.status, 403, 'Self-registering as verifier must fail');

    // 2. New organiser onboarding
    const reg = await api('POST', '/auth/register', null, {
      name: 'CI Organiser', email: `ci_org_${Date.now()}@campus.com`, password: 'password123',
    });
    assert.equal(reg.status, 201);
    tempUserId = reg.body.user.id;
    const org = reg.body.token;

    assert.equal((await api('GET', '/sponsorship/me', org)).body.organiserProfile, null);
    const eventBody = {
      name: 'CI Coding Night', category: 'Tech', city: 'Pune', eventDate: inDays(30),
      expectedFootfall: 100, fundingNeeded: 3000, description: 'CI test event',
    };
    assert.equal((await api('POST', '/events', org, eventBody)).status, 400, 'Event needs a profile first');

    const college = await api('POST', '/colleges', org, { name: 'CI Test College', city: 'Pune' });
    assert.equal(college.status, 201);
    assert.equal(college.body.verification_status, 'PENDING');
    tempCollegeId = college.body.id;
    assert.equal((await api('POST', '/sponsorship/organiser-profile', org, { collegeId: tempCollegeId, clubName: 'CI Club' })).status, 200);

    // 3. Event create / submit rules
    assert.equal((await api('POST', '/events', org, { ...eventBody, eventDate: '2020-01-01' })).status, 400, 'Past date rejected');
    assert.equal((await api('POST', '/events', org, { ...eventBody, fundingNeeded: -5 })).status, 400, 'Negative funding rejected');
    const created = await api('POST', '/events', org, eventBody);
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'DRAFT');
    const eventId = created.body.id;

    assert.equal((await api('POST', `/events/${eventId}/submit`, org)).status, 400, 'Submit needs evidence');
    assert.equal((await api('POST', `/events/${eventId}/evidence`, org, { type: 'PHOTO', url: 'javascript:alert(1)' })).status, 400);
    assert.equal((await api('POST', `/events/${eventId}/evidence`, org, { type: 'COLLEGE_PROOF', url: 'https://example.org/proof' })).status, 201);
    const submitted = await api('POST', `/events/${eventId}/submit`, org);
    assert.equal(submitted.body.status, 'PENDING_VERIFICATION');
    assert.equal((await api('PUT', `/events/${eventId}`, org, eventBody)).status, 400, 'Pending events are locked');

    // 4. Access control before verification
    const student = await login('student@campus.com');
    const smallCafe = await login('owner5@campus.com'); // Chai & Chill, ₹1,000-5,000
    const bigSponsor = await login('owner1@campus.com'); // Biryani Junction, ₹20,000-80,000
    const verifier = await login('verifier@campus.com');

    assert.equal((await api('GET', `/events/${eventId}`, student)).status, 404, 'Other organisers cannot see a pending event');
    assert.equal((await api('PUT', `/events/${eventId}`, student, eventBody)).status, 404, 'Other organisers cannot edit it');
    assert.equal((await api('GET', `/events/${eventId}`, smallCafe)).status, 404, 'Restaurants cannot see unverified events');
    assert.equal((await api('GET', '/verification/queue', student)).status, 403, 'Only verifiers see the queue');
    assert.equal((await api('GET', '/events', student)).status, 403, 'Marketplace is for restaurants');

    // 5. Verification
    const queue = await api('GET', '/verification/queue', verifier);
    assert.ok(queue.body.events.some((e) => e.id === eventId && e.evidence.length === 1));
    assert.equal((await api('POST', `/events/${eventId}/verify`, verifier, { approve: true })).status, 400, 'College must be verified first');
    assert.equal((await api('POST', `/events/${eventId}/verify`, verifier, { approve: false })).status, 400, 'Rejection needs a note');
    assert.equal((await api('POST', `/colleges/${tempCollegeId}/verify`, verifier, { approve: true })).status, 200);
    const verified = await api('POST', `/events/${eventId}/verify`, verifier, { approve: true, verifiedRegistrations: 90 });
    assert.equal(verified.body.status, 'VERIFIED');
    const note = await db.query('SELECT title FROM notifications WHERE user_id = $1', [tempUserId]);
    assert.ok(note.rows.some((n) => n.title.includes('verified')), 'Organiser is notified');

    // 6. Discovery and budget fit
    const smallList = await api('GET', '/events', smallCafe);
    const mine = smallList.body.events.find((e) => e.id === eventId);
    assert.ok(mine, 'A ₹1k-5k sponsor sees the ₹3,000 event');
    assert.ok(mine.match.score > 0 && mine.match.reasons.some((r) => r.startsWith('Fits')));
    assert.ok(smallList.body.events.every((e) => e.fits_budget), '"Fits my budget" is on by default');
    assert.ok(smallList.body.events.length >= 2, 'Small sponsors still have viable options');

    assert.ok(!(await api('GET', '/events', bigSponsor)).body.events.some((e) => e.id === eventId), 'Out-of-range event hidden by default');
    assert.ok((await api('GET', '/events?fitsBudget=false', bigSponsor)).body.events.some((e) => e.id === eventId));

    const detail = await api('GET', `/events/${eventId}`, smallCafe);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.verified_registrations, 90);
    assert.equal(detail.body.expected_footfall, 100, 'Estimate and verified count are kept apart');
    assert.equal((await api('GET', `/events/${eventId}/evidence`, smallCafe)).body.length, 0, 'Unreviewed evidence hidden from sponsors');
    assert.equal((await api('GET', `/events/${eventId}/evidence`, org)).body.length, 1);

    // 7. Sponsor discovery for students
    const sponsors = await api('GET', `/sponsors?eventId=${eventId}&budgetFits=true`, org);
    assert.equal(sponsors.status, 200);
    assert.ok(sponsors.body.some((s) => s.name === 'Chai & Chill'));
    assert.ok(sponsors.body.every((s) => s.fits_budget));
    assert.equal((await api('GET', `/sponsors?eventId=${eventId}`, student)).status, 404, 'Cannot score against others\' events');

    // 8. Sponsor profile rules
    assert.equal((await api('PUT', '/sponsorship/sponsor-profile', org, { budgetMin: 0, budgetMax: 1 })).status, 403);
    assert.equal((await api('PUT', '/sponsorship/sponsor-profile', smallCafe, { budgetMin: 5000, budgetMax: 1000 })).status, 400);

    // 9. Packages
    const deliverable = { type: 'COUPONS', description: '200 coupons at the entry desk', quantity: 200 };
    const pkgBody = (name, cash) => ({ name, cashAmount: cash, deliverables: [deliverable, { type: 'LOGO', description: 'Logo on banner' }] });
    assert.equal((await api('POST', `/events/${eventId}/packages`, org, { ...pkgBody('Bad', 100), deliverables: [{ type: 'NOPE', description: 'x' }] })).status, 400);
    assert.equal((await api('POST', `/events/${eventId}/packages`, smallCafe, pkgBody('X', 100))).status, 403, 'Restaurants cannot add packages');
    const bronze = (await api('POST', `/events/${eventId}/packages`, org, pkgBody('Bronze', 3000))).body;
    assert.equal(bronze.deliverables.length, 2);
    await api('POST', `/events/${eventId}/packages`, org, pkgBody('Silver', 5000));
    await api('POST', `/events/${eventId}/packages`, org, pkgBody('Gold', 8000));
    assert.equal((await api('POST', `/events/${eventId}/packages`, org, pkgBody('Platinum', 9000))).status, 400, 'Max 3 packages');
    assert.equal((await api('PUT', `/packages/${bronze.id}`, student, pkgBody('Hijack', 1))).status, 404, 'Cannot edit others\' packages');
    assert.equal((await api('GET', `/events/${eventId}/packages`, smallCafe)).body.length, 3);

    // 10. Proposal + negotiation (append-only history, turn-taking)
    const sent = await api('POST', '/proposals', org, { eventId, restaurantId: 5, packageId: bronze.id, message: 'Would love chai at our coding night!' });
    assert.equal(sent.status, 201);
    const pid = sent.body.id;
    tempProposalIds.push(pid);
    assert.equal(sent.body.status, 'PROPOSAL_SENT');
    assert.deepEqual(sent.body.can, { accept: false, reject: false, counter: false, withdraw: true });
    assert.equal((await api('POST', '/proposals', org, { eventId, restaurantId: 5, packageId: bronze.id })).status, 409, 'One open thread per pair');
    assert.equal((await api('POST', `/proposals/${pid}/accept`, org)).status, 403, 'Sender cannot accept own offer');
    assert.equal((await api('GET', `/proposals/${pid}`, bigSponsor)).status, 404, 'Other restaurants cannot read it');
    assert.equal((await api('GET', `/proposals/${pid}`, student)).status, 404, 'Other organisers cannot read it');
    assert.ok((await api('GET', '/proposals', smallCafe)).body.some((p) => p.id === pid && p.needs_action));

    const c1 = await api('POST', `/proposals/${pid}/counter`, smallCafe, { cashAmount: 2000, deliverables: [deliverable], message: 'Coupons only please' });
    assert.equal(c1.body.status, 'NEGOTIATION');
    assert.equal((await api('POST', `/proposals/${pid}/counter`, smallCafe, { cashAmount: 1500 })).status, 403, 'Must wait for a reply');
    assert.equal((await api('POST', `/proposals/${pid}/counter`, org, { cashAmount: -1 })).status, 400);
    await api('POST', `/proposals/${pid}/counter`, org, { cashAmount: 2500, deliverables: [deliverable], message: 'Meet in the middle?' });
    const accepted = await api('POST', `/proposals/${pid}/accept`, smallCafe);
    assert.equal(accepted.body.status, 'ACCEPTED');
    assert.equal(accepted.body.stage, 'ACCEPTED');
    assert.deepEqual(accepted.body.offers.map((o) => [o.version_no, o.action, o.cash_amount]),
      [[1, 'PROPOSE', 3000], [2, 'COUNTER', 2000], [3, 'COUNTER', 2500], [4, 'ACCEPT', 2500]], 'Full history kept');
    const agreement = await db.query('SELECT final_cash, status FROM agreements WHERE proposal_id = $1', [pid]);
    assert.deepEqual(agreement.rows[0], { final_cash: 2500, status: 'AWAITING_CONFIRMATION' });
    assert.equal((await api('POST', `/proposals/${pid}/counter`, org, { cashAmount: 1 })).status, 400, 'Accepted proposals are final');

    // 11. Withdraw, then re-propose to the same restaurant
    const second = await api('POST', '/proposals', org, { eventId, restaurantId: 3, packageId: bronze.id });
    tempProposalIds.push(second.body.id);
    assert.equal((await api('POST', `/proposals/${second.body.id}/withdraw`, org)).body.status, 'WITHDRAWN');
    const again = await api('POST', '/proposals', org, { eventId, restaurantId: 3, packageId: bronze.id });
    assert.equal(again.status, 201, 'Can re-propose after a closed thread');
    tempProposalIds.push(again.body.id);


    // 11b. Agreement: both parties confirm, deliverables are materialised
    const agId = (await db.query('SELECT id FROM agreements WHERE proposal_id = $1', [pid])).rows[0].id;
    assert.equal((await api('GET', `/agreements/${agId}`, bigSponsor)).status, 404, 'Other restaurants cannot read the agreement');
    assert.equal((await api('GET', `/agreements/${agId}`, student)).status, 404, 'Other organisers cannot read the agreement');
    assert.equal((await api('POST', `/agreements/${agId}/confirm`, student)).status, 404);
    assert.equal((await api('POST', `/agreements/${agId}/campaigns`, smallCafe, { type: 'COUPON', title: 'Early', couponCode: 'EARLY10' })).status, 400, 'No campaign before confirmation');
    assert.equal((await api('POST', `/agreements/${agId}/confirm`, org)).status, 200);
    assert.equal((await api('POST', `/agreements/${agId}/confirm`, org)).status, 400, 'Cannot confirm twice');
    assert.equal((await api('GET', `/agreements/${agId}`, org)).body.status, 'AWAITING_CONFIRMATION');
    assert.equal((await api('POST', `/agreements/${agId}/confirm`, smallCafe)).status, 200);
    const ag = (await api('GET', `/agreements/${agId}`, smallCafe)).body;
    assert.equal(ag.status, 'CONFIRMED');
    assert.equal(ag.deliverables.length, 1);
    const delId = ag.deliverables[0].id;

    // 11c. Evidence: only the owner uploads, only the other party reviews, rejection needs a note
    assert.equal((await api('POST', `/deliverables/${delId}/evidence`, smallCafe, { linkUrl: 'https://example.org/a' })).status, 403, 'Reviewer cannot upload');
    assert.equal((await api('POST', `/deliverables/${delId}/evidence`, org, { linkUrl: 'javascript:alert(1)' })).status, 400, 'Evidence must be an http(s) link');
    const ev1 = await api('POST', `/deliverables/${delId}/evidence`, org, { linkUrl: 'https://example.org/coupons-1', note: 'First batch' });
    assert.equal(ev1.status, 201);
    assert.equal((await api('POST', `/evidence/${ev1.body.id}/review`, org, { approve: true })).status, 403, 'Cannot review own evidence');
    assert.equal((await api('POST', `/evidence/${ev1.body.id}/review`, smallCafe, { approve: false })).status, 400, 'Rejection needs a note');
    assert.equal((await api('POST', `/evidence/${ev1.body.id}/review`, smallCafe, { approve: false, note: 'Photo is blurry' })).status, 200);
    assert.equal((await api('GET', `/agreements/${agId}`, org)).body.deliverables[0].status, 'CHANGES_REQUESTED');
    const ev2 = await api('POST', `/deliverables/${delId}/evidence`, org, { linkUrl: 'https://example.org/coupons-2' });
    assert.equal(ev2.status, 201, 'Can re-upload after changes requested');
    assert.equal((await api('GET', `/agreements/${agId}`, org)).body.status, 'DELIVERABLES_UNDER_REVIEW');
    assert.equal((await api('POST', `/evidence/${ev2.body.id}/review`, smallCafe, { approve: true })).status, 200);
    assert.equal((await api('GET', `/agreements/${agId}`, org)).body.status, 'COMPLETED', 'All deliverables approved, no campaign running');

    // 11d. Campaigns + analytics (honest empty state) on a fresh agreement
    assert.equal((await api('POST', `/agreements/${agId}/review`, org, { rating: 6 })).status, 400, 'Rating is 1-5');
    assert.equal((await api('POST', `/agreements/${agId}/review`, org, { rating: 5, comment: 'Great partner' })).status, 201);
    assert.equal((await api('POST', `/agreements/${agId}/review`, org, { rating: 4 })).status, 409, 'One review each');
    assert.equal((await api('POST', `/agreements/${agId}/review`, smallCafe, { rating: 4 })).status, 201);
    assert.equal((await api('GET', `/agreements/${agId}`, org)).body.status, 'REVIEWED');
    const rated = await api('GET', `/users/${tempUserId}/reviews`, smallCafe);
    assert.equal(rated.body.count, 1);
    assert.equal(rated.body.average, 4);

    // 11e. Seeded live campaign: analytics labels, unavailable metrics, access
    const dosa = await login('owner2@campus.com');
    const liveAg = (await api('GET', '/agreements', dosa)).body.find((a) => a.status === 'CAMPAIGN_LIVE');
    assert.ok(liveAg, 'Seeded live agreement visible to its restaurant');
    const liveDetail = (await api('GET', `/agreements/${liveAg.id}`, dosa)).body;
    const camp = liveDetail.campaigns[0];
    assert.equal((await api('GET', `/campaigns/${camp.id}/analytics`, smallCafe)).status, 404, 'Other restaurants cannot read analytics');
    assert.equal((await api('POST', `/campaigns/${camp.id}/end`, student)).status, 403, 'Organisers cannot end campaigns');
    const an = (await api('GET', `/campaigns/${camp.id}/analytics`, dosa)).body;
    assert.equal(an.demo, true, 'Seeded numbers are flagged as demo data');
    assert.equal(an.kpis.ORDERS.available, true);
    assert.equal(an.kpis.ORDERS.quality, 'ESTIMATED');
    assert.equal(an.kpis.REPEAT_PURCHASES.available, false);
    assert.ok(an.kpis.REPEAT_PURCHASES.reason);
    assert.equal(an.roi.kind, 'REALISED');
    assert.equal(an.roi.quality, 'ESTIMATED');
    assert.equal(an.series.ORDERS.length, 6);
    const rollup = (await api('GET', '/restaurant/analytics', dosa)).body;
    assert.equal(rollup.live_campaigns, 1);
    assert.equal((await api('GET', '/restaurant/analytics', org)).status, 403);
    assert.equal((await api('GET', '/organiser/analytics', smallCafe)).status, 403);
    assert.ok((await api('GET', '/organiser/analytics', await login('ananya@campus.com'))).body.secured_cash >= 20000);
    // a campaign with no metrics reports unavailable, not zero
    const empty = await api('POST', `/agreements/${liveAg.id}/campaigns`, dosa, { type: 'COUPON', title: 'Second wave', couponCode: 'WAVE2' });
    assert.equal(empty.status, 201);
    const emptyAn = (await api('GET', `/campaigns/${empty.body.id}/analytics`, dosa)).body;
    assert.equal(emptyAn.kpis.SALES.available, false);
    assert.equal(emptyAn.roi.kind, 'ESTIMATE');
    assert.equal((await api('POST', `/agreements/${liveAg.id}/campaigns`, dosa, { type: 'COUPON', title: 'No code' })).status, 400);
    assert.equal((await api('POST', `/campaigns/${empty.body.id}/launch`, dosa)).status, 200);
    assert.equal((await api('POST', `/campaigns/${empty.body.id}/launch`, dosa)).status, 400, 'Cannot launch twice');
    assert.equal((await api('POST', `/campaigns/${empty.body.id}/end`, dosa)).status, 200);
    await db.query('DELETE FROM campaigns WHERE id = $1', [empty.body.id]);

    // 12. Notifications + ROI
    const bell = await api('GET', '/notifications', org);
    assert.ok(bell.body.unread > 0 && bell.body.items.some((n) => n.title.includes('accepted')));
    await api('POST', '/notifications/read-all', org);
    assert.equal((await api('GET', '/notifications', org)).body.unread, 0);
    const roi = await api('POST', '/roi/estimate', smallCafe, { audience: 90, cost: 2500 });
    assert.equal(roi.body.label, 'ESTIMATED');
    assert.equal((await api('POST', '/roi/estimate', smallCafe, { audience: 0, cost: 1 })).status, 400);

    console.log('All sponsorship API smoke tests passed!');
  } finally {
    if (tempProposalIds.length) {
      await db.query('DELETE FROM agreements WHERE proposal_id = ANY($1)', [tempProposalIds]);
      await db.query('DELETE FROM proposals WHERE id = ANY($1)', [tempProposalIds]);
      await db.query('DELETE FROM notifications WHERE link = ANY($1)', [tempProposalIds.map((id) => `/campus/proposals/${id}`)]);
      await db.query(`DELETE FROM notifications WHERE link LIKE '/campus/agreements/%' AND created_at > NOW() - INTERVAL '10 minutes'
                      AND user_id IN (SELECT id FROM users WHERE email IN ('owner5@campus.com') OR id = $1)`, [tempUserId]);
    }
    if (tempUserId) {
      await db.query('DELETE FROM events WHERE organiser_id = $1', [tempUserId]);
      await db.query('DELETE FROM users WHERE id = $1', [tempUserId]);
    }
    if (tempCollegeId) await db.query('DELETE FROM colleges WHERE id = $1', [tempCollegeId]);
    await db.pool.end();
    server.close();
  }
}

runTests().catch((err) => {
  console.error('Sponsorship smoke test failed:', err);
  process.exit(1);
});
