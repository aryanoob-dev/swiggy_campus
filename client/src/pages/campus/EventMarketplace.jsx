/**
 * EventMarketplace.jsx
 * Restaurant event marketplace (/campus/events): verified upcoming college events,
 * filtered and ranked by match score. "Fits my budget" is on by default.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import CampusNav from '../../components/CampusNav';
import EventCard from '../../components/EventCard';
import { Card, EmptyState, ErrorState, Field, Skeleton } from '../../components/ui';

const INITIAL = {
  q: '', category: '', city: '', dateFrom: '', dateTo: '', minFootfall: '', maxFunding: '',
  verifiedOnly: false, fitsBudget: true, sort: 'match',
};

export default function EventMarketplace() {
  const config = useConfig();
  const [filters, setFilters] = useState(INITIAL);
  const [applied, setApplied] = useState(INITIAL);

  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 300);
    return () => clearTimeout(t);
  }, [filters]);

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(applied)) {
    if (typeof value === 'boolean') query.set(key, String(value));
    else if (value) query.set(key, value);
  }
  const { data, error, loading, reload } = useApi(`/events?${query}`);
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect · Event marketplace</p>
        <h1>College events looking for sponsors</h1>
        <p className="muted">Every event here has been checked by a Swiggy reviewer.</p>
      </header>

      {data?.needsProfile && (
        <div className="alert-warning" role="status">
          Set your budget to get match scores and the "Fits my budget" filter.{' '}
          <Link to="/campus/restaurant/budget">Set budget</Link>
        </div>
      )}

      <div className="marketplace">
        <details className="card filters-panel" open>
          <summary>Filters</summary>
          <form onSubmit={(e) => e.preventDefault()} aria-label="Event filters">
            <label className="toggle">
              <input type="checkbox" checked={filters.fitsBudget} onChange={set('fitsBudget')} />
              Fits my budget
            </label>
            <label className="toggle">
              <input type="checkbox" checked={filters.verifiedOnly} onChange={set('verifiedOnly')} />
              Verified registrations only
            </label>
            <Field label="Search" value={filters.q} onChange={set('q')} placeholder="Event or college" />
            <Field as="select" label="Category" value={filters.category} onChange={set('category')}>
              <option value="">Any</option>
              {(config?.EVENT_CATEGORIES || []).map((c) => <option key={c} value={c}>{c}</option>)}
            </Field>
            <Field label="City" value={filters.city} onChange={set('city')} />
            <Field label="From" type="date" value={filters.dateFrom} onChange={set('dateFrom')} />
            <Field label="To" type="date" value={filters.dateTo} onChange={set('dateTo')} />
            <Field label="Min. audience" type="number" min="1" value={filters.minFootfall} onChange={set('minFootfall')} />
            <Field label="Max. funding ask (₹)" type="number" min="1" value={filters.maxFunding} onChange={set('maxFunding')} />
            <Field as="select" label="Sort by" value={filters.sort} onChange={set('sort')}>
              <option value="match">Best match</option>
              <option value="date">Soonest</option>
              <option value="funding">Smallest ask</option>
            </Field>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilters(INITIAL)}>Reset filters</button>
          </form>
        </details>

        <section aria-live="polite" aria-busy={loading}>
          {loading && <Card><Skeleton lines={5} /></Card>}
          {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
          {data?.events.length === 0 && (
            <Card>
              <EmptyState icon="🎟️" title="No events match"
                action={filters.fitsBudget && (
                  <button type="button" className="btn btn-outline" onClick={() => setFilters((f) => ({ ...f, fitsBudget: false }))}>
                    Show events outside my budget
                  </button>
                )}>
                Try widening your filters.
              </EmptyState>
            </Card>
          )}
          {data?.events.length > 0 && (
            <>
              <p className="muted">{data.events.length} event{data.events.length === 1 ? '' : 's'}</p>
              <div className="card-grid">
                {data.events.map((e) => <EventCard key={e.id} event={e} />)}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
