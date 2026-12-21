/**
 * EventDetail.jsx
 * One event page for every role (/campus/events/:id):
 * - organiser: verification progress, reviewer note, evidence with review status,
 *   recommended sponsors, edit / find-sponsor actions
 * - restaurant: match score for their budget and a credibility panel (approved evidence only)
 * - verifier: read-only view of everything
 * Organisers build packages here; restaurants see packages with the ROI estimator.
 */

import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import { formatDate, formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import { Audience } from '../../components/EventCard';
import SponsorCard from '../../components/SponsorCard';
import SendProposal from '../../components/SendProposal';
import ProposalRow from '../../components/ProposalRow';
import RoiPanel from '../../components/RoiPanel';
import { PackageBuilder, PackageCard } from '../../components/Packages';
import {
  Card, EmptyState, ErrorState, MatchScore, Skeleton, StatusChip, Stepper, VerifiedBadge,
} from '../../components/ui';

const VERIFY_STEPS = ['Draft', 'Submitted', 'Verified & discoverable'];
const VERIFY_INDEX = { DRAFT: 0, PENDING_VERIFICATION: 1, VERIFIED: 3, CLOSED: 3, CANCELLED: 0 };

export default function EventDetail() {
  const { id } = useParams();
  const { data: event, error, loading, reload } = useApi(`/events/${id}`);

  return (
    <div className="container campus-page">
      <CampusNav />
      {loading && <Card><Skeleton lines={5} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {event && <EventBody event={event} />}
    </div>
  );
}

function EventBody({ event }) {
  const isRestaurant = event.match !== undefined;

  return (
    <>
      <header className="campus-head">
        <p className="eyebrow">
          {event.category} · {event.college_name}
        </p>
        <h1>
          {event.name} <StatusChip status={event.status} />
        </h1>
        <p className="muted">
          {formatDate(event.event_date)} · {event.venue ? `${event.venue}, ` : ''}{event.city}
          {event.club_name && ` · Organised by ${event.club_name}`}
        </p>
      </header>

      {event.is_owner && <OwnerPanel event={event} />}

      <div className="campus-grid">
        <Card>
          <h2 className="section-title">Audience & funding</h2>
          <Audience event={event} />
          <p className="event-ask">
            <strong>{formatMoney(event.funding_needed)}</strong> <span className="muted">total funding needed</span>
          </p>
          {event.audience_notes && <p>{event.audience_notes}</p>}
          {event.description && <p className="muted prose">{event.description}</p>}
        </Card>

        {isRestaurant ? (
          <Card>
            <h2 className="section-title">How well it fits you</h2>
            {event.match ? (
              <>
                <p>{event.fits_budget ? '✓ Within your budget' : '✕ Outside your saved budget range'}</p>
                <MatchScore match={event.match} />
              </>
            ) : (
              <EmptyState icon="💰" title="Set your budget to see a match score"
                action={<Link className="btn btn-primary" to="/campus/restaurant/budget">Set budget</Link>} />
            )}
          </Card>
        ) : (
          <EvidenceCard event={event} title="Evidence" showStatus />
        )}
      </div>

      {isRestaurant && <Credibility event={event} />}
      {isRestaurant && <SponsorPackages event={event} />}
      {event.is_owner && <EventProposals event={event} />}
    </>
  );
}

function OwnerPanel({ event }) {
  const sponsors = useApi(`/sponsors?eventId=${event.id}&limit=3`);
  return (
    <>
      <Card>
        <Stepper steps={VERIFY_STEPS} current={VERIFY_INDEX[event.status] ?? 0} label="Verification progress" />
        {event.status === 'DRAFT' && event.verifier_note && (
          <div className="alert-warning" role="status">
            <strong>Changes requested:</strong> {event.verifier_note}
          </div>
        )}
        <div className="wizard-actions">
          {event.status === 'DRAFT' && (
            <Link className="btn btn-primary" to={`/campus/student/events/${event.id}/edit`}>
              {event.evidence_count ? 'Edit & submit' : 'Continue editing'}
            </Link>
          )}
          {event.status === 'PENDING_VERIFICATION' && (
            <p className="muted">A Swiggy reviewer is checking your event. You will get a notification.</p>
          )}
          {event.status === 'VERIFIED' && (
            <Link className="btn btn-primary" to={`/campus/sponsors?eventId=${event.id}`}>Find sponsors</Link>
          )}
        </div>
      </Card>

      <Card>
        <PackageBuilder event={event} />
      </Card>

      <Card>
        <h2 className="section-title">Recommended sponsors</h2>
        {sponsors.loading && <Skeleton />}
        {sponsors.error && <ErrorState message={sponsors.error} onRetry={sponsors.reload} />}
        {sponsors.data?.length === 0 && <EmptyState icon="🤝" title="No sponsors yet" />}
        {sponsors.data?.length > 0 && (
          <div className="card-grid">
            {sponsors.data.map((s) => (
              <SponsorCard key={s.restaurant_id} sponsor={s} action={<SendProposal event={event} sponsor={s} />} />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

/** Organiser: proposals sent for this event. */
function EventProposals({ event }) {
  const { data } = useApi('/proposals');
  const mine = (data || []).filter((p) => p.event_id === event.id);
  if (mine.length === 0) return null;
  return (
    <Card>
      <h2 className="section-title">Proposals for this event</h2>
      <ul className="proposal-list">{mine.map((p) => <ProposalRow key={p.id} proposal={p} />)}</ul>
    </Card>
  );
}

/** Restaurant: the event's packages, any proposal already received, and the ROI estimator. */
function SponsorPackages({ event }) {
  const packages = useApi(`/events/${event.id}/packages`);
  const proposals = useApi('/proposals');
  const [selected, setSelected] = useState(null);
  const existing = (proposals.data || []).filter((p) => p.event_id === event.id);
  const pkg = selected || packages.data?.[0];
  const audience = event.verified_registrations ?? event.expected_footfall;

  return (
    <>
      {existing.length > 0 && (
        <Card>
          <h2 className="section-title">Proposals from this organiser</h2>
          <ul className="proposal-list">{existing.map((p) => <ProposalRow key={p.id} proposal={p} />)}</ul>
        </Card>
      )}
      <Card>
        <h2 className="section-title">Sponsorship packages</h2>
        {packages.loading && <Skeleton />}
        {packages.error && <ErrorState message={packages.error} onRetry={packages.reload} />}
        {packages.data?.length === 0 && <p className="muted">The organiser has not published packages yet.</p>}
        {packages.data?.length > 0 && (
          <div className="card-grid">
            {packages.data.map((p) => (
              <PackageCard key={p.id} pkg={p}>
                <button type="button" className={`btn btn-sm ${pkg?.id === p.id ? 'btn-primary' : 'btn-outline'}`}
                  aria-pressed={pkg?.id === p.id} onClick={() => setSelected(p)}>
                  {pkg?.id === p.id ? 'Estimating ROI' : 'Estimate ROI'}
                </button>
              </PackageCard>
            ))}
          </div>
        )}
      </Card>
      <Card>
        <h2 className="section-title">ROI estimator{pkg ? `: ${pkg.name} package` : ''}</h2>
        <RoiPanel audience={audience} audienceVerified={event.verified_registrations != null}
          cost={pkg ? pkg.cash_amount + pkg.inkind_value : event.funding_needed} />
      </Card>
    </>
  );
}

function Credibility({ event }) {
  return (
    <div className="campus-grid">
      <Card>
        <h2 className="section-title">Credibility</h2>
        <dl className="kv">
          <dt>College</dt>
          <dd>
            {event.college_name}{' '}
            {event.college_status === 'VERIFIED' ? <VerifiedBadge /> : <StatusChip status={event.college_status} />}
          </dd>
          <dt>Event</dt>
          <dd><VerifiedBadge>Checked by Swiggy</VerifiedBadge></dd>
          <dt>Organiser</dt>
          <dd>{event.club_name || event.organiser_name}</dd>
          <dt>Ratings</dt>
          <dd className={event.organiser_rating_count ? '' : 'muted'}>
            {event.organiser_rating_count
              ? `★ ${event.organiser_rating_avg} from ${event.organiser_rating_count} review${event.organiser_rating_count === 1 ? '' : 's'}`
              : 'No completed sponsorships yet'}
          </dd>
        </dl>
      </Card>
      <EvidenceCard event={event} title="Approved evidence" />
    </div>
  );
}

function EvidenceCard({ event, title, showStatus = false }) {
  const { data, error, loading, reload } = useApi(`/events/${event.id}/evidence`);
  const config = useConfig();
  return (
    <Card>
      <h2 className="section-title">{title}</h2>
      {loading && <Skeleton />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="muted">No evidence to show.</p>}
      {data?.length > 0 && (
        <ul className="evidence-list">
          {data.map((ev) => (
            <li key={ev.id}>
              <span className="chip chip-neutral">{config?.EVIDENCE_TYPES?.[ev.type] || ev.type}</span>
              <a href={ev.url} target="_blank" rel="noreferrer">{ev.title || ev.url}</a>
              {showStatus && <StatusChip status={ev.review_status} />}
              {showStatus && ev.reviewer_note && <small className="muted">“{ev.reviewer_note}”</small>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
