/**
 * RoiPanel.jsx
 * Interactive ROI ESTIMATE (never a guarantee). Calls POST /api/roi/estimate with
 * editable assumptions and shows conservative / expected / optimistic scenarios,
 * plus a "How we calculated this" section listing every assumption.
 * `compact` shows only the expected scenario (used in the proposal screen).
 */

import React, { useEffect, useState } from 'react';
import { request } from '../api';
import useConfig from '../lib/useConfig';
import { formatMoney, formatNumber } from '../lib/format';
import { EstimatedBadge } from './ui';

const pct = (roi) => (roi === null ? 'Not defined (₹0 cost)' : `${roi > 0 ? '+' : ''}${Math.round(roi * 100)}%`);
const SCENARIOS = [['conservative', 'Conservative'], ['expected', 'Expected'], ['optimistic', 'Optimistic']];

export default function RoiPanel({ audience, audienceVerified = false, cost, compact = false }) {
  const config = useConfig();
  const [assumptions, setAssumptions] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (config && !assumptions) setAssumptions(config.ROI_DEFAULTS);
  }, [config, assumptions]);

  // Debounced recalculation whenever inputs change
  useEffect(() => {
    if (!assumptions || !audience) return undefined;
    const t = setTimeout(() => {
      request('/roi/estimate', { method: 'POST', body: JSON.stringify({ audience, cost: Math.max(0, Math.round(cost || 0)), assumptions }) })
        .then((r) => { setResult(r); setError(''); })
        .catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(t);
  }, [audience, cost, assumptions]);

  const set = (key, scenario) => (e) => {
    const value = Number(e.target.value);
    setAssumptions((a) => (scenario ? { ...a, [key]: { ...a[key], [scenario]: value } } : { ...a, [key]: value }));
  };

  if (!audience) return null;

  const expected = result?.scenarios.expected;
  return (
    <section className={`roi ${compact ? 'roi-compact' : ''}`} aria-label="ROI estimate">
      <p className="roi-banner" role="note">
        <EstimatedBadge>Estimate only</EstimatedBadge> Not a guaranteed return. Based on the assumptions below.
      </p>
      {error && <p className="field-error">{error}</p>}

      {result && compact && (
        <dl className="kv compact">
          <dt>Cost</dt><dd>{formatMoney(result.cost)}</dd>
          <dt>Est. new orders</dt><dd>~{formatNumber(expected.conversions)}</dd>
          <dt>Est. revenue</dt><dd>~{formatMoney(expected.revenue)}</dd>
          <dt>Est. ROI</dt><dd><strong>{pct(expected.roi)}</strong> <small className="muted">expected scenario</small></dd>
        </dl>
      )}

      {result && !compact && (
        <div className="roi-grid">
          {SCENARIOS.map(([key, label]) => {
            const sc = result.scenarios[key];
            return (
              <div key={key} className={`roi-col ${key === 'expected' ? 'roi-main' : ''}`}>
                <h4>{label}</h4>
                <p className="roi-big">{pct(sc.roi)}</p>
                <dl className="kv compact">
                  <dt>Reach</dt><dd>~{formatNumber(sc.reach)}</dd>
                  <dt>Orders</dt><dd>~{formatNumber(sc.conversions)}</dd>
                  <dt>Revenue</dt><dd>~{formatMoney(sc.revenue)}</dd>
                </dl>
              </div>
            );
          })}
        </div>
      )}

      {assumptions && (
        <details className="roi-details" open={!compact}>
          <summary>How we calculated this</summary>
          <ol className="roi-formula">
            <li>Reach = audience ({formatNumber(audience)}, {audienceVerified ? 'verified registrations' : 'estimated footfall'}) × reach factor</li>
            <li>New orders = reach × conversion rate</li>
            <li>Revenue = new orders × average order value</li>
            <li>ROI = (revenue × contribution margin − cost) ÷ cost. Cost = cash + in-kind value ({formatMoney(cost)})</li>
          </ol>
          <div className="roi-inputs">
            <label>
              Reach factor: {Math.round(assumptions.reachFactor * 100)}% <small>Assumption, editable</small>
              <input type="range" min="0.1" max="1" step="0.05" value={assumptions.reachFactor} onChange={set('reachFactor')} />
            </label>
            {SCENARIOS.map(([key, label]) => (
              <label key={key}>
                {label} conversion: {(assumptions.conversionRate[key] * 100).toFixed(1)}% <small>Assumption, editable</small>
                <input type="range" min="0.005" max="0.3" step="0.005" value={assumptions.conversionRate[key]}
                  onChange={set('conversionRate', key)} />
              </label>
            ))}
            <label>
              Average order value: {formatMoney(assumptions.averageOrderValue)} <small>Assumption, editable</small>
              <input type="range" min="50" max="600" step="10" value={assumptions.averageOrderValue} onChange={set('averageOrderValue')} />
            </label>
            <label>
              Contribution margin: {Math.round(assumptions.contributionMargin * 100)}% <small>Assumption, editable</small>
              <input type="range" min="0.05" max="0.8" step="0.05" value={assumptions.contributionMargin} onChange={set('contributionMargin')} />
            </label>
          </div>
        </details>
      )}
    </section>
  );
}
