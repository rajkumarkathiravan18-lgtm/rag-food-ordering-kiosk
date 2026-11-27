import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { HBars } from '../../components/admin/HBars';
import { RevenueChart } from '../../components/admin/RevenueChart';
import { SearchInsights } from '../../components/admin/SearchInsights';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedList } from '../../components/ui/AnimatedList';
import { GlassCard } from '../../components/ui/GlassCard';
import { Empty, ErrorNote, Loading } from '../../components/ui/States';
import { useAnalytics, useStores } from '../../hooks/useAdmin';
import { rs, todayISO } from '../../lib/utils';
import { safeGet, safeSet } from '../../services/api';

const RANGES: [number, string][] = [[7, '7 days'], [30, '30 days'], [90, '90 days']];
const pct = (r: number) => `${Math.round(r * 100)}%`;

export function DashboardPage() {
  const stores = useStores();
  const [storeId, setStoreId] = useState<number>(() => Number(safeGet('crunchbox.dashboardStore')) || 0);
  const [days, setDays] = useState(7);

  useEffect(() => {
    const list = stores.data ?? [];
    if (list.length && !list.some((s) => s.id === storeId)) setStoreId(list[0].id);
  }, [stores.data, storeId]);

  const range = useMemo(() => {
    const to = new Date();
    const from = new Date();
    from.setDate(to.getDate() - (days - 1));
    return { from: todayISO(from), to: todayISO(to) };
  }, [days]);
  const a = useAnalytics(storeId, range);

  if (stores.isPending) return <Loading />;
  if (stores.isError) return <ErrorNote error={stores.error} onRetry={() => stores.refetch()} />;
  if (!stores.data.length) {
    return (
      <PageWrapper title="Dashboard">
        <Empty title="No stores yet">
          <span>Create your first store to start taking kiosk orders.</span>
          <Link to="/stores/new" className="btn primary">Create a store</Link>
        </Empty>
      </PageWrapper>
    );
  }

  const d = a.data;
  const uplift = d?.aov_with_planner && d.aov_without_planner ? (d.aov_with_planner / d.aov_without_planner - 1) : null;
  const tiles: [string, string, string?][] = d ? [
    ['Orders', d.orders.toLocaleString('en-IN')],
    ['Revenue', rs(d.revenue)],
    ['Average order', rs(d.aov)],
    ['Planner use', pct(d.planner_use_rate), 'of orders came from a planned tray'],
    ['Tray acceptance', pct(d.tray_acceptance_rate), 'of plans ended with a chosen tray'],
    ['AI share', pct(d.ai_share), d.avg_planner_latency_ms != null ? `avg ${Math.round(d.avg_planner_latency_ms)} ms per plan` : undefined],
    ['Offer unlock', pct(d.offer_unlock_rate), 'of orders earned a free gift'],
    ['Veg share', pct(d.veg_share), 'of items sold were veg'],
  ] : [];
  const goalTotal = d ? d.goal_mix.any + d.goal_mix.protein + d.goal_mix.calorie : 0;

  return (
    <PageWrapper
      title="Dashboard"
      subtitle="Is the planner lifting your average order? Here’s the proof."
      actions={
        <>
          <label className="sr" htmlFor="storePick">Store</label>
          <select id="storePick" className="input !min-h-[2.5rem] w-auto" value={storeId} onChange={(e) => { setStoreId(+e.target.value); safeSet('crunchbox.dashboardStore', e.target.value); }}>
            {stores.data.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <div className="chips" role="radiogroup" aria-label="Date range">
            {RANGES.map(([n, l]) => <button key={n} type="button" role="radio" className="chip" aria-checked={days === n} onClick={() => setDays(n)}>{l}</button>)}
          </div>
        </>
      }
    >
      {a.isPending && <Loading label="Crunching numbers…" />}
      {a.isError && <ErrorNote error={a.error} onRetry={() => a.refetch()} />}
      {d && (
        <>
          <AnimatedList className="grid-cols-2 md:grid-cols-4">
            {tiles.map(([label, value, sub]) => (
              <GlassCard key={label} className="grid h-full gap-1 p-4">
                <span className="eyebrow">{label}</span>
                <b className="font-display text-2xl font-extrabold sm:text-3xl">{value}</b>
                {sub && <span className="text-xs text-muted">{sub}</span>}
              </GlassCard>
            ))}
          </AnimatedList>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <GlassCard hover={false} className="grid gap-3">
              <h2 className="text-xl">Daily revenue</h2>
              <RevenueChart daily={d.daily} />
            </GlassCard>
            <GlassCard hover={false} className="grid content-start gap-4">
              <div className="grid gap-1">
                <h2 className="text-xl">Average order: planner vs not</h2>
                {uplift !== null && (
                  <p className={uplift >= 0 ? 'font-bold text-leaf' : 'font-bold text-chili'}>
                    {`${uplift >= 0 ? '+' : ''}${Math.round(uplift * 100)}% with the planner`}
                  </p>
                )}
              </div>
              <HBars
                ariaLabel="Average order value with and without the planner"
                bars={[
                  { label: 'With planner', value: d.aov_with_planner ?? 0, display: d.aov_with_planner != null ? rs(d.aov_with_planner) : '—', emphasis: true },
                  { label: 'Without planner', value: d.aov_without_planner ?? 0, display: d.aov_without_planner != null ? rs(d.aov_without_planner) : '—' },
                ]}
              />
              <h2 className="mt-2 text-xl">Food goals chosen</h2>
              <HBars
                ariaLabel="Goal mix"
                bars={[
                  { label: 'No preference', value: d.goal_mix.any, display: goalTotal ? pct(d.goal_mix.any / goalTotal) : '0%', emphasis: true },
                  { label: 'High protein', value: d.goal_mix.protein, display: goalTotal ? pct(d.goal_mix.protein / goalTotal) : '0%', emphasis: true },
                  { label: 'Lighter meal', value: d.goal_mix.calorie, display: goalTotal ? pct(d.goal_mix.calorie / goalTotal) : '0%', emphasis: true },
                ]}
              />
            </GlassCard>
          </div>

          <SearchInsights a={d} />

          <GlassCard hover={false} className="grid gap-3 overflow-x-auto">
            <h2 className="text-xl">Top items</h2>
            {d.top_items.length ? (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-muted"><th className="py-2">#</th><th>Item</th><th className="text-right">Qty</th><th className="text-right">Revenue</th></tr></thead>
                <tbody>
                  {d.top_items.map((t, i) => (
                    <tr key={t.item_id} className="border-t border-line">
                      <td className="py-2 text-muted">{i + 1}</td><td className="font-bold">{t.name}</td>
                      <td className="num text-right">{t.qty}</td><td className="num text-right">{rs(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="hint">No items sold in this period.</p>}
          </GlassCard>
        </>
      )}
    </PageWrapper>
  );
}
