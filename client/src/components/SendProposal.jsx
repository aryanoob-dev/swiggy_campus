/**
 * SendProposal.jsx
 * "Send proposal" button + modal: the organiser picks one of their event's packages
 * and adds a message. Shows whether each package fits the sponsor's budget.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { request } from '../api';
import useApi from '../lib/useApi';
import { formatMoney } from '../lib/format';
import { PackageCard } from './Packages';
import { Button, EmptyState, ErrorState, Field, Modal, Skeleton, useToast } from './ui';

function PackagePicker({ event, sponsor, onClose }) {
  const { data, error, loading, reload } = useApi(`/events/${event.id}/packages`);
  const [packageId, setPackageId] = useState(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();

  async function send() {
    setSending(true);
    setSendError('');
    try {
      const proposal = await request('/proposals', {
        method: 'POST',
        body: JSON.stringify({ eventId: event.id, restaurantId: sponsor.restaurant_id, packageId, message }),
      });
      toast(`Proposal sent to ${sponsor.name}`);
      navigate(`/campus/proposals/${proposal.id}`);
    } catch (err) {
      setSendError(err.message);
      setSending(false);
    }
  }

  if (loading) return <Skeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (data.length === 0) {
    return (
      <EmptyState icon="🎁" title="Build a package first"
        action={<Link className="btn btn-primary" to={`/campus/events/${event.id}#packages`} onClick={onClose}>Build packages</Link>}>
        A proposal sends one of your packages, so sponsors see exactly what they get.
      </EmptyState>
    );
  }

  return (
    <>
      {sendError && <div className="alert-error" role="alert">{sendError}</div>}
      <fieldset className="pkg-picker">
        <legend>Choose a package for {sponsor.name} ({formatMoney(sponsor.budget_min)} – {formatMoney(sponsor.budget_max)} budget)</legend>
        {data.map((pkg) => {
          const fits = pkg.cash_amount >= sponsor.budget_min && pkg.cash_amount <= sponsor.budget_max;
          return (
            <label key={pkg.id} className={`pkg-option ${packageId === pkg.id ? 'selected' : ''}`}>
              <input type="radio" name="package" checked={packageId === pkg.id} onChange={() => setPackageId(pkg.id)} />
              <PackageCard pkg={pkg}>
                <span className={`chip chip-${fits ? 'green' : 'amber'}`}>
                  <span aria-hidden="true">{fits ? '✓' : '!'}</span> {fits ? 'Fits their budget' : 'Outside their budget'}
                </span>
              </PackageCard>
            </label>
          );
        })}
      </fieldset>
      <Field as="textarea" rows={3} label="Message" value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Why your event is a good fit for them" />
      <div className="wizard-actions">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button onClick={send} loading={sending} disabled={!packageId}>Send proposal</Button>
      </div>
    </>
  );
}

export default function SendProposal({ event, sponsor }) {
  const [open, setOpen] = useState(false);
  if (!event) return null;
  const ready = event.status === 'VERIFIED';
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} disabled={!ready}
        title={ready ? undefined : 'Your event must be verified before you can send proposals'}>
        Send proposal
      </Button>
      {!ready && <small className="muted">Available once {event.name} is verified</small>}
      <Modal open={open} onClose={() => setOpen(false)} title={`Propose ${event.name} to ${sponsor.name}`} wide>
        <PackagePicker event={event} sponsor={sponsor} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}
