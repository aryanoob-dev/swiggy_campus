/**
 * ProposalRow.jsx
 * One proposal in a list: event, counterpart, package, current amount, stage, and a
 * "Your turn" marker when the caller must respond.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatMoney } from '../lib/format';
import { StatusChip } from './ui';

export default function ProposalRow({ proposal: p }) {
  const counterpart = p.my_role === 'ORGANISER' ? p.restaurant_name : p.club_name || 'Organiser';
  return (
    <li className={`proposal-row card ui-card ${p.needs_action ? 'needs-action' : ''}`}>
      <div className="grow">
        <Link to={`/campus/proposals/${p.id}`} className="stretched">
          <strong>{p.event_name}</strong>
        </Link>
        <span className="muted"> · {counterpart}{p.package_name ? ` · ${p.package_name}` : ''}</span>
        <div className="muted small-text">Event on {formatDate(p.event_date)} · updated {formatDate(p.updated_at)}</div>
      </div>
      <strong>{formatMoney(p.current_cash)}</strong>
      {p.needs_action && <span className="chip chip-blue"><span aria-hidden="true">●</span> Your turn</span>}
      <StatusChip status={p.stage} />
    </li>
  );
}
