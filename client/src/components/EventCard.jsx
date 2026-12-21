/**
 * EventCard.jsx
 * Event summary card used on dashboards and the marketplace, plus the Audience
 * block that always shows estimated footfall and verified registrations separately.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney, formatNumber } from '../lib/format';
import { EstimatedBadge, MatchScore, StatusChip, VerifiedBadge } from './ui';

export function Audience({ event }) {
  return (
    <dl className="audience">
      <div>
        <dt>Expected footfall <EstimatedBadge /></dt>
        <dd>{formatNumber(event.expected_footfall)}</dd>
      </div>
      <div>
        <dt>
          Verified registrations{' '}
          {event.verified_registrations != null ? <VerifiedBadge /> : null}
        </dt>
        <dd>
          {event.verified_registrations != null ? formatNumber(event.verified_registrations) : 'Not verified yet'}
        </dd>
      </div>
    </dl>
  );
}

export default function EventCard({ event, showStatus = false }) {
  return (
    <article className="card ui-card event-card">
      <div className="event-card-top">
        <div>
          <h2>
            <Link to={`/campus/events/${event.id}`} className="stretched">
              {event.name}
            </Link>
          </h2>
          <p className="muted">
            {event.college_name} · {event.city} · {formatDate(event.event_date)}
          </p>
        </div>
        {showStatus ? <StatusChip status={event.status} /> : <span className="chip chip-neutral">{event.category}</span>}
      </div>
      <p className="event-ask">
        <strong>{formatMoney(event.ask ?? event.funding_needed)}</strong>{' '}
        <span className="muted">{event.min_package_cash != null ? 'smallest package' : 'funding needed'}</span>
      </p>
      <Audience event={event} />
      {event.match && <MatchScore match={event.match} />}
    </article>
  );
}
