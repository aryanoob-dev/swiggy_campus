/**
 * AgreementsList.jsx
 * All of the caller's agreements (/campus/agreements), newest first, with deliverable progress.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import useApi from '../../lib/useApi';
import { formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import { Card, EmptyState, ErrorState, Skeleton, StatusChip } from '../../components/ui';

export default function AgreementsList() {
  const { data, error, loading, reload } = useApi('/agreements');
  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect</p>
        <h1>Agreements</h1>
      </header>
      {loading && <Card><Skeleton /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data?.length === 0 && (
        <Card>
          <EmptyState icon="📝" title="No agreements yet"
            action={<Link className="btn btn-outline" to="/campus/proposals">See proposals</Link>}>
            An agreement is created when a proposal is accepted.
          </EmptyState>
        </Card>
      )}
      <ul className="proposal-list">
        {(data || []).map((a) => (
          <li key={a.id} className="proposal-row card ui-card">
            <div className="grow">
              <Link to={`/campus/agreements/${a.id}`} className="stretched"><strong>{a.event_name}</strong></Link>
              <span className="muted"> · {a.my_role === 'ORGANISER' ? a.restaurant_name : a.club_name || 'Organiser'}</span>
              <div className="muted small-text">
                {a.deliverables_total > 0 ? `${a.deliverables_approved} of ${a.deliverables_total} deliverables approved` : 'Waiting for both sides to confirm'}
              </div>
            </div>
            <strong>{formatMoney(a.final_cash)}</strong>
            <StatusChip status={a.stage} />
          </li>
        ))}
      </ul>
    </div>
  );
}
