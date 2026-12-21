/**
 * StudentHome.jsx
 * Student organiser dashboard (/campus/student): journey tracker, next-step card,
 * organiser profile, proposals needing a response and "My events" with status chips.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import useApi from '../../lib/useApi';
import { JOURNEYS } from '../../lib/status';
import { formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import EventCard from '../../components/EventCard';
import ProposalRow from '../../components/ProposalRow';
import { Card, EmptyState, ErrorState, Skeleton, StatusChip, Stepper } from '../../components/ui';

/** The one most useful next action, plus the journey step (0-9) it maps to. */
function nextStep(profile, events, proposals, agreements) {
  if (!profile) return { step: 0, title: 'Set up your organiser profile', text: 'Add your college and club so sponsors know who you are.', to: '/campus/student/profile', cta: 'Set up profile' };
  if (events.length === 0) return { step: 1, title: 'Create your first event', text: 'Describe your event, audience and how much funding you need.', to: '/campus/student/events/new', cta: 'Create event' };

  const turn = proposals.find((p) => p.needs_action);
  if (turn) return { step: 6, title: `${turn.restaurant_name} replied about ${turn.event_name}`, text: 'Review their counteroffer: accept, counter or reject.', to: `/campus/proposals/${turn.id}`, cta: 'Respond' };
  const toConfirm = agreements.find((a) => a.can.confirm);
  if (toConfirm) return { step: 7, title: `Confirm the agreement for ${toConfirm.event_name}`, text: `${toConfirm.restaurant_name} accepted. Check the final terms and confirm.`, to: `/campus/agreements/${toConfirm.id}`, cta: 'Review and confirm' };
  const toDeliver = agreements.find((a) => ['CONFIRMED', 'CAMPAIGN_LIVE', 'DELIVERABLES_UNDER_REVIEW'].includes(a.status) && a.deliverables_approved < a.deliverables_total);
  if (toDeliver) return { step: 8, title: `Deliver for ${toDeliver.event_name}`, text: `${toDeliver.deliverables_approved} of ${toDeliver.deliverables_total} deliverables approved. Upload evidence for the rest.`, to: `/campus/agreements/${toDeliver.id}`, cta: 'Open deliverables' };
  const toReview = agreements.find((a) => a.can.review);
  if (toReview) return { step: 9, title: `Rate ${toReview.restaurant_name}`, text: 'The sponsorship is complete. Leave a review and see the results.', to: `/campus/agreements/${toReview.id}`, cta: 'Review sponsor' };
  const accepted = proposals.find((p) => p.status === 'ACCEPTED' && !agreements.some((a) => a.proposal_id === p.id));
  if (accepted) return { step: 7, title: `${accepted.restaurant_name} accepted your proposal`, text: `Confirm the agreement for ${accepted.event_name} next.`, to: `/campus/proposals/${accepted.id}`, cta: 'View agreement' };
  const waiting = proposals.find((p) => ['PROPOSAL_SENT', 'NEGOTIATION'].includes(p.status));
  if (waiting) return { step: 6, title: `Waiting for ${waiting.restaurant_name}`, text: `They are reviewing your offer for ${waiting.event_name}.`, to: `/campus/proposals/${waiting.id}`, cta: 'View proposal' };

  const verified = events.filter((e) => e.status === 'VERIFIED');
  const withPackages = verified.find((e) => e.min_package_cash != null);
  if (withPackages) return { step: 5, title: `Find sponsors for ${withPackages.name}`, text: 'Your packages are ready. Send them to restaurants that match.', to: `/campus/sponsors?eventId=${withPackages.id}`, cta: 'Find sponsors' };
  if (verified[0]) return { step: 4, title: `Build packages for ${verified[0].name}`, text: 'Your event is verified. Create up to 3 sponsorship tiers.', to: `/campus/events/${verified[0].id}#packages`, cta: 'Build packages' };

  const pending = events.find((e) => e.status === 'PENDING_VERIFICATION');
  if (pending) return { step: 3, title: `${pending.name} is being verified`, text: 'A Swiggy reviewer is checking your evidence. We will notify you.', to: `/campus/events/${pending.id}`, cta: 'View event' };
  const draft = events.find((e) => e.status === 'DRAFT');
  if (draft) {
    return draft.verifier_note
      ? { step: 2, title: `${draft.name} needs changes`, text: draft.verifier_note, to: `/campus/student/events/${draft.id}/edit`, cta: 'Fix and resubmit' }
      : { step: 2, title: 'Your event needs verification', text: `Add evidence and submit ${draft.name} for verification.`, to: `/campus/student/events/${draft.id}/edit`, cta: 'Continue' };
  }
  return { step: 1, title: 'Create an event', text: 'Plan your next event.', to: '/campus/student/events/new', cta: 'Create event' };
}

export default function StudentHome() {
  const me = useApi('/sponsorship/me');
  const events = useApi('/events/mine');
  const proposals = useApi('/proposals');
  const agreements = useApi('/agreements');
  const totals = useApi('/organiser/analytics');
  const profile = me.data?.organiserProfile;
  const loading = me.loading || events.loading || proposals.loading || agreements.loading;
  const error = me.error || events.error || proposals.error || agreements.error;
  const next = me.data && events.data && proposals.data && agreements.data ? nextStep(profile, events.data, proposals.data, agreements.data) : null;
  const active = (proposals.data || []).filter((p) => ['PROPOSAL_SENT', 'NEGOTIATION', 'ACCEPTED'].includes(p.status));

  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect · Student Portal</p>
        <h1>Sponsorships for your college events</h1>
      </header>

      <Card>
        <Stepper steps={JOURNEYS.student} current={next?.step ?? 0} label="Your sponsorship journey" />
      </Card>

      {loading && <Card><Skeleton /></Card>}
      {error && <Card><ErrorState message={error} onRetry={() => { me.reload(); events.reload(); proposals.reload(); agreements.reload(); }} /></Card>}

      {next && (
        <>
          <Card className="next-step">
            <div>
              <p className="eyebrow">Next step</p>
              <h2>{next.title}</h2>
              <p className="muted">{next.text}</p>
            </div>
            <Link className="btn btn-primary" to={next.to}>{next.cta}</Link>
          </Card>

          <div className="campus-grid">
            <Card>
              <h2 className="section-title">Your organiser profile</h2>
              {profile ? (
                <>
                  <dl className="kv">
                    <dt>Club</dt>
                    <dd>{profile.club_name}</dd>
                    <dt>College</dt>
                    <dd>{profile.college_name}, {profile.city} <StatusChip status={profile.college_status} /></dd>
                  </dl>
                  <Link className="btn btn-ghost btn-sm" to="/campus/student/profile">Edit profile</Link>
                </>
              ) : (
                <EmptyState icon="🎓" title="No profile yet" />
              )}
            </Card>
            <Card>
              <h2 className="section-title">Sponsorship totals</h2>
              {totals.data && totals.data.agreements > 0 ? (
                <>
                  <p className="big-number">{formatMoney(totals.data.secured_cash)}</p>
                  <p className="muted">
                    cash secured{totals.data.secured_inkind ? ` + ${formatMoney(totals.data.secured_inkind)} in kind` : ''} across {totals.data.agreements} sponsorship{totals.data.agreements === 1 ? '' : 's'}
                  </p>
                  <Link className="btn btn-ghost btn-sm" to="/campus/results">See results</Link>
                </>
              ) : (
                <p className="muted">Secured sponsorships will appear here once an agreement is confirmed.</p>
              )}
            </Card>
          </div>

          {active.length > 0 && (
            <section className="campus-page">
              <div className="section-head">
                <h2 className="section-title">Active proposals</h2>
                <Link className="btn btn-ghost btn-sm" to="/campus/proposals">See all</Link>
              </div>
              <ul className="proposal-list">
                {active.sort((a, b) => Number(b.needs_action) - Number(a.needs_action)).slice(0, 5)
                  .map((p) => <ProposalRow key={p.id} proposal={p} />)}
              </ul>
            </section>
          )}

          <section className="campus-page">
            <div className="section-head">
              <h2 className="section-title">My events</h2>
              {profile && <Link className="btn btn-outline btn-sm" to="/campus/student/events/new">+ Create event</Link>}
            </div>
            {events.data.length === 0 ? (
              <Card><EmptyState icon="🎪" title="No events yet">Create an event, get it verified, then find sponsors.</EmptyState></Card>
            ) : (
              <div className="card-grid">
                {events.data.map((e) => <EventCard key={e.id} event={e} showStatus />)}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
