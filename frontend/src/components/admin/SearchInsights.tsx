import type { Analytics } from '../../types';
import { GlassCard } from '../ui/GlassCard';

const pct = (r: number) => `${Math.round(r * 100)}%`;

/** "What customers asked for": menu search volume, conversion, top searches and unanswered ones. */
export function SearchInsights({ a }: { a: Analytics }) {
  const count = a.search_count ?? 0;
  const top = a.top_searches ?? [];
  const misses = a.unanswered_searches ?? [];
  return (
    <GlassCard hover={false} className="grid gap-4" data-testid="search-insights">
      <h2 className="text-xl">What customers asked for</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="grid rounded-xl bg-sunk p-3">
          <span className="eyebrow">Searches</span>
          <b className="font-display text-2xl font-extrabold">{count.toLocaleString('en-IN')}</b>
        </div>
        <div className="grid rounded-xl bg-sunk p-3">
          <span className="eyebrow">Led to an order item</span>
          <b className="font-display text-2xl font-extrabold">{count ? pct(a.search_conversion_rate ?? 0) : '—'}</b>
        </div>
        <div className="grid rounded-xl bg-sunk p-3">
          <span className="eyebrow">Answered from knowledge</span>
          <b className="font-display text-2xl font-extrabold">{count ? pct(a.knowledge_answer_rate ?? 0) : '—'}</b>
        </div>
        <div className="grid rounded-xl bg-sunk p-3">
          <span className="eyebrow">Blocked by safety gate</span>
          <b className="font-display text-2xl font-extrabold">{(a.blocked_searches ?? 0).toLocaleString('en-IN')}</b>
        </div>
        <div className="grid rounded-xl bg-sunk p-3">
          <span className="eyebrow">Results filtered by Jev</span>
          <b className="font-display text-2xl font-extrabold">{count ? pct(a.jev_filtered_rate ?? 0) : '—'}</b>
        </div>
        {([
          ['Blocked by guardrails', a.guardrail_blocked],
          ['Personal details removed', a.pii_redacted],
          ['Answers corrected', a.output_corrections],
        ] as [string, number | undefined][]).map(([label, n]) => (
          <div key={label} className="grid rounded-xl bg-sunk p-3">
            <span className="eyebrow">{label}</span>
            <b className="font-display text-2xl font-extrabold">{(n ?? 0).toLocaleString('en-IN')}</b>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid content-start gap-2">
          <h3 className="text-base">Top searches</h3>
          {top.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted"><th className="py-1.5">Query</th><th className="text-right">Times</th><th className="text-right">Added</th></tr></thead>
              <tbody>
                {top.map((t) => (
                  <tr key={t.query} className="border-t border-line">
                    <td className="break-words py-1.5 pr-2 font-bold">{t.query}</td>
                    <td className="num text-right">{t.count}</td>
                    <td className="num text-right">{t.converted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="hint">No searches in this period yet.</p>}
        </div>
        <div className="grid content-start gap-2">
          <h3 className="text-base">No match found</h3>
          <p className="hint">Customers asked for these but your menu had nothing. Consider adding them.</p>
          {misses.length ? (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {misses.map((m) => (
                <li key={m.query} className="rounded-lg border-[1.5px] border-dashed border-chili/50 px-2.5 py-1 text-sm">
                  <b>{m.query}</b> <span className="text-muted">×{m.count}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm font-bold text-leaf">Every search found something.</p>}
        </div>
      </div>
    </GlassCard>
  );
}
