/**
 * Results.jsx
 * Rollup analytics (/campus/results): the restaurant sees spend, attributed results and ROI
 * across its campaigns; the student sees what sponsors secured and the reach it produced.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../AuthContext';
import useApi from '../../lib/useApi';
import { formatMoney, formatNumber } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import AnalyticsView from '../../components/Analytics';
import { Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';

export default function Results() {
  const { user } = useAuth();
  const restaurant = user?.role === 'restaurant';
  const { data, error, loading, reload } = useApi(restaurant ? '/restaurant/analytics' : '/organiser/analytics');
  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect</p>
        <h1>{restaurant ? 'Campaign analytics' : 'Sponsorship results'}</h1>
      </header>
      {loading && !data && <Card><Skeleton lines={5} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data && (
        <>
          <Card>
            <dl className="kv">
              {restaurant ? (
                <>
                  <dt>Total spend</dt><dd>{formatMoney(data.spend)}</dd>
                  <dt>Live campaigns</dt><dd>{data.live_campaigns}</dd>
                </>
              ) : (
                <>
                  <dt>Cash secured</dt><dd>{formatMoney(data.secured_cash)}</dd>
                  <dt>In-kind secured</dt><dd>{formatMoney(data.secured_inkind)}</dd>
                  <dt>Agreements</dt><dd>{formatNumber(data.agreements)}</dd>
                </>
              )}
            </dl>
          </Card>
          {data.campaigns.length === 0 ? (
            <Card><EmptyState icon="📊" title="No campaigns yet">Results appear once a campaign is created under an agreement.</EmptyState></Card>
          ) : (
            <>
              <AnalyticsView data={data} />
              <Card>
                <h2 className="section-title">Campaigns</h2>
                <ul className="campaign-list">
                  {data.campaigns.map((c) => (
                    <li key={c.id} className="board-item">
                      <div className="board-head">
                        <Link to={`/campus/campaigns/${c.id}`}><strong>{c.title}</strong></Link>
                        <span className="chip chip-neutral">{c.status}</span>
                      </div>
                      <p className="muted small-text">
                        {c.event_name} · Orders {c.orders == null ? 'not available yet' : formatNumber(c.orders)} · Sales {c.sales == null ? 'not available yet' : formatMoney(c.sales)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
