/**
 * EventWizard.jsx
 * Create / edit an event in four steps: Basics -> Audience & funding -> Evidence -> Review & submit.
 * New-event fields autosave to localStorage until the draft is saved to the server
 * (on leaving step 2); after that every "Next" saves the draft on the server.
 * Routes: /campus/student/events/new and /campus/student/events/:id/edit
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { request } from '../../api';
import useConfig from '../../lib/useConfig';
import { formatDate, formatMoney, formatNumber } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import {
  Button, Card, EmptyState, ErrorState, EstimatedBadge, Field, Skeleton, StatusChip, Stepper, useToast,
} from '../../components/ui';

const STEPS = ['Basics', 'Audience & funding', 'Evidence', 'Review & submit'];
const LOCAL_DRAFT_KEY = 'campus_new_event_draft';
const EMPTY = {
  name: '', category: '', description: '', venue: '', city: '', eventDate: '',
  expectedFootfall: '', fundingNeeded: '', audienceNotes: '',
};
const today = () => new Date().toISOString().slice(0, 10);

/** Server event row -> form fields */
const toForm = (e) => ({
  name: e.name, category: e.category, description: e.description || '', venue: e.venue || '', city: e.city,
  eventDate: e.event_date, expectedFootfall: String(e.expected_footfall), fundingNeeded: String(e.funding_needed),
  audienceNotes: e.audience_notes || '',
});

/** Per-step validation; returns { field: message } */
function validate(step, f) {
  const errors = {};
  if (step === 0) {
    if (!f.name.trim()) errors.name = 'Give your event a name';
    if (!f.category) errors.category = 'Pick a category';
    if (!f.city.trim()) errors.city = 'Where is it happening?';
    if (!f.eventDate) errors.eventDate = 'Pick a date';
    else if (f.eventDate < today()) errors.eventDate = 'The date cannot be in the past';
  }
  if (step === 1) {
    if (!(Number.isInteger(+f.expectedFootfall) && +f.expectedFootfall > 0)) errors.expectedFootfall = 'Enter a whole number above 0';
    if (!(Number.isInteger(+f.fundingNeeded) && +f.fundingNeeded > 0)) errors.fundingNeeded = 'Enter whole rupees above 0';
  }
  return errors;
}

export default function EventWizard() {
  const { id: routeId } = useParams();
  const [eventId, setEventId] = useState(routeId ? Number(routeId) : null);
  const [status, setStatus] = useState('DRAFT');
  const [verifierNote, setVerifierNote] = useState('');
  const [form, setForm] = useState(() => {
    if (routeId) return EMPTY;
    try {
      return { ...EMPTY, ...JSON.parse(localStorage.getItem(LOCAL_DRAFT_KEY) || '{}') };
    } catch {
      return EMPTY;
    }
  });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(Boolean(routeId));
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [newEvidence, setNewEvidence] = useState({ type: 'COLLEGE_PROOF', title: '', url: '' });
  const config = useConfig();
  const navigate = useNavigate();
  const toast = useToast();

  // Edit mode: load the event and its evidence. New mode: prefill city from the organiser's college.
  useEffect(() => {
    if (routeId) {
      Promise.all([request(`/events/${routeId}`), request(`/events/${routeId}/evidence`)])
        .then(([event, ev]) => {
          setForm(toForm(event));
          setStatus(event.status);
          setVerifierNote(event.verifier_note || '');
          setEvidence(ev);
        })
        .catch((err) => setLoadError(err.message))
        .finally(() => setLoading(false));
    } else {
      request('/sponsorship/me').then((me) => {
        if (!me.organiserProfile) navigate('/campus/student/profile', { replace: true });
        else setForm((f) => (f.city ? f : { ...f, city: me.organiserProfile.city }));
      }).catch(() => {});
    }
  }, [routeId, navigate]);

  // Local autosave until the draft exists on the server
  useEffect(() => {
    if (!eventId) localStorage.setItem(LOCAL_DRAFT_KEY, JSON.stringify(form));
  }, [form, eventId]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function saveDraft() {
    const body = JSON.stringify(form);
    const saved = eventId
      ? await request(`/events/${eventId}`, { method: 'PUT', body })
      : await request('/events', { method: 'POST', body });
    if (!eventId) {
      setEventId(saved.id);
      localStorage.removeItem(LOCAL_DRAFT_KEY);
    }
    return saved;
  }

  async function next() {
    const stepErrors = validate(step, form);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length) return;
    setSaveError('');
    // Save once all required fields exist (end of step 2), and on every later step for drafts
    if (step >= 1 && status === 'DRAFT') {
      setSaving(true);
      try {
        await saveDraft();
      } catch (err) {
        setSaveError(err.message);
        return;
      } finally {
        setSaving(false);
      }
    }
    setStep((s) => s + 1);
  }

  async function saveAndExit() {
    const stepErrors = { ...validate(0, form), ...validate(1, form) };
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length) {
      setStep(Object.keys(validate(0, form)).length ? 0 : 1);
      return;
    }
    setSaving(true);
    try {
      await saveDraft();
      toast('Draft saved');
      navigate(`/campus/events/${eventId}`);
    } catch (err) {
      setSaveError(err.message);
      setSaving(false);
    }
  }

  async function addEvidence(e) {
    e.preventDefault();
    setSaveError('');
    try {
      const created = await request(`/events/${eventId}/evidence`, { method: 'POST', body: JSON.stringify(newEvidence) });
      setEvidence((list) => [...list, created]);
      setNewEvidence({ type: newEvidence.type, title: '', url: '' });
      toast('Evidence added');
    } catch (err) {
      setSaveError(err.message);
    }
  }

  async function submit() {
    setSaving(true);
    setSaveError('');
    try {
      await saveDraft();
      await request(`/events/${eventId}/submit`, { method: 'POST' });
      toast('Submitted for verification');
      navigate(`/campus/events/${eventId}`);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="container campus-page"><Card><Skeleton lines={6} /></Card></div>;
  if (loadError) return <div className="container campus-page"><Card><ErrorState message={loadError} /></Card></div>;
  if (status !== 'DRAFT') {
    return (
      <div className="container campus-page narrow">
        <Card>
          <EmptyState icon="🔒" title="This event can no longer be edited"
            action={<Link className="btn btn-primary" to={`/campus/events/${eventId}`}>View event</Link>}>
            Events are locked once submitted for verification.
          </EmptyState>
        </Card>
      </div>
    );
  }

  const categories = config?.EVENT_CATEGORIES || [];
  const evidenceTypes = config?.EVIDENCE_TYPES || {};

  return (
    <div className="container campus-page narrow">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">{eventId ? 'Edit draft' : 'New event'} <StatusChip status="DRAFT" /></p>
        <h1>{form.name || 'Create your event'}</h1>
      </header>

      {verifierNote && (
        <div className="alert-warning" role="status">
          <strong>Changes requested by the Swiggy reviewer:</strong> {verifierNote}
        </div>
      )}

      <Card>
        <Stepper steps={STEPS} current={step} label="Event form steps" />
      </Card>

      <Card>
        {saveError && <div className="alert-error" role="alert">{saveError}</div>}

        {step === 0 && (
          <div className="form-grid">
            <Field label="Event name" value={form.name} onChange={set('name')} error={errors.name} placeholder="Mind Spark 2027" />
            <Field as="select" label="Category" value={form.category} onChange={set('category')} error={errors.category}>
              <option value="">Select a category</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </Field>
            <Field label="Date" type="date" min={today()} value={form.eventDate} onChange={set('eventDate')} error={errors.eventDate} />
            <Field label="City" value={form.city} onChange={set('city')} error={errors.city} />
            <Field label="Venue" value={form.venue} onChange={set('venue')} placeholder="Main ground, auditorium…" />
            <Field as="textarea" rows={3} label="What happens at the event?" value={form.description} onChange={set('description')} />
          </div>
        )}

        {step === 1 && (
          <div className="form-grid">
            <Field label="Expected footfall" type="number" min="1" step="1" value={form.expectedFootfall}
              onChange={set('expectedFootfall')} error={errors.expectedFootfall}
              hint="Your best estimate. Sponsors see it marked as Estimated until registrations are verified." />
            <Field label="Funding needed (₹)" type="number" min="1" step="1" value={form.fundingNeeded}
              onChange={set('fundingNeeded')} error={errors.fundingNeeded}
              hint="Total sponsorship you are looking for. You will split it into packages later." />
            <Field as="textarea" rows={3} label="Who attends?" value={form.audienceNotes} onChange={set('audienceNotes')}
              hint='e.g. "70% UG students, 18-22, from 20 colleges"' />
          </div>
        )}

        {step === 2 && (
          <>
            <p className="muted">
              Evidence helps the Swiggy reviewer verify your event. Add links (Google Drive, Instagram, a website).
              A registrations export lets the reviewer record <strong>verified registrations</strong> next to your estimate.
            </p>
            {evidence.length > 0 ? (
              <ul className="evidence-list">
                {evidence.map((ev) => (
                  <li key={ev.id}>
                    <span className="chip chip-neutral">{evidenceTypes[ev.type] || ev.type}</span>
                    <a href={ev.url} target="_blank" rel="noreferrer">{ev.title || ev.url}</a>
                    <StatusChip status={ev.review_status} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="📎" title="No evidence yet">At least one item is needed before you can submit.</EmptyState>
            )}
            <form className="evidence-form" onSubmit={addEvidence}>
              <Field as="select" label="Type" value={newEvidence.type}
                onChange={(e) => setNewEvidence((v) => ({ ...v, type: e.target.value }))}>
                {Object.entries(evidenceTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Field>
              <Field label="Title" value={newEvidence.title} placeholder="Last year's attendance report"
                onChange={(e) => setNewEvidence((v) => ({ ...v, title: e.target.value }))} />
              <Field label="Link" type="url" required value={newEvidence.url} placeholder="https://"
                onChange={(e) => setNewEvidence((v) => ({ ...v, url: e.target.value }))} />
              <Button type="submit" variant="secondary">Add evidence</Button>
            </form>
          </>
        )}

        {step === 3 && (
          <dl className="kv review-list">
            <dt>Event</dt><dd>{form.name} · {form.category}</dd>
            <dt>When & where</dt><dd>{formatDate(form.eventDate)} · {form.venue ? `${form.venue}, ` : ''}{form.city}</dd>
            <dt>Footfall</dt><dd>{formatNumber(+form.expectedFootfall)} <EstimatedBadge /></dd>
            <dt>Funding needed</dt><dd>{formatMoney(+form.fundingNeeded)}</dd>
            <dt>Audience</dt><dd>{form.audienceNotes || '—'}</dd>
            <dt>Evidence</dt><dd>{evidence.length} item{evidence.length === 1 ? '' : 's'}</dd>
          </dl>
        )}

        <div className="wizard-actions">
          {step > 0 && <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>Back</Button>}
          {eventId && step < 3 && (
            <Button variant="secondary" onClick={saveAndExit} disabled={saving}>Save & exit</Button>
          )}
          {step < 3 ? (
            <Button onClick={next} loading={saving}>{step === 1 ? 'Save draft & continue' : 'Next'}</Button>
          ) : (
            <Button onClick={submit} loading={saving} disabled={evidence.length === 0}>Submit for verification</Button>
          )}
        </div>
      </Card>
    </div>
  );
}
