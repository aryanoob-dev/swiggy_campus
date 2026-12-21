/**
 * AgreementPage.jsx
 * The agreement after a proposal is accepted (/campus/agreements/:id), same page for both
 * sides. Both confirm the final terms; then deliverables get evidence links and a review by
 * the other party; the restaurant runs campaigns; once everything is approved either side
 * leaves a 1-5 review. The server decides what each side may do (the `can` flags).
 */

import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../../api';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import { formatDate, formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import { DeliverablesList } from '../../components/Deliverables';
import {
  Button, Card, DecisionBar, EmptyState, ErrorState, Field, Skeleton, StatusChip, useToast,
} from '../../components/ui';

const post = (path, body) => request(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });

export default function AgreementPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi(`/agreements/${id}`);
  return (
    <div className="container campus-page">
      <CampusNav />
      {loading && !data && <Card><Skeleton lines={6} /></Card>}
      {error && <Card><ErrorState message={error} onRetry={reload} /></Card>}
      {data && <Body a={data} reload={reload} />}
    </div>
  );
}

function Body({ a, reload }) {
  const mine = a.my_role;
  const other = mine === 'ORGANISER' ? a.restaurant_name : a.club_name || 'the organiser';
  const waiting = a.status === 'AWAITING_CONFIRMATION';
  return (
    <>
      <header className="campus-head">
        <p className="eyebrow">Agreement</p>
        <h1>{a.event_name} <span className="muted">×</span> {a.restaurant_name} <StatusChip status={a.stage} /></h1>
        <p className="muted">
          <Link to={`/campus/proposals/${a.proposal_id}`}>View negotiation history</Link>
          {a.event_date ? ` · Event on ${formatDate(a.event_date)}` : ''}
        </p>
      </header>

      <Card>
        <h2 className="section-title">{waiting ? 'Final terms to confirm' : 'Agreed terms'}</h2>
        <p className="offer-cash">{formatMoney(a.final_cash)}</p>
        {a.final_inkind_description && (
          <p>+ {a.final_inkind_description}{a.final_inkind_value ? ` (worth ${formatMoney(a.final_inkind_value)})` : ''}</p>
        )}
        <p className="muted">Money is agreed here and settled directly between you and {other}. Swiggy does not process this payment.</p>
        <h3 className="subhead">Deliverables ({a.final_deliverables.length})</h3>
        <DeliverablesList items={a.final_deliverables} />
        {waiting && <ConfirmBar a={a} other={other} reload={reload} />}
      </Card>

      {!waiting && <Board a={a} reload={reload} />}
      {!waiting && <Campaigns a={a} reload={reload} />}
      {(a.can.review || a.reviews.length > 0) && <Reviews a={a} reload={reload} />}
    </>
  );
}

function ConfirmBar({ a, other, reload }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirmedByMe = a.my_role === 'ORGANISER' ? a.organiser_confirmed_at : a.restaurant_confirmed_at;
  const empty = a.final_deliverables.length === 0;

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await post(`/agreements/${a.id}/confirm`);
      toast('Confirmed. Waiting for the other side if they have not yet.');
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="action-bar">
      {empty && <p className="field-error" role="alert">There are no deliverables in the final offer. Ask for a counteroffer before confirming.</p>}
      {confirmedByMe
        ? <p><StatusChip status="PENDING" /> You confirmed. Waiting for {other} to confirm.</p>
        : <Button onClick={confirm} loading={busy} disabled={empty}>Confirm agreement</Button>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

function Board({ a, reload }) {
  const config = useConfig();
  return (
    <Card>
      <h2 className="section-title">Deliverables · {a.deliverables.filter((d) => d.status === 'APPROVED').length} of {a.deliverables.length} approved</h2>
      <ul className="deliverable-board">
        {a.deliverables.map((d) => {
          const type = config?.DELIVERABLE_TYPES?.[d.type];
          return (
            <li key={d.id} className="board-item">
              <div className="board-head">
                <strong>{type?.label || d.type}{d.quantity ? ` × ${d.quantity}` : ''}</strong>
                <StatusChip status={d.status} />
              </div>
              <p>{d.description}</p>
              <p className="muted small-text">
                Done by {d.owner === 'RESTAURANT' ? a.restaurant_name : 'the organiser'}
                {type ? ` · Measured by: ${type.measured}` : ''}
              </p>
              {d.evidence.length > 0 && (
                <ul className="evidence-list">
                  {d.evidence.map((ev) => (
                    <li key={ev.id}>
                      <a href={ev.link_url} target="_blank" rel="noreferrer noopener">{ev.link_url}</a>
                      {ev.note && <span className="muted"> · {ev.note}</span>}
                      <StatusChip status={ev.review_status} />
                      {ev.reviewer_note && <p className="muted small-text">Reviewer: {ev.reviewer_note}</p>}
                    </li>
                  ))}
                </ul>
              )}
              {d.can_upload && <EvidenceForm deliverable={d} reload={reload} />}
              {d.can_review && (
                <DecisionBar approveLabel="Approve evidence" rejectLabel="Request changes" compact
                  onDecide={async (approve, note) => {
                    const pending = d.evidence.filter((ev) => ev.review_status === 'PENDING').pop();
                    await post(`/evidence/${pending.id}/review`, { approve, note });
                    reload();
                  }} />
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function EvidenceForm({ deliverable, reload }) {
  const toast = useToast();
  const [linkUrl, setLinkUrl] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post(`/deliverables/${deliverable.id}/evidence`, { linkUrl: linkUrl.trim(), note: note.trim() });
      toast('Evidence sent for review');
      setLinkUrl('');
      setNote('');
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="evidence-form" onSubmit={submit}>
      <Field label="Evidence link" type="url" required value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
        placeholder="https://" hint="A photo, post or document link. File upload comes later." error={error} />
      <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button size="sm" type="submit" loading={busy}>Send evidence</Button>
    </form>
  );
}

function Campaigns({ a, reload }) {
  const config = useConfig();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post(`/agreements/${a.id}/campaigns`, {
        type: form.type, title: form.title.trim(), couponCode: form.couponCode?.trim(),
        startDate: form.startDate || undefined, endDate: form.endDate || undefined,
      });
      setForm(null);
      toast('Campaign created');
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(id, action) {
    try {
      await post(`/campaigns/${id}/${action}`);
      reload();
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <Card>
      <div className="section-head">
        <h2 className="section-title">Campaigns</h2>
        {a.can.create_campaign && !form && (
          <Button size="sm" variant="outline" onClick={() => setForm({ type: 'COUPON', title: '', couponCode: '' })}>+ New campaign</Button>
        )}
      </div>
      {form && (
        <form className="evidence-form" onSubmit={create}>
          <Field as="select" label="Type" value={form.type} onChange={set('type')}>
            {Object.entries(config?.CAMPAIGN_TYPES || { COUPON: 'Coupon' }).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Field>
          <Field label="Title" required value={form.title} onChange={set('title')} />
          {form.type === 'COUPON' && (
            <Field label="Coupon code" value={form.couponCode} onChange={set('couponCode')} hint="3-30 letters or numbers" />
          )}
          <Field label="Start date" type="date" value={form.startDate || ''} onChange={set('startDate')} />
          <Field label="End date" type="date" value={form.endDate || ''} onChange={set('endDate')} error={error} />
          <div className="decision-actions">
            <Button size="sm" type="submit" loading={busy}>Create campaign</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setForm(null)}>Cancel</Button>
          </div>
        </form>
      )}
      {a.campaigns.length === 0 && !form && (
        <EmptyState icon="📣" title="No campaigns yet">
          {a.can.create_campaign ? 'Create a coupon or offer campaign so results can be measured.' : 'The restaurant will set up a campaign here.'}
        </EmptyState>
      )}
      <ul className="campaign-list">
        {a.campaigns.map((c) => (
          <li key={c.id} className="board-item">
            <div className="board-head">
              <strong>{c.title}</strong>
              <span className={`chip ${c.status === 'LIVE' ? 'chip-blue' : 'chip-neutral'}`}>{c.status === 'LIVE' ? '▶ Live' : c.status === 'ENDED' ? '■ Ended' : '✎ Draft'}</span>
            </div>
            <p className="muted small-text">
              {config?.CAMPAIGN_TYPES?.[c.type] || c.type}{c.coupon_code ? ` · Code ${c.coupon_code}` : ''}
              {c.start_date ? ` · ${formatDate(c.start_date)}` : ''}{c.end_date ? ` – ${formatDate(c.end_date)}` : ''}
            </p>
            <div className="decision-actions">
              <Link className="btn btn-outline btn-sm" to={`/campus/campaigns/${c.id}`}>View results</Link>
              {a.my_role === 'RESTAURANT' && c.status === 'DRAFT' && <Button size="sm" onClick={() => act(c.id, 'launch')}>Launch</Button>}
              {a.my_role === 'RESTAURANT' && c.status === 'LIVE' && <Button size="sm" variant="danger" onClick={() => act(c.id, 'end')}>End campaign</Button>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Reviews({ a, reload }) {
  const toast = useToast();
  const [rating, setRating] = useState('5');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await post(`/agreements/${a.id}/review`, { rating: Number(rating), comment: comment.trim() });
      toast('Thanks for your review');
      reload();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Card>
      <h2 className="section-title">Reviews</h2>
      {a.reviews.map((r) => (
        <p key={r.id}>
          <span aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>{' '}
          <strong>{r.reviewer_role === 'ORGANISER' ? a.club_name || 'Organiser' : a.restaurant_name}</strong>
          {r.comment ? `: ${r.comment}` : ''}
        </p>
      ))}
      {a.can.review && (
        <form className="evidence-form" onSubmit={submit}>
          <Field as="select" label="Rating" value={rating} onChange={(e) => setRating(e.target.value)}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} out of 5</option>)}
          </Field>
          <Field label="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} error={error} />
          <Button size="sm" type="submit">Submit review</Button>
        </form>
      )}
    </Card>
  );
}
