/**
 * VerifyQueue.jsx
 * Swiggy verifier portal (/campus/verify): approve or reject pending colleges,
 * review each event's evidence, record verified registrations, then verify the event
 * (making it discoverable) or send it back to the organiser with a note.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../../api';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import { formatDate, formatMoney, formatNumber } from '../../lib/format';
import {
  Card, DecisionBar, EmptyState, ErrorState, EstimatedBadge, Field, Skeleton, StatusChip, useToast,
} from '../../components/ui';

const post = (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) });

export default function VerifyQueue() {
  const { data, error, loading, reload } = useApi('/verification/queue');
  const toast = useToast();

  async function decide(path, approve, note, extra = {}, message) {
    await post(path, { approve, note, ...extra });
    toast(message || (approve ? 'Approved' : 'Sent back with your note'));
    reload();
  }

  const empty = data && data.colleges.length === 0 && data.events.length === 0;

  return (
    <div className="container campus-page">
      <header className="campus-head">
        <p className="eyebrow">Campus Connect · Verification</p>
        <h1>Verification queue</h1>
        <p className="muted">Review policy is configurable. Approve only what the evidence supports.</p>
      </header>

      {loading && !data && <Card><Skeleton lines={5} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {empty && (
        <Card>
          <EmptyState icon="✅" title="All caught up">New colleges and submitted events will appear here.</EmptyState>
        </Card>
      )}

      {data?.colleges.length > 0 && (
        <section className="campus-page">
          <h2 className="section-title">Colleges ({data.colleges.length})</h2>
          {data.colleges.map((c) => (
            <Card key={c.id}>
              <h3>{c.name}</h3>
              <p className="muted">{c.city}{c.location ? ` · ${c.location}` : ''} {c.created_by_name && ` · added by ${c.created_by_name}`}</p>
              <DecisionBar onDecide={(approve, note) => decide(`/colleges/${c.id}/verify`, approve, note)} />
            </Card>
          ))}
        </section>
      )}

      {data?.events.length > 0 && (
        <section className="campus-page">
          <h2 className="section-title">Events ({data.events.length})</h2>
          {data.events.map((e) => <EventReview key={e.id} event={e} decide={decide} />)}
        </section>
      )}
    </div>
  );
}

function EventReview({ event, decide }) {
  const config = useConfig();
  const [registrations, setRegistrations] = useState('');
  const collegeReady = event.college_status === 'VERIFIED';

  return (
    <Card>
      <div className="event-card-top">
        <div>
          <h3><Link to={`/campus/events/${event.id}`}>{event.name}</Link></h3>
          <p className="muted">
            {event.club_name} · {event.college_name} <StatusChip status={event.college_status} /> · {formatDate(event.event_date)}
          </p>
        </div>
        <span className="chip chip-neutral">{event.category}</span>
      </div>
      <dl className="kv compact">
        <dt>Expected footfall</dt><dd>{formatNumber(event.expected_footfall)} <EstimatedBadge /></dd>
        <dt>Funding needed</dt><dd>{formatMoney(event.funding_needed)}</dd>
        <dt>Audience</dt><dd>{event.audience_notes || '—'}</dd>
      </dl>

      <h4 className="subhead">Evidence</h4>
      <ul className="evidence-review">
        {event.evidence.map((ev) => (
          <li key={ev.id}>
            <div>
              <span className="chip chip-neutral">{config?.EVIDENCE_TYPES?.[ev.type] || ev.type}</span>{' '}
              <a href={ev.url} target="_blank" rel="noreferrer">{ev.title || ev.url}</a>{' '}
              <StatusChip status={ev.review_status} />
            </div>
            {ev.review_status === 'PENDING' && (
              <DecisionBar compact onDecide={(approve, note) =>
                decide(`/evidence/${ev.id}/review-verification`, approve, note, {}, approve ? 'Evidence approved' : 'Evidence rejected')} />
            )}
          </li>
        ))}
      </ul>

      {!collegeReady && <div className="alert-warning" role="status">Verify the college first, then this event can be approved.</div>}
      <DecisionBar
        approveLabel="Verify event"
        rejectLabel="Request changes"
        onDecide={(approve, note) =>
          decide(`/events/${event.id}/verify`, approve, note,
            registrations === '' ? {} : { verifiedRegistrations: Number(registrations) },
            approve ? 'Event verified and now discoverable' : 'Sent back to the organiser')}
      >
        <Field label="Verified registrations (optional)" type="number" min="0" value={registrations}
          onChange={(e) => setRegistrations(e.target.value)}
          hint="Only fill this in if the registrations evidence proves the number. It is shown to sponsors as Verified." />
      </DecisionBar>
    </Card>
  );
}
