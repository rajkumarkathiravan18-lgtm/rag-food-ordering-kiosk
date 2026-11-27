import { useState } from 'react';
import { useElementWidth } from '../../hooks/useElementWidth';
import { rs } from '../../lib/utils';
import type { Analytics } from '../../types';

const PAD = { l: 56, r: 16, t: 16, b: 30 };

/** Daily revenue — single series line (ink 2px) over a soft saffron area, hover tooltip, table fallback. */
export function RevenueChart({ daily }: { daily: Analytics['daily'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const { ref, width } = useElementWidth<HTMLDivElement>(640);
  const W = Math.max(280, width);
  const H = W < 480 ? 200 : 240;
  if (!daily.length) return <div ref={ref}><p className="hint">No orders in this period yet.</p></div>;
  const max = Math.max(1, ...daily.map((d) => d.revenue));
  const niceMax = Math.ceil(max / 1000) * 1000 || 1000;
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (daily.length === 1 ? iw / 2 : (i / (daily.length - 1)) * iw);
  const y = (v: number) => PAD.t + ih - (v / niceMax) * ih;
  const pts = daily.map((d, i) => `${x(i)},${y(d.revenue)}`).join(' ');
  const area = `${PAD.l},${PAD.t + ih} ${pts} ${x(daily.length - 1)},${PAD.t + ih}`;
  const ticks = [0, 0.5, 1].map((f) => niceMax * f);
  const step = Math.ceil(daily.length / Math.max(2, Math.floor(iw / 70)));
  const label = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const h = hover !== null ? daily[hover] : null;

  return (
    <figure className="m-0 grid gap-2">
      <div className="relative" ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Daily revenue, ${daily.length} days, peak ${rs(max)}`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
              <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" className="fill-muted font-mono text-[11px]">{rs(t)}</text>
            </g>
          ))}
          {daily.map((d, i) => (i % step === 0 || i === daily.length - 1) && (
            <text key={d.date} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted text-[11px]">{label(d.date)}</text>
          ))}
          <polygon points={area} className="fill-saffron/25" />
          <polyline points={pts} fill="none" className="stroke-ink" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} className="stroke-muted" strokeDasharray="3 3" />}
          {daily.map((d, i) => (
            <g key={d.date}>
              <circle cx={x(i)} cy={y(d.revenue)} r={hover === i ? 5 : 3} className="fill-surface stroke-ink" strokeWidth={2} />
              <rect
                x={x(i) - iw / daily.length / 2}
                y={PAD.t}
                width={Math.max(8, iw / daily.length)}
                height={ih}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                tabIndex={0}
                aria-label={`${label(d.date)}: ${rs(d.revenue)}, ${d.orders} orders`}
              />
            </g>
          ))}
        </svg>
        {h && (
          <div className="pointer-events-none absolute right-2 top-2 rounded-lg bg-ink px-3 py-1.5 text-sm text-bg shadow" role="status">
            <b>{label(h.date)}</b> · {rs(h.revenue)} · {h.orders} orders
          </div>
        )}
      </div>
      <details className="more">
        <summary>Show as table</summary>
        <table className="mt-2 w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1">Date</th><th>Orders</th><th className="text-right">Revenue</th></tr></thead>
          <tbody>{daily.map((d) => <tr key={d.date} className="border-t border-line"><td className="py-1">{label(d.date)}</td><td>{d.orders}</td><td className="num text-right">{rs(d.revenue)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
