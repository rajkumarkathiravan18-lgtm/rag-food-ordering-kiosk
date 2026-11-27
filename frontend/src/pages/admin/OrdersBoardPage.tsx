import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedList } from '../../components/ui/AnimatedList';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { useOrders, useSetOrderStatus } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { rs, todayISO } from '../../lib/utils';
import { errorMessage } from '../../services/api';
import type { OrderOut, OrderStatus } from '../../types';
import { ADVANCE_LABEL, NEXT_STATUS, canCancel } from './orderStatus';

const COLUMNS: [OrderStatus, string][] = [['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready']];
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

export function OrdersBoardPage() {
  const id = useStoreId();
  const [date, setDate] = useState(todayISO());
  const orders = useOrders(id, { date }, 5000);
  const setStatus = useSetOrderStatus(id);
  const byStatus = (s: OrderStatus) => (orders.data ?? []).filter((o) => o.status === s).sort((a, b) => a.created_at.localeCompare(b.created_at));

  const card = (o: OrderOut) => {
    const next = NEXT_STATUS[o.status];
    const items = o.items.filter((i) => !i.is_free_gift);
    const gifts = o.items.filter((i) => i.is_free_gift);
    return (
      <GlassCard className="grid gap-2 p-4" data-testid={`order-${o.token}`}>
        <div className="flex items-center justify-between gap-2">
          <Link to={`/stores/${id}/orders/${o.id}`} className="font-display text-3xl font-extrabold text-chili no-underline">{o.token}</Link>
          <span className="text-right text-xs text-muted">{time(o.created_at)}<br />{o.order_type === 'dine_in' ? 'Dine in' : 'Takeaway'}</span>
        </div>
        <ul className="items text-sm">
          {items.map((i) => <li key={`${i.menu_item_id}`}><span>{`${i.qty} × ${i.name_snapshot}`}</span></li>)}
          {gifts.map((i) => <li key={`g${i.menu_item_id}`} className="gift"><span>{`Free: ${i.qty} × ${i.name_snapshot}`}</span></li>)}
        </ul>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={o.payment_status === 'paid' ? 'good' : 'warn'}>{o.payment_status === 'paid' ? `Paid · ${o.payment_method.toUpperCase()}` : `Collect ${rs(o.total)}`}</Badge>
          <span className="num ml-auto text-sm">{rs(o.total)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {next && (
            <GradientButton size="sm" variant={o.status === 'ready' ? 'ink' : 'primary'} disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: o.id, status: next })} aria-label={`${ADVANCE_LABEL[o.status]} ${o.token}`}>
              {ADVANCE_LABEL[o.status]}
            </GradientButton>
          )}
          {canCancel(o.status) && (
            <GradientButton size="sm" variant="danger" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: o.id, status: 'cancelled' })} aria-label={`Cancel ${o.token}`}>Cancel</GradientButton>
          )}
        </div>
      </GlassCard>
    );
  };

  return (
    <PageWrapper
      title="Orders"
      subtitle="Updates every 5 seconds."
      actions={<><label className="sr" htmlFor="orderDate">Date</label><input id="orderDate" type="date" className="input !min-h-[2.5rem] w-auto" value={date} onChange={(e) => setDate(e.target.value || todayISO())} /></>}
    >
      <StoreTabs storeId={id} />
      {setStatus.isError && <p className="warn" role="alert">{errorMessage(setStatus.error)}</p>}
      {orders.isPending && <Loading />}
      {orders.isError && <ErrorNote error={orders.error} onRetry={() => orders.refetch()} />}
      {orders.data && (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map(([s, label]) => {
            const list = byStatus(s);
            return (
              <section key={s} aria-labelledby={`col-${s}`} className="grid content-start gap-3 rounded-kiosk bg-sunk/70 p-3">
                <h2 id={`col-${s}`} className="flex items-center justify-between text-lg">{label}<Badge>{list.length}</Badge></h2>
                {list.length ? <AnimatedList className="gap-3">{list.map((o) => <div key={o.id}>{card(o)}</div>)}</AnimatedList> : <p className="hint px-1">Nothing here.</p>}
              </section>
            );
          })}
        </div>
      )}
    </PageWrapper>
  );
}
