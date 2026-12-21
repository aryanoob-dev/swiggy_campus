/**
 * ProposalPage.jsx
 * The shared proposal screen (/campus/proposals/:id), the same page for organiser and restaurant.
 * Desktop: two columns. Left = event, credibility, requested package. Right (sticky) =
 * current offer, budget fit, ROI snapshot and the action bar. Below = negotiation timeline
 * with a deliverables diff per version. Mobile: stacked, action bar sticks to the bottom.
 * Only the party who did not send the current offer can accept / counter / reject; the
 * sender can withdraw. The server enforces the same rules.
 */

import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../../api';
import useApi from '../../lib/useApi';
import { formatDate, formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import { Audience } from '../../components/EventCard';
import { DeliverablesEditor, DeliverablesList } from '../../components/Deliverables';
import RoiPanel from '../../components/RoiPanel';
import {
  Button, Card, ErrorState, Field, Modal, Skeleton, StatusChip, VerifiedBadge, useToast,
} from '../../components/ui';

const ACTION_LABEL = { PROPOSE: 'Proposed', COUNTER: 'Counteroffer', ACCEPT: 'Accepted', REJECT: 'Rejected', WITHDRAW: 'Withdrew' };
const dateTime = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function ProposalPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/proposals/${id}`);

  return (
    <div className="container campus-page">
      <CampusNav />
      {loading && !data && <Card><Skeleton lines={6} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data && <ProposalBody p={data} reload={reload} />}
    </div>
  );
}

/** "You" for the caller, otherwise the club or restaurant name. */
const nameFor = (p, role) =>
  role === p.my_role ? 'You' : role === 'ORGANISER' ? p.club_name || 'Organiser' : p.restaurant_name;

/** Budget fit of an amount against the restaurant's saved range. */
function BudgetFit({ restaurant, amount }) {
  if (restaurant.budget_min == null) return <p className="muted">The restaurant has not set a budget.</p>;
  const { budget_min: min, budget_max: max } = restaurant;
  const range = `${formatMoney(min)} – ${formatMoney(max)}`;
  if (amount > max) {
    return <p className="fit fit-over"><span aria-hidden="true">!</span> {formatMoney(amount - max)} above {restaurant.name}'s {range} budget</p>;
  }
  if (amount < min) {
    return <p className="fit fit-ok"><span aria-hidden="true">✓</span> Below {restaurant.name}'s usual minimum ({range})</p>;
  }
  return <p className="fit fit-ok"><span aria-hidden="true">✓</span> Within {restaurant.name}'s {range} budget</p>;
}

function ProposalBody({ p, reload }) {
  const [modal, setModal] = useState(null); // 'accept' | 'reject' | 'withdraw' | 'counter'
  const offer = p.current_offer;
  const first = p.offers[0];
  const open = ['PROPOSAL_SENT', 'NEGOTIATION'].includes(p.status);
  const audience = p.event.verified_registrations ?? p.event.expected_footfall;

  return (
    <>
      <header className="campus-head">
        <p className="eyebrow">Proposal · {p.offers.length} version{p.offers.length === 1 ? '' : 's'}</p>
        <h1>
          {p.event_name} <span className="muted">×</span> {p.restaurant_name} <StatusChip status={p.stage} />
        </h1>
        {open && <p className="muted">Open until {formatDate(p.expires_at)}. Unanswered proposals expire.</p>}
      </header>

      <div className="proposal-layout">
        {/* The offer comes first in the DOM so mobile shows money + actions first; CSS moves it right on desktop. */}
        <aside className="proposal-side">
          <Card className="offer-card">
            <p className="eyebrow">
              {p.status === 'ACCEPTED' ? 'Final terms' : 'Current offer'} · v{offer.version_no}
            </p>
            <p className="muted">
              {ACTION_LABEL[offer.action]} by <strong>{nameFor(p, offer.sender_role)}</strong> · {dateTime(offer.created_at)}
            </p>
            <p className="offer-cash">{formatMoney(offer.cash_amount)}</p>
            {offer.inkind_description && (
              <p>+ {offer.inkind_description}{offer.inkind_value ? ` (worth ${formatMoney(offer.inkind_value)})` : ''}</p>
            )}
            <BudgetFit restaurant={p.restaurant} amount={offer.cash_amount} />
            <h2 className="subhead">Deliverables ({offer.deliverables.length})</h2>
            <DeliverablesList items={offer.deliverables} compact />
            <h2 className="subhead">ROI snapshot</h2>
            <RoiPanel compact audience={audience} audienceVerified={p.event.verified_registrations != null}
              cost={offer.cash_amount + offer.inkind_value} />
            <ActionBar p={p} onOpen={setModal} />
          </Card>
        </aside>

        <div className="proposal-main">
          <Card>
            <h2 className="section-title">Event</h2>
            <p>
              <Link to={`/campus/events/${p.event.id}`}><strong>{p.event.name}</strong></Link>
            </p>
            <p className="muted">
              {p.event.college_name} · {p.event.category} · {formatDate(p.event.event_date)} · {p.event.venue ? `${p.event.venue}, ` : ''}{p.event.city}
            </p>
            <Audience event={p.event} />
          </Card>
          <Card>
            <h2 className="section-title">Credibility</h2>
            <dl className="kv compact">
              <dt>College</dt>
              <dd>{p.event.college_status === 'VERIFIED' ? <VerifiedBadge /> : <StatusChip status={p.event.college_status} />}</dd>
              <dt>Event</dt>
              <dd>{p.event.status === 'VERIFIED' ? <VerifiedBadge>Checked by Swiggy</VerifiedBadge> : <StatusChip status={p.event.status} />}</dd>
              <dt>Organiser</dt>
              <dd>{p.club_name || p.event.organiser_name}</dd>
              <dt>Evidence</dt>
              <dd>{p.event.evidence_count} item{p.event.evidence_count === 1 ? '' : 's'} on the <Link to={`/campus/events/${p.event.id}`}>event page</Link></dd>
            </dl>
          </Card>
          <Card>
            <h2 className="section-title">Requested package{p.package_name ? `: ${p.package_name}` : ''}</h2>
            <p className="offer-cash small">{formatMoney(first.cash_amount)}</p>
            {first.inkind_description && <p className="muted">+ {first.inkind_description}</p>}
            <DeliverablesList items={first.deliverables} />
          </Card>
        </div>
      </div>

      <Card>
        <h2 className="section-title">Negotiation history</h2>
        <Timeline p={p} />
      </Card>

      <ActionModals p={p} modal={modal} onClose={() => setModal(null)} reload={reload} />
    </>
  );
}

function ActionBar({ p, onOpen }) {
  const { can } = p;
  if (can.accept || can.counter || can.reject) {
    return (
      <div className="action-bar">
        <Button onClick={() => onOpen('accept')}>Accept</Button>
        <Button variant="secondary" onClick={() => onOpen('counter')}>Counteroffer</Button>
        <Button variant="ghost" className="danger-text" onClick={() => onOpen('reject')}>Reject</Button>
      </div>
    );
  }
  if (can.withdraw) {
    return (
      <div className="action-bar">
        <p className="muted">Waiting for {p.my_role === 'ORGANISER' ? p.restaurant_name : p.club_name || 'the organiser'} to respond.</p>
        <Button variant="ghost" className="danger-text" onClick={() => onOpen('withdraw')}>Withdraw</Button>
      </div>
    );
  }
  if (p.status === 'ACCEPTED') {
    return (
      <div className="action-bar">
        <p><StatusChip status={p.stage} /> Both parties confirm the agreement next.</p>
        {p.agreement_id && <Link className="btn btn-primary btn-sm" to={`/campus/agreements/${p.agreement_id}`}>Open agreement</Link>}
      </div>
    );
  }
  return <div className="action-bar"><p className="muted">This proposal is closed.</p></div>;
}

function Timeline({ p }) {
  return (
    <ol className="timeline">
      {p.offers.map((o, i) => {
        const isCurrent = o.id === p.current_offer_id;
        const isFinal = p.status === 'ACCEPTED' && (o.action === 'ACCEPT' || p.offers[i + 1]?.action === 'ACCEPT');
        const prev = i > 0 ? p.offers[i - 1] : null;
        const termsChanged = o.action === 'COUNTER' || o.action === 'PROPOSE';
        return (
          <li key={o.id} className={`tl-item tl-${o.action.toLowerCase()} ${isCurrent ? 'tl-current' : ''}`}>
            <div className="tl-dot" aria-hidden="true">{o.version_no}</div>
            <div className="tl-body">
              <p>
                <strong>v{o.version_no} · {ACTION_LABEL[o.action]}</strong> by {nameFor(p, o.sender_role)}
                <small className="muted"> · {dateTime(o.created_at)}</small>{' '}
                {isCurrent && <span className="chip chip-blue">Current</span>}{' '}
                {isFinal && <span className="chip chip-green"><span aria-hidden="true">✓</span> Final</span>}
              </p>
              {termsChanged && (
                <p>
                  <strong>{formatMoney(o.cash_amount)}</strong>
                  {prev && prev.cash_amount !== o.cash_amount && (
                    <span className="muted"> (was {formatMoney(prev.cash_amount)})</span>
                  )}
                  {o.inkind_description && <span className="muted"> + {o.inkind_description}</span>}
                </p>
              )}
              {o.message && <blockquote>“{o.message}”</blockquote>}
              {termsChanged && <DeliverablesList items={o.deliverables} previous={prev?.deliverables} compact />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ActionModals({ p, modal, onClose, reload }) {
  const offer = p.current_offer;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [terms, setTerms] = useState(null);
  const toast = useToast();

  // Reset the form whenever a modal opens
  const [lastModal, setLastModal] = useState(null);
  if (modal !== lastModal) {
    setLastModal(modal);
    setMessage('');
    setError('');
    setTerms(modal === 'counter' ? {
      cashAmount: String(offer.cash_amount),
      inkindDescription: offer.inkind_description || '',
      inkindValue: String(offer.inkind_value || ''),
      deliverables: offer.deliverables,
    } : null);
  }

  async function submit(kind, body) {
    setBusy(true);
    setError('');
    try {
      await request(`/proposals/${p.id}/${kind}`, { method: 'POST', body: JSON.stringify({ ...body, message }) });
      toast({ accept: 'Proposal accepted', reject: 'Proposal rejected', withdraw: 'Proposal withdrawn', counter: 'Counteroffer sent' }[kind]);
      onClose();
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const messageField = (
    <Field as="textarea" rows={2} label="Message (optional)" value={message} onChange={(e) => setMessage(e.target.value)} />
  );
  const counterCash = Number(terms?.cashAmount) || 0;
  const counterCost = counterCash + (Number(terms?.inkindValue) || 0);
  const audience = p.event.verified_registrations ?? p.event.expected_footfall;

  return (
    <>
      <Modal open={modal === 'accept'} onClose={onClose} title="Accept these terms?">
        {error && <div className="alert-error" role="alert">{error}</div>}
        <p className="offer-cash">{formatMoney(offer.cash_amount)}</p>
        {offer.inkind_description && <p>+ {offer.inkind_description}</p>}
        <DeliverablesList items={offer.deliverables} />
        <p className="muted">Accepting creates an agreement that both of you confirm before any campaign starts.</p>
        {messageField}
        <div className="wizard-actions">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => submit('accept')} loading={busy}>Accept proposal</Button>
        </div>
      </Modal>

      <Modal open={modal === 'reject' || modal === 'withdraw'} onClose={onClose}
        title={modal === 'withdraw' ? 'Withdraw your offer?' : 'Reject this proposal?'}>
        {error && <div className="alert-error" role="alert">{error}</div>}
        <p>This ends the negotiation. The full history stays visible to both of you.</p>
        {messageField}
        <div className="wizard-actions">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={() => submit(modal)} loading={busy}>
            {modal === 'withdraw' ? 'Withdraw' : 'Reject'}
          </Button>
        </div>
      </Modal>

      <Modal open={modal === 'counter'} onClose={onClose} title="Make a counteroffer" wide>
        {terms && (
          <form onSubmit={(e) => { e.preventDefault(); submit('counter', terms); }}>
            {error && <div className="alert-error" role="alert">{error}</div>}
            <div className="form-grid">
              <Field label="Cash (₹)" type="number" min="0" required value={terms.cashAmount}
                onChange={(e) => setTerms((t) => ({ ...t, cashAmount: e.target.value }))} />
              <Field label="In-kind value (₹)" type="number" min="0" value={terms.inkindValue}
                onChange={(e) => setTerms((t) => ({ ...t, inkindValue: e.target.value }))} />
              <Field label="In-kind contribution" value={terms.inkindDescription}
                onChange={(e) => setTerms((t) => ({ ...t, inkindDescription: e.target.value }))} />
            </div>
            <BudgetFit restaurant={p.restaurant} amount={counterCash} />
            <DeliverablesEditor value={terms.deliverables} onChange={(deliverables) => setTerms((t) => ({ ...t, deliverables }))} />
            <h3 className="subhead">ROI with these terms</h3>
            <RoiPanel compact audience={audience} audienceVerified={p.event.verified_registrations != null} cost={counterCost} />
            {messageField}
            <div className="wizard-actions">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button type="submit" loading={busy}>Send counteroffer</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
