/**
 * CampaignAnalytics.jsx
 * Results of one campaign (/campus/campaigns/:id): KPIs, charts and a per-deliverable table
 * saying how each deliverable is measured and whether that measurement is transaction-backed
 * or an estimate. Both parties of the agreement see the same page.
 */

import React from 'react';
import { Link, useParams } from 'react-router-dom';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import { formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import AnalyticsView from '../../components/Analytics';
import { Card, ErrorState, Skeleton, StatusChip } from '../../components/ui';

const BACKING = {
  TRANSACTION: 'Transaction-backed',
  ESTIMATE: 'Estimated',
  EVIDENCE: 'Evidence only',
};

export default function CampaignAnalytics() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/campaigns/${id}/analytics`);
  const config = useConfig();
  return (
    <div className="container campus-page">
      <CampusNav />
      {loading && !data && <Card><Skeleton lines={6} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data && (
        <>
          <header className="campus-head">
            <p className="eyebrow">Campaign results</p>
            <h1>{data.campaign.title} <span className="chip chip-neutral">{data.campaign.status}</span></h1>
            <p className="muted">
              <Link to={`/campus/agreements/${data.agreement.id}`}>{data.agreement.event_name} × {data.agreement.restaurant_name}</Link>
              {' · '}Cost {formatMoney(data.spend)}
              {data.campaign.coupon_code ? ` · Code ${data.campaign.coupon_code}` : ''}
            </p>
          </header>
          <AnalyticsView data={data} />
          <Card>
            <h2 className="section-title">How each deliverable is measured</h2>
            <table className="measure-table">
              <thead>
                <tr><th>Deliverable</th><th>Measured by</th><th>Backing</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data.deliverables.map((d) => {
                  const t = config?.DELIVERABLE_TYPES?.[d.type];
                  return (
                    <tr key={d.id}>
                      <td>{t?.label || d.type}{d.quantity ? ` × ${d.quantity}` : ''}</td>
                      <td>{t?.measured || '—'}</td>
                      <td>{t ? BACKING[t.backing] : '—'}</td>
                      <td><StatusChip status={d.status} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
