/**
 * SponsorDiscovery.jsx
 * Students browse restaurant sponsors (/campus/sponsors). Choosing one of their events
 * ranks sponsors by match score and can hide sponsors whose budget does not fit.
 * With an event chosen, each card has a "Send proposal" action.
 */

import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import CampusNav from '../../components/CampusNav';
import SponsorCard from '../../components/SponsorCard';
import SendProposal from '../../components/SendProposal';
import { Card, EmptyState, ErrorState, Field, Skeleton } from '../../components/ui';

export default function SponsorDiscovery() {
  const [params, setParams] = useSearchParams();
  const myEvents = useApi('/events/mine');
  const config = useConfig();
  const [filters, setFilters] = useState({ city: '', category: '', q: '', budgetFits: true });
  const [applied, setApplied] = useState(filters);
  const eventId = params.get('eventId') || '';
  const selectedEvent = (myEvents.data || []).find((ev) => String(ev.id) === eventId);

  // Debounce typing in the filters
  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 300);
    return () => clearTimeout(t);
  }, [filters]);

  const query = new URLSearchParams();
  if (eventId) query.set('eventId', eventId);
  if (eventId && applied.budgetFits) query.set('budgetFits', 'true');
  for (const key of ['city', 'category', 'q']) if (applied[key]) query.set(key, applied[key]);
  const sponsors = useApi(`/sponsors?${query}`);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect · Find sponsors</p>
        <h1>Restaurants open to sponsoring</h1>
      </header>

      <Card as="form" className="filters" onSubmit={(e) => e.preventDefault()} aria-label="Sponsor filters">
        <Field as="select" label="Match against my event" value={eventId}
          onChange={(e) => setParams(e.target.value ? { eventId: e.target.value } : {})}>
          <option value="">No event selected</option>
          {(myEvents.data || []).map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
        </Field>
        <Field label="Search" value={filters.q} onChange={set('q')} placeholder="Name or cuisine" />
        <Field label="City" value={filters.city} onChange={set('city')} placeholder="e.g. Pune" />
        <Field as="select" label="Category they sponsor" value={filters.category} onChange={set('category')}>
          <option value="">Any</option>
          {(config?.EVENT_CATEGORIES || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </Field>
        {eventId && (
          <label className="toggle">
            <input type="checkbox" checked={filters.budgetFits} onChange={set('budgetFits')} />
            Only sponsors whose budget fits
          </label>
        )}
      </Card>

      {sponsors.loading && <Card><Skeleton lines={4} /></Card>}
      {sponsors.error && <Card><ErrorState message={sponsors.error} onRetry={sponsors.reload} /></Card>}
      {sponsors.data?.length === 0 && (
        <Card>
          <EmptyState icon="🔍" title="No sponsors match these filters">
            {eventId && filters.budgetFits ? 'Try turning off "Only sponsors whose budget fits", or add a smaller package.' : 'Try clearing a filter.'}
          </EmptyState>
        </Card>
      )}
      {sponsors.data?.length > 0 && (
        <>
          {!eventId && myEvents.data?.length === 0 && (
            <p className="muted">
              <Link to="/campus/student/events/new">Create an event</Link> to see match scores.
            </p>
          )}
          <div className="card-grid">
            {sponsors.data.map((s) => (
              <SponsorCard key={s.restaurant_id} sponsor={s}
                action={selectedEvent && <SendProposal event={selectedEvent} sponsor={s} />} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
