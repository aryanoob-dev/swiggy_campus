/**
 * Deliverables.jsx
 * Deliverables editor (packages and counteroffers) and read-only list with an optional
 * diff against a previous version (added / removed / changed, shown with icon + text).
 * Helper text for each type ("value to restaurant", "how it's measured") comes from config.
 */

import React from 'react';
import useConfig from '../lib/useConfig';
import { formatDate } from '../lib/format';

const BLANK = { type: 'COUPONS', description: '', quantity: '', owner: 'ORGANISER', due_date: '', evidence_required: true };
const keyOf = (d) => `${d.type}|${d.description.trim().toLowerCase()}`;

/** Compares two deliverable lists; returns [{ item, change: 'added'|'removed'|'changed'|'same' }]. */
export function diffDeliverables(prev, next) {
  if (!prev) return next.map((item) => ({ item, change: 'same' }));
  const before = new Map(prev.map((d) => [keyOf(d), d]));
  const after = new Set(next.map(keyOf));
  const rows = next.map((item) => {
    const old = before.get(keyOf(item));
    if (!old) return { item, change: 'added' };
    const same = ['quantity', 'owner', 'due_date', 'evidence_required'].every((k) => (old[k] ?? null) === (item[k] ?? null));
    return { item, change: same ? 'same' : 'changed' };
  });
  for (const d of prev) if (!after.has(keyOf(d))) rows.push({ item: d, change: 'removed' });
  return rows;
}

const CHANGE = {
  added: { icon: '+', label: 'Added', tone: 'green' },
  removed: { icon: '−', label: 'Removed', tone: 'red' },
  changed: { icon: '~', label: 'Changed', tone: 'amber' },
};

export function DeliverablesList({ items, previous, compact = false }) {
  const config = useConfig();
  const rows = diffDeliverables(previous, items || []);
  if (rows.length === 0) return <p className="muted">No deliverables listed.</p>;
  return (
    <ul className={`deliverables ${compact ? 'compact' : ''}`}>
      {rows.map(({ item, change }, i) => (
        <li key={`${keyOf(item)}-${i}`} className={`deliv-${change}`}>
          <span className="chip chip-neutral">{config?.DELIVERABLE_TYPES?.[item.type]?.label || item.type}</span>
          <span className="deliv-text">
            {item.description}
            {item.quantity ? ` × ${item.quantity}` : ''}
            {!compact && (
              <small className="muted">
                {item.owner === 'RESTAURANT' ? ' · by restaurant' : ' · by organiser'}
                {item.due_date ? ` · due ${formatDate(item.due_date)}` : ''}
                {item.evidence_required ? ' · evidence required' : ''}
              </small>
            )}
          </span>
          {CHANGE[change] && (
            <span className={`chip chip-${CHANGE[change].tone}`}>
              <span aria-hidden="true">{CHANGE[change].icon}</span> {CHANGE[change].label}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DeliverablesEditor({ value, onChange }) {
  const config = useConfig();
  const types = config?.DELIVERABLE_TYPES || {};
  const update = (i, key, v) => onChange(value.map((d, j) => (j === i ? { ...d, [key]: v } : d)));

  return (
    <fieldset className="subform deliv-editor">
      <legend>Deliverables</legend>
      {value.length === 0 && <p className="muted">Add what the sponsor gets in return.</p>}
      {value.map((d, i) => {
        const help = types[d.type];
        return (
          <div key={i} className="deliv-row">
            <label>
              Type
              <select value={d.type} onChange={(e) => update(i, 'type', e.target.value)}>
                {Object.entries(types).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
              </select>
            </label>
            <label className="grow">
              Description
              <input value={d.description} required onChange={(e) => update(i, 'description', e.target.value)}
                placeholder="e.g. Logo on the main stage banner" />
            </label>
            <label className="small">
              Qty
              <input type="number" min="1" value={d.quantity ?? ''} onChange={(e) => update(i, 'quantity', e.target.value)} />
            </label>
            <label>
              Delivered by
              <select value={d.owner} onChange={(e) => update(i, 'owner', e.target.value)}>
                <option value="ORGANISER">Organiser</option>
                <option value="RESTAURANT">Restaurant</option>
              </select>
            </label>
            <label>
              Due
              <input type="date" value={d.due_date || ''} onChange={(e) => update(i, 'due_date', e.target.value)} />
            </label>
            <label className="check inline">
              <input type="checkbox" checked={d.evidence_required} onChange={(e) => update(i, 'evidence_required', e.target.checked)} />
              Evidence
            </label>
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove deliverable ${i + 1}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}>
              Remove
            </button>
            {help && (
              <small className="field-hint deliv-help">
                <strong>Value to restaurant:</strong> {help.value} · <strong>Measured by:</strong> {help.measured}
              </small>
            )}
          </div>
        );
      })}
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange([...value, { ...BLANK }])}>
        + Add deliverable
      </button>
    </fieldset>
  );
}
