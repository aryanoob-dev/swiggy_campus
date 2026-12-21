/**
 * Packages.jsx
 * PackageBuilder: organisers create / edit / delete up to 3 sponsorship tiers.
 * PackageCard: read-only tier summary used by sponsors and the proposal modal.
 */

import React, { useState } from 'react';
import { request } from '../api';
import useApi from '../lib/useApi';
import useConfig from '../lib/useConfig';
import { formatMoney } from '../lib/format';
import { DeliverablesEditor, DeliverablesList } from './Deliverables';
import { Button, EmptyState, ErrorState, Field, Modal, Skeleton, useToast } from './ui';

export function PackageCard({ pkg, children }) {
  return (
    <article className="package-card">
      <div className="event-card-top">
        <h3>{pkg.name}</h3>
        <strong className="pkg-cash">{formatMoney(pkg.cash_amount)}</strong>
      </div>
      {pkg.inkind_description && (
        <p className="muted">+ {pkg.inkind_description}{pkg.inkind_value ? ` (worth ${formatMoney(pkg.inkind_value)})` : ''}</p>
      )}
      {pkg.description && <p>{pkg.description}</p>}
      <DeliverablesList items={pkg.deliverables} compact />
      {children}
    </article>
  );
}

const toForm = (p) => ({
  name: p?.name || '',
  cashAmount: p ? String(p.cash_amount) : '',
  inkindDescription: p?.inkind_description || '',
  inkindValue: p?.inkind_value ? String(p.inkind_value) : '',
  description: p?.description || '',
  deliverables: p?.deliverables || [],
});

export function PackageBuilder({ event }) {
  const { data, error, loading, reload } = useApi(`/events/${event.id}/packages`);
  const config = useConfig();
  const [editing, setEditing] = useState(null); // null | 'new' | package
  const [form, setForm] = useState(toForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const toast = useToast();
  const max = config?.MAX_PACKAGES_PER_EVENT || 3;
  const locked = ['CLOSED', 'CANCELLED'].includes(event.status);

  const open = (pkg) => {
    setEditing(pkg || 'new');
    setForm(toForm(pkg));
    setFormError('');
  };
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const isNew = editing === 'new';
      await request(isNew ? `/events/${event.id}/packages` : `/packages/${editing.id}`, {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify(form),
      });
      toast(isNew ? 'Package added' : 'Package updated');
      setEditing(null);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(pkg) {
    if (!window.confirm(`Delete the ${pkg.name} package? Proposals already sent keep their terms.`)) return;
    try {
      await request(`/packages/${pkg.id}`, { method: 'DELETE' });
      toast('Package deleted');
      reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <>
      <div className="section-head">
        <h2 className="section-title" id="packages">Sponsorship packages</h2>
        {!locked && data && data.length < max && (
          <Button size="sm" variant="secondary" onClick={() => open(null)}>+ Add package</Button>
        )}
      </div>
      {loading && <Skeleton />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data?.length === 0 && (
        <EmptyState icon="🎁" title="No packages yet"
          action={!locked && <Button onClick={() => open(null)}>Create your first package</Button>}>
          Offer up to {max} tiers (for example Bronze, Silver, Gold). Include a small one so smaller restaurants can join.
        </EmptyState>
      )}
      {data?.length > 0 && (
        <div className="card-grid">
          {data.map((pkg) => (
            <PackageCard key={pkg.id} pkg={pkg}>
              {!locked && (
                <div className="wizard-actions">
                  <Button size="sm" variant="ghost" onClick={() => remove(pkg)}>Delete</Button>
                  <Button size="sm" variant="secondary" onClick={() => open(pkg)}>Edit</Button>
                </div>
              )}
            </PackageCard>
          ))}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} wide
        title={editing === 'new' ? 'New package' : `Edit ${editing?.name || 'package'}`}>
        <form onSubmit={save}>
          {formError && <div className="alert-error" role="alert">{formError}</div>}
          <div className="form-grid">
            <Field label="Package name" required value={form.name} onChange={set('name')} placeholder="Bronze, Silver, Gold…" />
            <Field label="Cash (₹)" type="number" min="0" required value={form.cashAmount} onChange={set('cashAmount')} />
            <Field label="In-kind contribution" value={form.inkindDescription} onChange={set('inkindDescription')}
              placeholder="e.g. 200 meal boxes" hint="Optional. What the restaurant gives instead of (or as well as) cash." />
            <Field label="In-kind value (₹)" type="number" min="0" value={form.inkindValue} onChange={set('inkindValue')} />
            <Field as="textarea" rows={2} label="Package description" value={form.description} onChange={set('description')} />
          </div>
          <DeliverablesEditor value={form.deliverables} onChange={(deliverables) => setForm((f) => ({ ...f, deliverables }))} />
          <div className="wizard-actions">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save package</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
