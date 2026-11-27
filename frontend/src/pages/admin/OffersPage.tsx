import { Link } from 'react-router-dom';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedList } from '../../components/ui/AnimatedList';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { Empty, ErrorNote, Loading } from '../../components/ui/States';
import { useItems, useOffers } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { rs } from '../../lib/utils';

export function OffersPage() {
  const id = useStoreId();
  const offers = useOffers(id);
  const items = useItems(id);
  const name = (iid: number | null) => items.data?.find((m) => m.id === iid)?.name ?? '—';
  const sorted = [...(offers.data ?? [])].sort((a, b) => a.min_total - b.min_total);
  return (
    <PageWrapper title="Offers" subtitle="Free gifts unlock automatically when an order reaches the minimum." actions={<Link className="btn sm primary" to={`/stores/${id}/offers/new`}>+ New offer</Link>}>
      <StoreTabs storeId={id} />
      {offers.isPending && <Loading />}
      {offers.isError && <ErrorNote error={offers.error} onRetry={() => offers.refetch()} />}
      {offers.data?.length === 0 && <Empty title="No offers yet"><span>Offers like “₹799+ gets 2 free Soft Serves” lift the average order.</span></Empty>}
      {sorted.length > 0 && (
        <AnimatedList className="sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((o) => (
            <GlassCard key={o.id} className="grid h-full gap-2">
              <div className="flex items-center justify-between gap-2">
                <b className="font-display text-2xl">{rs(o.min_total)}+</b>
                <Badge tone={o.is_active ? 'good' : 'neutral'}>{o.is_active ? 'Active' : 'Paused'}</Badge>
              </div>
              <p className="font-bold">{o.title}</p>
              <p className="text-sm text-muted">{`Gift: ${o.gift_qty} × ${name(o.gift_item_id)}${o.per_member ? ' per member' : ''}`}</p>
              {(o.starts_at || o.ends_at) && (
                <p className="text-xs text-muted">{`${o.starts_at ? new Date(o.starts_at).toLocaleDateString('en-IN') : '…'} → ${o.ends_at ? new Date(o.ends_at).toLocaleDateString('en-IN') : '…'}`}</p>
              )}
              <Link className="btn sm ghost mt-auto justify-self-start" to={`/stores/${id}/offers/${o.id}/edit`}>Edit</Link>
            </GlassCard>
          ))}
        </AnimatedList>
      )}
    </PageWrapper>
  );
}
