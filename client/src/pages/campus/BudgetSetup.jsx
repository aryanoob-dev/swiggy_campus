/**
 * BudgetSetup.jsx
 * Restaurant budget & objectives (/campus/restaurant/budget): a log-like budget range
 * slider (₹1,000 – ₹1,00,000), objectives, preferred categories and cities.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { request } from '../../api';
import useApi from '../../lib/useApi';
import useConfig from '../../lib/useConfig';
import { formatMoney } from '../../lib/format';
import CampusNav from '../../components/CampusNav';
import { Button, Card, ErrorState, Field, Skeleton, useToast } from '../../components/ui';

// Log-like steps: fine control at small budgets, big jumps at large ones
const STEPS = [1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000, 15000, 20000, 30000, 40000, 50000, 75000, 100000];
const nearestStep = (value) =>
  STEPS.reduce((best, v, i) => (Math.abs(v - value) < Math.abs(STEPS[best] - value) ? i : best), 0);

export default function BudgetSetup() {
  const me = useApi('/sponsorship/me');
  const config = useConfig();
  const [minIdx, setMinIdx] = useState(1);
  const [maxIdx, setMaxIdx] = useState(7);
  const [objectives, setObjectives] = useState([]);
  const [categories, setCategories] = useState([]);
  const [cities, setCities] = useState('');
  const [about, setAbout] = useState('');
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    const p = me.data?.sponsorProfile;
    if (!p) return;
    setMinIdx(nearestStep(p.budget_min));
    setMaxIdx(nearestStep(p.budget_max));
    setObjectives(p.objectives);
    setCategories(p.preferred_categories);
    setCities(p.preferred_cities.join(', '));
    setAbout(p.about || '');
    setOpen(p.open_to_sponsorship);
  }, [me.data]);

  const toggle = (list, setList, value) =>
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request('/sponsorship/sponsor-profile', {
        method: 'PUT',
        body: JSON.stringify({
          budgetMin: STEPS[minIdx],
          budgetMax: STEPS[maxIdx],
          objectives,
          preferredCategories: categories,
          preferredCities: cities.split(',').map((c) => c.trim()).filter(Boolean),
          about,
          openToSponsorship: open,
        }),
      });
      toast('Budget and goals saved');
      navigate('/campus/restaurant');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (me.loading) return <div className="container campus-page"><Card><Skeleton lines={6} /></Card></div>;
  if (me.error) return <div className="container campus-page"><Card><ErrorState message={me.error} onRetry={me.reload} /></Card></div>;

  return (
    <div className="container campus-page narrow">
      <CampusNav />
      <header className="campus-head">
        <p className="eyebrow">Budget & goals</p>
        <h1>How much do you want to spend per event?</h1>
      </header>

      <Card as="form" onSubmit={handleSubmit}>
        {error && <div className="alert-error" role="alert">{error}</div>}

        <fieldset className="subform">
          <legend>Budget per event</legend>
          <p className="big-number" aria-live="polite">
            {formatMoney(STEPS[minIdx])} – {formatMoney(STEPS[maxIdx])}
          </p>
          <label className="range-label">
            Minimum
            <input type="range" min="0" max={STEPS.length - 1} value={minIdx}
              aria-valuetext={formatMoney(STEPS[minIdx])}
              onChange={(e) => { const v = +e.target.value; setMinIdx(v); if (v > maxIdx) setMaxIdx(v); }} />
          </label>
          <label className="range-label">
            Maximum
            <input type="range" min="0" max={STEPS.length - 1} value={maxIdx}
              aria-valuetext={formatMoney(STEPS[maxIdx])}
              onChange={(e) => { const v = +e.target.value; setMaxIdx(v); if (v < minIdx) setMinIdx(v); }} />
          </label>
          <p className="field-hint">Events whose ask falls in this range are shown first, with a "Fits my budget" filter.</p>
        </fieldset>

        <fieldset className="subform">
          <legend>What do you want from sponsoring?</legend>
          <div className="check-grid">
            {Object.entries(config?.OBJECTIVES || {}).map(([key, label]) => (
              <label key={key} className="check">
                <input type="checkbox" checked={objectives.includes(key)} onChange={() => toggle(objectives, setObjectives, key)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="subform">
          <legend>Event types you like</legend>
          <div className="check-grid">
            {(config?.EVENT_CATEGORIES || []).map((c) => (
              <label key={c} className="check">
                <input type="checkbox" checked={categories.includes(c)} onChange={() => toggle(categories, setCategories, c)} />
                {c}
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Preferred cities" value={cities} onChange={(e) => setCities(e.target.value)}
          hint="Comma separated, e.g. Pune, Mumbai" />
        <Field as="textarea" rows={3} label="About you as a sponsor" value={about} onChange={(e) => setAbout(e.target.value)} />
        <label className="check">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
          Open to new sponsorship proposals
        </label>

        <div className="wizard-actions">
          <Button type="submit" loading={saving}>Save budget & goals</Button>
        </div>
      </Card>
    </div>
  );
}
