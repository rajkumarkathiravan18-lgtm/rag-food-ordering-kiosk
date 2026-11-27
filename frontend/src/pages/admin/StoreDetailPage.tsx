import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyReveal } from '../../components/admin/KeyReveal';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { Switch } from '../../components/ui/Switch';
import { Modal } from '../../components/kiosk/Modal';
import { useAddStaff, useCreateKiosk, useDeleteStore, useItems, useKiosks, useRotateKey, useSeedDemo, useStaff, useStore, useUpdateKiosk } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { errorMessage } from '../../services/api';
import type { KioskCreated } from '../../types';

const ago = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

export function StoreDetailPage() {
  const id = useStoreId();
  const navigate = useNavigate();
  const store = useStore(id);
  const items = useItems(id);
  const kiosks = useKiosks(id);
  const staff = useStaff(id);
  const seed = useSeedDemo(id);
  const createKiosk = useCreateKiosk(id);
  const updateKiosk = useUpdateKiosk(id);
  const rotate = useRotateKey(id);
  const addStaff = useAddStaff(id);
  const del = useDeleteStore();
  const [revealed, setRevealed] = useState<KioskCreated | null>(null);
  const [kioskName, setKioskName] = useState('');
  const [staffForm, setStaffForm] = useState({ full_name: '', email: '', password: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  if (store.isPending) return <Loading />;
  if (store.isError) return <ErrorNote error={store.error} onRetry={() => store.refetch()} />;
  const s = store.data;

  const addKiosk = async (e: FormEvent) => {
    e.preventDefault();
    const k = await createKiosk.mutateAsync(kioskName.trim() || `Kiosk ${(kiosks.data?.length ?? 0) + 1}`);
    setKioskName('');
    setRevealed(k);
  };
  const submitStaff = async (e: FormEvent) => {
    e.preventDefault();
    await addStaff.mutateAsync(staffForm);
    setStaffForm({ full_name: '', email: '', password: '' });
  };
  const runSeed = async () => {
    const r = await seed.mutateAsync();
    await items.refetch();
    setSeedMsg(`Loaded ${r.items} items in ${r.categories} categories and ${r.offers} offers.`);
  };

  return (
    <PageWrapper
      title={s.name}
      subtitle={<span className="num">/k/{s.slug}</span>}
      actions={
        <>
          <a className="btn sm ghost" href={`/k/${s.slug}`} target="_blank" rel="noreferrer">Open kiosk ↗</a>
          <a className="btn sm ghost" href={`/k/${s.slug}/board`} target="_blank" rel="noreferrer">Counter TV ↗</a>
          <Link className="btn sm" to={`/stores/${id}/edit`}>Edit store</Link>
        </>
      }
    >
      <StoreTabs storeId={id} />

      {items.data && items.data.length === 0 && (
        <GlassCard hover={false} className="grid gap-3 border-2 border-saffron">
          <h2 className="text-xl">Your menu is empty</h2>
          <p className="text-muted">Load the sample Crunchbox menu (42 items with nutrition, 11 categories and 3 offers) to try the kiosk right away. You can edit everything later.</p>
          {seed.isError && <ErrorNote error={seed.error} />}
          <div className="flex flex-wrap gap-2">
            <GradientButton onClick={runSeed} disabled={seed.isPending}>{seed.isPending ? 'Loading…' : 'Load demo menu'}</GradientButton>
            <Link to={`/stores/${id}/menu/import`} className="btn ghost">Import a CSV</Link>
          </div>
        </GlassCard>
      )}
      {seedMsg && <p className="rounded-xl bg-leaf-soft px-4 py-3 font-bold text-leaf" role="status">{seedMsg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard hover={false} className="grid content-start gap-4">
          <div className="flex items-center justify-between gap-2"><h2 className="text-xl">Kiosks</h2></div>
          {revealed && <KeyReveal kiosk={revealed} slug={s.slug} onDone={() => setRevealed(null)} />}
          {kiosks.isPending && <Loading />}
          {kiosks.isError && <ErrorNote error={kiosks.error} />}
          <ul className="m-0 grid list-none gap-2 p-0">
            {kiosks.data?.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3">
                <div className="grid min-w-0">
                  <b>{k.name} <span className="text-muted">#{k.id}</span></b>
                  <span className="text-xs text-muted">Last seen {ago(k.last_seen_at)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={k.is_active ? 'good' : 'neutral'}>{k.is_active ? 'Active' : 'Off'}</Badge>
                  <Switch checked={k.is_active} label={`${k.name} active`} onChange={(v) => updateKiosk.mutate({ id: k.id, body: { is_active: v } })} />
                  <button type="button" className="btn sm ghost" onClick={async () => setRevealed(await rotate.mutateAsync(k.id))}>New key</button>
                </div>
              </li>
            ))}
          </ul>
          <form className="flex flex-wrap items-end gap-2" onSubmit={addKiosk}>
            <div className="min-w-0 flex-1"><AnimatedInput label="Kiosk name" placeholder="Front counter" value={kioskName} onChange={(e) => setKioskName(e.target.value)} /></div>
            <GradientButton type="submit" disabled={createKiosk.isPending}>Add kiosk</GradientButton>
          </form>
          {createKiosk.isError && <ErrorNote error={createKiosk.error} />}
        </GlassCard>

        <GlassCard hover={false} className="grid content-start gap-4">
          <h2 className="text-xl">Staff</h2>
          <p className="text-sm text-muted">Staff can see orders, move them along, and mark items sold out.</p>
          <ul className="m-0 grid list-none gap-2 p-0">
            {staff.data?.map((u) => (
              <li key={u.id} className="flex justify-between gap-2 rounded-xl border border-line p-3">
                <span className="min-w-0"><b>{u.full_name ?? u.email}</b><br /><span className="text-sm text-muted">{u.email}</span></span>
                <Badge tone={u.is_active ? 'good' : 'neutral'}>{u.is_active ? 'Active' : 'Off'}</Badge>
              </li>
            ))}
            {staff.data?.length === 0 && <li className="hint">No staff yet.</li>}
          </ul>
          <form className="grid gap-3 sm:grid-cols-3" onSubmit={submitStaff}>
            <AnimatedInput label="Name" value={staffForm.full_name} onChange={(e) => setStaffForm({ ...staffForm, full_name: e.target.value })} required />
            <AnimatedInput label="Email" type="email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} required />
            <AnimatedInput label="Password" type="password" minLength={8} value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} required />
            <div className="sm:col-span-3"><GradientButton type="submit" variant="ink" disabled={addStaff.isPending}>Add staff</GradientButton></div>
          </form>
          {addStaff.isError && <p className="warn">{errorMessage(addStaff.error)}</p>}
        </GlassCard>
      </div>

      <GlassCard hover={false} className="grid gap-3">
        <h2 className="text-xl">Settings</h2>
        <dl className="m-0 grid gap-3 sm:grid-cols-3">
          {([
            ['GST', `${Math.round(s.gst_rate * 1000) / 10}%`],
            ['Crunch Points', `${s.points_per_rupee} per ₹`],
            ['Idle reset', `${s.idle_reset_seconds} s`],
            ['Brand colour', s.brand_color],
            ['Logo', s.logo_url ?? '—'],
            ['Created', new Date(s.created_at).toLocaleDateString('en-IN')],
          ] as [string, string][]).map(([k, v]) => (
            <div key={k} className="grid"><dt className="eyebrow">{k}</dt><dd className="m-0 break-all font-bold">{v}</dd></div>
          ))}
        </dl>
        <div><GradientButton variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>Delete store</GradientButton></div>
      </GlassCard>

      {confirmDelete && (
        <Modal
          title={`Delete ${s.name}?`}
          body="This removes the store, its menu, kiosks and order history. It cannot be undone."
          onClose={() => setConfirmDelete(false)}
          actions={[
            { label: 'Keep store', variant: 'ghost', onClick: () => setConfirmDelete(false) },
            { label: 'Delete', variant: 'primary', onClick: async () => { await del.mutateAsync(id); navigate('/stores'); } },
          ]}
        />
      )}
    </PageWrapper>
  );
}
