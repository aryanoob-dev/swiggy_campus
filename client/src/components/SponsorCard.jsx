/**
 * SponsorCard.jsx
 * Restaurant sponsor summary for students: budget range, rating, past sponsorships,
 * and (when scored against an event) the match score with reasons.
 */

import React from 'react';
import { formatMoney } from '../lib/format';
import { MatchScore } from './ui';

export default function SponsorCard({ sponsor, action }) {
  return (
    <article className="card ui-card sponsor-card">
      <div className="event-card-top">
        <div>
          <h2>{sponsor.name}</h2>
          <p className="muted">{sponsor.cuisine} · {sponsor.location}</p>
        </div>
        {sponsor.fits_budget === true && <span className="chip chip-green"><span aria-hidden="true">✓</span> Budget fits</span>}
      </div>
      <dl className="kv compact">
        <dt>Budget</dt>
        <dd>{formatMoney(sponsor.budget_min)} – {formatMoney(sponsor.budget_max)}</dd>
        <dt>Rating</dt>
        <dd>{sponsor.rating_avg ? `★ ${sponsor.rating_avg} (${sponsor.rating_count})` : 'No reviews yet'}</dd>
        <dt>Sponsored</dt>
        <dd>{sponsor.past_sponsorships} event{sponsor.past_sponsorships === 1 ? '' : 's'}</dd>
      </dl>
      {sponsor.about && <p className="muted">{sponsor.about}</p>}
      {sponsor.match && <MatchScore match={sponsor.match} />}
      {action}
    </article>
  );
}
