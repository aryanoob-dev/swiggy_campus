/**
 * ProposalsList.jsx
 * All of the caller's proposals (/campus/proposals), for organisers and restaurants,
 * with quick filters. Items needing the caller's response come first.
 */

import React, { useState } from 'react';
import useApi from '../../lib/useApi';
import CampusNav from '../../components/CampusNav';
import ProposalRow from '../../components/ProposalRow';
import { Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';

const FILTERS = {
  all: ['All', () => true],
  action: ['Needs your response', (p) => p.needs_action],
  open: ['Open', (p) => ['PROPOSAL_SENT', 'NEGOTIATION'].includes(p.status)],
  accepted: ['Accepted', (p) => p.status === 'ACCEPTED'],
  closed: ['Closed', (p) => ['REJECTED', 'WITHDRAWN', 'EXPIRED'].includes(p.status)],
};

export default function ProposalsList() {
  const { data, error, loading, reload } = useApi('/proposals');
  const [filter, setFilter] = useState('all');
  const list = (data || [])
    .filter(FILTERS[filter][1])
    .sort((a, b) => Number(b.needs_action) - Number(a.needs_action));

  return (
    <div className="container campus-page">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Campus Connect · Proposals</p>
        <h1>Sponsorship proposals</h1>
      </header>

      <div className="filter-chips" role="group" aria-label="Filter proposals">
        {Object.entries(FILTERS).map(([key, [label, test]]) => (
          <button key={key} type="button" aria-pressed={filter === key}
            className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-outline'}`} onClick={() => setFilter(key)}>
            {label}{data ? ` (${data.filter(test).length})` : ''}
          </button>
        ))}
      </div>

      {loading && <Card><Skeleton lines={4} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data && list.length === 0 && (
        <Card><EmptyState icon="📨" title="Nothing here">Proposals you send or receive will show up here.</EmptyState></Card>
      )}
      {list.length > 0 && <ul className="proposal-list">{list.map((p) => <ProposalRow key={p.id} proposal={p} />)}</ul>}
    </div>
  );
}
