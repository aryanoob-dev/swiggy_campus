/**
 * Analytics.jsx
 * Shared analytics building blocks for campaign, restaurant and student result pages:
 * a demo-data banner, KPI cards (Verified / Estimated badge, period, source, or "Not
 * available yet" with the reason), and three plain-SVG charts. Charts carry an accessible
 * text summary; counters skip their animation when the user prefers reduced motion.
 */

import React, { useEffect, useState } from 'react';
import { formatDate, formatMoney, formatNumber } from '../lib/format';
import { Card, EstimatedBadge, VerifiedBadge } from './ui';

const SOURCE_LABEL = { DEMO_SAMPLE: 'Sample data', MANUAL: 'Entered manually', SWIGGY_TRANSACTIONS: 'Swiggy transactions' };

export function DemoBanner({ show }) {
  if (!show) return null;
  return (
    <p className="demo-banner" role="note">
      <strong>Sample data for demonstration.</strong> These numbers are not real sales.
    </p>
  );
}

/** Counts up to `value` once; shows the final value at once under prefers-reduced-motion. */
function useCountUp(value) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / 600, 1);
      setShown(value * t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

function Counter({ value, format }) {
  return <>{format(Math.round(useCountUp(value)))}</>;
}

function Quality({ quality }) {
  return quality === 'VERIFIED' ? <VerifiedBadge /> : <EstimatedBadge />;
}

const period = (k) => (k.period_start ? `${formatDate(k.period_start)}${k.period_end && k.period_end !== k.period_start ? ` – ${formatDate(k.period_end)}` : ''}` : '');

export function KpiCard({ label, kpi, format = formatNumber }) {
  return (
    <div className="kpi">
      <p className="kpi-label">{label}</p>
      {kpi.available ? (
        <>
          <p className="kpi-value"><Counter value={kpi.value} format={format} /></p>
          <p className="kpi-meta">
            <Quality quality={kpi.quality} />
            <span>{period(kpi)}{kpi.sources?.length ? ` · ${kpi.sources.map((s) => SOURCE_LABEL[s] || s).join(', ')}` : ''}</span>
          </p>
        </>
      ) : (
        <>
          <p className="kpi-value kpi-na">Not available yet</p>
          <p className="kpi-meta"><span>{kpi.reason}</span></p>
        </>
      )}
    </div>
  );
}

/** ROI is a percentage; a realised value needs sales + cost, otherwise it is the estimator's scenario. */
function RoiKpi({ roi }) {
  const pct = roi.value == null ? null : `${Math.round(roi.value * 100)}%`;
  return (
    <div className="kpi">
      <p className="kpi-label">Campaign ROI</p>
      {pct ? (
        <>
          <p className="kpi-value">{pct}</p>
          <p className="kpi-meta">
            <EstimatedBadge>{roi.kind === 'REALISED' ? 'Estimated (assumed margin)' : 'Projected estimate'}</EstimatedBadge>
            <span>{roi.note}</span>
          </p>
        </>
      ) : (
        <>
          <p className="kpi-value kpi-na">Not available yet</p>
          <p className="kpi-meta"><span>{roi.note}</span></p>
        </>
      )}
    </div>
  );
}

export function KpiGrid({ data }) {
  const { kpis, roi } = data;
  return (
    <div className="kpi-grid">
      <KpiCard label="Coupon redemptions" kpi={kpis.COUPON_REDEMPTIONS} />
      <KpiCard label="New customers" kpi={kpis.NEW_CUSTOMERS} />
      <KpiCard label="Orders" kpi={kpis.ORDERS} />
      <KpiCard label="Attributed sales" kpi={kpis.SALES} format={formatMoney} />
      <RoiKpi roi={roi} />
      <KpiCard label="Repeat purchases" kpi={kpis.REPEAT_PURCHASES} />
    </div>
  );
}

const W = 320;
const H = 140;
const PAD = { l: 30, r: 8, t: 10, b: 24 };
const shortDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function Chart({ title, points, summary, children }) {
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {points.length === 0 ? (
        <p className="muted">No daily data yet.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>{children}</svg>
      )}
    </figure>
  );
}

function scales(points) {
  const max = Math.max(...points.map((p) => p.value), 1);
  const x = (i) => PAD.l + (points.length === 1 ? (W - PAD.l - PAD.r) / 2 : (i * (W - PAD.l - PAD.r)) / (points.length - 1));
  const y = (v) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  return { max, x, y };
}

function Axes({ points, max }) {
  return (
    <>
      <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} className="chart-axis" />
      <text x={PAD.l - 4} y={PAD.t + 4} textAnchor="end" className="chart-text">{formatNumber(max)}</text>
      <text x={PAD.l - 4} y={H - PAD.b} textAnchor="end" className="chart-text">0</text>
      <text x={PAD.l} y={H - 6} className="chart-text">{shortDate(points[0].date)}</text>
      <text x={W - PAD.r} y={H - 6} textAnchor="end" className="chart-text">{shortDate(points[points.length - 1].date)}</text>
    </>
  );
}

export function LineChart({ title, points }) {
  const { max, x, y } = scales(points.length ? points : [{ value: 0 }]);
  const total = points.reduce((s, p) => s + p.value, 0);
  return (
    <Chart title={title} points={points} summary={`${points.length} days, total ${formatNumber(total)}, peak ${formatNumber(max)}.`}>
      <Axes points={points} max={max} />
      <polyline className="chart-line" fill="none" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
      {points.map((p, i) => <circle key={p.date} cx={x(i)} cy={y(p.value)} r="3" className="chart-dot"><title>{`${shortDate(p.date)}: ${formatNumber(p.value)}`}</title></circle>)}
    </Chart>
  );
}

export function BarChart({ title, points }) {
  const { max, y } = scales(points.length ? points : [{ value: 0 }]);
  const slot = (W - PAD.l - PAD.r) / Math.max(points.length, 1);
  const total = points.reduce((s, p) => s + p.value, 0);
  return (
    <Chart title={title} points={points} summary={`${points.length} days, total ${formatNumber(total)}, peak ${formatNumber(max)}.`}>
      <Axes points={points} max={max} />
      {points.map((p, i) => (
        <rect key={p.date} x={PAD.l + i * slot + slot * 0.15} width={slot * 0.7} y={y(p.value)} height={H - PAD.b - y(p.value)} className="chart-bar">
          <title>{`${shortDate(p.date)}: ${formatNumber(p.value)}`}</title>
        </rect>
      ))}
    </Chart>
  );
}

/** Two bars: what was spent vs the sales attributed to the campaign. */
export function SpendChart({ spend, sales }) {
  const max = Math.max(spend, sales || 0, 1);
  const bar = (v) => ((H - PAD.t - PAD.b) * v) / max;
  const items = [['Spend', spend, 'chart-bar-spend'], ['Attributed sales', sales, 'chart-bar']];
  return (
    <figure className="chart">
      <figcaption>Spend vs attributed sales</figcaption>
      {sales == null ? (
        <p className="muted">Attributed sales are not available yet, so there is nothing to compare with the {formatMoney(spend)} spend.</p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spend vs attributed sales. Spend ${formatMoney(spend)}, attributed sales ${formatMoney(sales)}.`}>
          <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} className="chart-axis" />
          {items.map(([name, v, cls], i) => (
            <g key={name}>
              <rect x={60 + i * 120} width="80" y={H - PAD.b - bar(v)} height={bar(v)} className={cls} />
              <text x={100 + i * 120} y={H - 8} textAnchor="middle" className="chart-text">{name}</text>
              <text x={100 + i * 120} y={H - PAD.b - bar(v) - 4} textAnchor="middle" className="chart-text">{formatMoney(v)}</text>
            </g>
          ))}
        </svg>
      )}
    </figure>
  );
}

/** KPIs + charts for one analytics payload (campaign or rollup). */
export default function AnalyticsView({ data }) {
  return (
    <>
      <DemoBanner show={data.demo} />
      <Card>
        <KpiGrid data={data} />
      </Card>
      <div className="chart-grid">
        <Card><LineChart title="Orders per day" points={data.series.ORDERS} /></Card>
        <Card><BarChart title="Coupon redemptions per day" points={data.series.COUPON_REDEMPTIONS} /></Card>
        <Card><SpendChart spend={data.spend} sales={data.kpis.SALES.available ? data.kpis.SALES.value : null} /></Card>
      </div>
    </>
  );
}
