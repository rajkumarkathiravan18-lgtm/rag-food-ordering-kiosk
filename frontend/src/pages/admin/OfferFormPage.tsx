import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { Switch } from '../../components/ui/Switch';
import { useDeleteOffer, useItems, useOffers, useSaveOffer } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import type { OfferIn } from '../../types';

const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : '');
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

export function OfferFormPage() {
  const storeId = useStoreId();
  const { offerId } = useParams();
  const oid = Number(offerId) || 0;
  const offers = useOffers(storeId);
  const items = useItems(storeId);
  const save = useSaveOffer(storeId, oid || undefined);
  const del = useDeleteOffer(storeId);
  const navigate = useNavigate();
  const [f, setF] = useState({ title: '', min_total: '', gift_item_id: '', gift_qty: '1', per_member: false, is_active: true, starts_at: '', ends_at: '' });
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const o = offers.data?.find((x) => x.id === oid);
    if (o) setF({ title: o.title, min_total: String(o.min_total), gift_item_id: o.gift_item_id ? String(o.gift_item_id) : '', gift_qty: String(o.gift_qty), per_member: o.per_member, is_active: o.is_active, starts_at: toLocal(o.starts_at), ends_at: toLocal(o.ends_at) });
  }, [offers.data, oid]);

  if (oid && offers.isPending) return <Loading />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.title.trim() || !(Number(f.min_total) > 0)) { setErr('Title and a minimum order above ₹0 are required.'); return; }
    setErr(null);
    const body: OfferIn = {
      title: f.title.trim(), min_total: Number(f.min_total), gift_item_id: f.gift_item_id ? Number(f.gift_item_id) : null,
      gift_qty: Math.max(1, Math.round(Number(f.gift_qty) || 1)), per_member: f.per_member, is_active: f.is_active,
      starts_at: toIso(f.starts_at), ends_at: toIso(f.ends_at),
    };
    await save.mutateAsync(body);
    navigate(`/stores/${storeId}/offers`);
  };

  return (
    <PageWrapper title={oid ? 'Edit offer' : 'New offer'}>
      <GlassCard hover={false} className="max-w-2xl">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          {err && <p className="warn sm:col-span-2" role="alert">{err}</p>}
          {save.isError && <div className="sm:col-span-2"><ErrorNote error={save.error} /></div>}
          <div className="sm:col-span-2"><AnimatedInput label="Title shown on the kiosk" placeholder="2 free Soft Serves" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <AnimatedInput label="Minimum order (₹, incl. GST)" type="number" min={1} value={f.min_total} onChange={(e) => setF({ ...f, min_total: e.target.value })} />
          <div className="field">
            <label htmlFor="gift">Gift item</label>
            <select id="gift" className="input" value={f.gift_item_id} onChange={(e) => setF({ ...f, gift_item_id: e.target.value })}>
              <option value="">No item (message only)</option>
              {items.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <AnimatedInput label="Gift quantity" type="number" min={1} value={f.gift_qty} onChange={(e) => setF({ ...f, gift_qty: e.target.value })} />
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 font-bold"><Switch checked={f.per_member} label="Per member" onChange={(v) => setF({ ...f, per_member: v })} />Per member</label>
            <label className="flex items-center gap-2 font-bold"><Switch checked={f.is_active} label="Active" onChange={(v) => setF({ ...f, is_active: v })} />Active</label>
          </div>
          <AnimatedInput label="Starts (optional)" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
          <AnimatedInput label="Ends (optional)" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <GradientButton type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save offer'}</GradientButton>
            <GradientButton variant="ghost" onClick={() => navigate(-1)}>Cancel</GradientButton>
            {oid > 0 && <GradientButton variant="danger" className="ml-auto" onClick={async () => { await del.mutateAsync(oid); navigate(`/stores/${storeId}/offers`); }}>Delete</GradientButton>}
          </div>
        </form>
      </GlassCard>
    </PageWrapper>
  );
}
