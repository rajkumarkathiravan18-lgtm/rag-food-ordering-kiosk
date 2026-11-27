import { Link, useParams } from 'react-router-dom';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { useOrder, useSetOrderStatus } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { rs } from '../../lib/utils';
import { ADVANCE_LABEL, NEXT_STATUS, STATUS_LABEL, canCancel } from './orderStatus';

export function OrderDetailPage() {
  const storeId = useStoreId();
  const { orderId } = useParams();
  const q = useOrder(Number(orderId) || 0);
  const setStatus = useSetOrderStatus(storeId);
  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorNote error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  const next = NEXT_STATUS[o.status];
  const facts: [string, string][] = [
    ['Status', STATUS_LABEL[o.status]],
    ['Type', o.order_type === 'dine_in' ? 'Dine in' : 'Takeaway'],
    ['Payment', `${o.payment_method.toUpperCase()} · ${o.payment_status}`],
    ['Placed', new Date(o.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })],
    ['People', o.people != null ? String(o.people) : '—'],
    ['Budget', o.budget != null ? rs(o.budget) : '—'],
    ['Goal', o.goal ?? '—'],
    ['Points', String(o.points_earned)],
  ];
  return (
    <PageWrapper title={`Order ${o.token}`} actions={<Link className="btn sm ghost" to={`/stores/${storeId}/orders`}>← All orders</Link>}>
      <StoreTabs storeId={storeId} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <GlassCard hover={false} className="lines">
          {o.items.map((i) => (
            <div className="line" key={`${i.menu_item_id}-${i.is_free_gift}`}>
              <div className="nm"><b className={i.is_free_gift ? 'gift' : undefined}>{i.is_free_gift ? `Free: ${i.name_snapshot}` : i.name_snapshot}</b><small>{`${rs(i.unit_price)} each`}</small></div>
              <span className="num">× {i.qty}</span>
              <span className="tot">{rs(i.unit_price * i.qty)}</span>
            </div>
          ))}
        </GlassCard>
        <GlassCard hover={false} className="box">
          <dl className="m-0 grid grid-cols-2 gap-3">
            {facts.map(([k, v]) => <div key={k} className="grid"><dt className="eyebrow">{k}</dt><dd className="m-0 font-bold">{v}</dd></div>)}
          </dl>
          <div className="bill">
            <div><span>Items</span><span className="num">{rs(o.subtotal)}</span></div>
            <div><span>GST</span><span className="num">{rs(o.gst)}</span></div>
            {o.saved > 0 && <div className="save"><span>Savings</span><span className="num">{'−' + rs(o.saved)}</span></div>}
            <div className="grand"><span>Total</span><span className="num">{rs(o.total)}</span></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={o.status === 'cancelled' ? 'bad' : o.status === 'ready' ? 'good' : 'neutral'}>{STATUS_LABEL[o.status]}</Badge>
            {next && <GradientButton size="sm" onClick={() => setStatus.mutate({ id: o.id, status: next })}>{ADVANCE_LABEL[o.status]}</GradientButton>}
            {canCancel(o.status) && <GradientButton size="sm" variant="danger" onClick={() => setStatus.mutate({ id: o.id, status: 'cancelled' })}>Cancel</GradientButton>}
          </div>
          {setStatus.isError && <ErrorNote error={setStatus.error} />}
        </GlassCard>
      </div>
    </PageWrapper>
  );
}
