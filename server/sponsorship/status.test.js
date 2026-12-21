/**
 * status.test.js
 * Unit tests for the sponsorship status rules (run with `node --test`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { transition, lifecycleStage } = require('./status');

test('legal transitions return the new status', () => {
  assert.equal(transition('event', 'DRAFT', 'PENDING_VERIFICATION'), 'PENDING_VERIFICATION');
  assert.equal(transition('proposal', 'NEGOTIATION', 'NEGOTIATION'), 'NEGOTIATION');
  assert.equal(transition('agreement', 'COMPLETED', 'REVIEWED'), 'REVIEWED');
  assert.equal(transition('agreement', 'CAMPAIGN_LIVE', 'CONFIRMED'), 'CONFIRMED'); // campaign ended, work remains
});

test('illegal transitions throw a 400', () => {
  for (const [entity, from, to] of [
    ['event', 'DRAFT', 'VERIFIED'], // must go through verification
    ['proposal', 'ACCEPTED', 'NEGOTIATION'], // terminal
    ['agreement', 'AWAITING_CONFIRMATION', 'CAMPAIGN_LIVE'], // must confirm first
    ['nope', 'A', 'B'],
  ]) {
    assert.throws(() => transition(entity, from, to), (err) => err.status === 400);
  }
});

test('lifecycle stage prefers the most advanced record', () => {
  assert.equal(lifecycleStage({ event: { status: 'DRAFT' } }), 'DRAFT');
  assert.equal(
    lifecycleStage({ event: { status: 'VERIFIED' }, proposal: { status: 'NEGOTIATION' } }),
    'NEGOTIATION'
  );
  assert.equal(
    lifecycleStage({ proposal: { status: 'ACCEPTED' }, agreement: { status: 'AWAITING_CONFIRMATION' } }),
    'ACCEPTED'
  );
  assert.equal(lifecycleStage({ agreement: { status: 'CONFIRMED' } }), 'AGREEMENT_CONFIRMED');
  assert.equal(lifecycleStage({ agreement: { status: 'CAMPAIGN_LIVE' } }), 'CAMPAIGN_LIVE');
});
