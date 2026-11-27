import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedList } from '../../components/ui/AnimatedList';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { Empty, ErrorNote, Loading } from '../../components/ui/States';
import { Switch } from '../../components/ui/Switch';
import { VegMark } from '../../components/kiosk/ItemArt';
import { useAuth } from '../../context/AuthContext';
import { useCategories, useCreateCategory, useDeleteCategory, useItems, useToggleAvailability } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { rs } from '../../lib/utils';
import { errorInfo } from '../../services/api';

export function MenuAdminPage() {
  const id = useStoreId();
  const { user } = useAuth();
  const owner = user?.role === 'owner';
  const cats = useCategories(id);
  const items = useItems(id);
  const toggle = useToggleAvailability(id);
  const createCat = useCreateCategory(id);
  const deleteCat = useDeleteCategory(id);
  const [cat, setCat] = useState<number | 'all'>('all');
  const [q, setQ] = useState('');
  const [newCat, setNewCat] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const sorted = useMemo(() => [...(cats.data ?? [])].sort((a, b) => a.sort_order - b.sort_order), [cats.data]);
  const list = (items.data ?? []).filter((m) =>
    (cat === 'all' || m.category_id === cat) && (!q || `${m.name} ${m.description}`.toLowerCase().includes(q.toLowerCase())));

  const addCat = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCat.trim()) return;
    await createCat.mutateAsync({ name: newCat.trim(), sort_order: sorted.length });
    setNewCat('');
  };
  const removeCat = async (cid: number) => {
    setCatError(null);
    try {
      await deleteCat.mutateAsync(cid);
      if (cat === cid) setCat('all');
    } catch (err) {
      setCatError(errorInfo(err).code === 'CATEGORY_NOT_EMPTY' ? 'Move or delete the items in this category first.' : errorInfo(err).detail);
    }
  };

  return (
    <PageWrapper
      title="Menu"
      subtitle="Toggle availability when something sells out — the kiosk updates right away."
      actions={owner ? <><Link className="btn sm ghost" to={`/stores/${id}/menu/import`}>Import CSV</Link><Link className="btn sm primary" to={`/stores/${id}/menu/new`}>+ New item</Link></> : undefined}
    >
      <StoreTabs storeId={id} />
      <div className="grid gap-3">
        <div className="search">
          <label className="sr" htmlFor="menuSearch">Search items</label>
          <input id="menuSearch" type="search" placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="tabs" role="tablist" aria-label="Categories">
          <button type="button" role="tab" className="chip" aria-selected={cat === 'all'} onClick={() => setCat('all')}>All</button>
          {sorted.map((c) => (
            <button key={c.id} type="button" role="tab" className="chip" aria-selected={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
          ))}
        </div>
        {owner && (
          <form className="flex flex-wrap items-center gap-2" onSubmit={addCat}>
            <label className="sr" htmlFor="newCat">New category</label>
            <input id="newCat" className="input !min-h-[2.5rem] max-w-xs" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button type="submit" className="btn sm ghost">Add category</button>
            {typeof cat === 'number' && <button type="button" className="btn sm danger" onClick={() => removeCat(cat)}>Delete this category</button>}
          </form>
        )}
        {catError && <p className="warn" role="alert">{catError}</p>}
      </div>
      {(items.isPending || cats.isPending) && <Loading />}
      {items.isError && <ErrorNote error={items.error} onRetry={() => items.refetch()} />}
      {items.data && list.length === 0 && <Empty title="No items here"><span>Add an item, import a CSV, or load the demo menu from the store page.</span></Empty>}
      {list.length > 0 && (
        <AnimatedList className="gap-2">
          {list.map((m) => (
            <GlassCard key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="iname"><VegMark veg={m.is_veg} /><span>{m.name}</span>{m.tag && <Badge tone="warn">{m.tag}</Badge>}</div>
                <span className="nutri">{`${rs(m.price)}${m.mrp ? ` (MRP ${rs(m.mrp)})` : ''} · ${m.kcal} kcal · ${m.protein_g} g protein`}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted">{m.is_available ? 'Available' : 'Sold out'}</span>
                <Switch checked={m.is_available} label={`${m.name} available`} onChange={(v) => toggle.mutate({ id: m.id, value: v })} />
                {owner && <Link className="btn sm ghost" to={`/stores/${id}/menu/${m.id}/edit`}>Edit</Link>}
              </div>
            </GlassCard>
          ))}
        </AnimatedList>
      )}
    </PageWrapper>
  );
}
