import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { useSaveStore, useStore } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { errorInfo } from '../../services/api';
import type { StoreIn } from '../../types';

const SLUG = /^[a-z0-9-]{3,40}$/;
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

interface FormState { name: string; slug: string; gst: string; brand_color: string; logo_url: string; points: string; idle: string; }
const EMPTY: FormState = { name: '', slug: '', gst: '5', brand_color: '#F2A007', logo_url: '', points: '0.1', idle: '150' };

export function StoreFormPage() {
  const id = useStoreId();
  const editing = id > 0;
  const store = useStore(id);
  const save = useSaveStore(editing ? id : undefined);
  const navigate = useNavigate();
  const [f, setF] = useState<FormState>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  useEffect(() => {
    if (store.data) {
      const s = store.data;
      setF({ name: s.name, slug: s.slug, gst: String(Math.round(s.gst_rate * 1000) / 10), brand_color: s.brand_color, logo_url: s.logo_url ?? '', points: String(s.points_per_rupee), idle: String(s.idle_reset_seconds) });
      setSlugTouched(true);
    }
  }, [store.data]);

  if (editing && store.isPending) return <Loading />;

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setF((p) => ({ ...p, [k]: v, ...(k === 'name' && !slugTouched ? { slug: slugify(v) } : {}) }));
    if (k === 'slug') setSlugTouched(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!f.name.trim()) errs.name = 'Give the store a name.';
    if (!SLUG.test(f.slug)) errs.slug = '3–40 lowercase letters, numbers or dashes.';
    const gst = Number(f.gst);
    if (!(gst >= 0 && gst <= 28)) errs.gst = 'Between 0 and 28.';
    if (!/^#[0-9a-fA-F]{6}$/.test(f.brand_color)) errs.brand_color = 'Use a hex colour like #F2A007.';
    const idle = Number(f.idle);
    if (!(idle >= 30 && idle <= 3600)) errs.idle = 'Between 30 and 3600 seconds.';
    const pts = Number(f.points);
    if (!(pts >= 0 && pts <= 10)) errs.points = 'Between 0 and 10.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const body: StoreIn = {
      name: f.name.trim(), slug: f.slug, gst_rate: Math.round(gst * 10) / 1000, brand_color: f.brand_color,
      logo_url: f.logo_url.trim() || null, points_per_rupee: pts, idle_reset_seconds: Math.round(idle),
    };
    try {
      const s = await save.mutateAsync(body);
      navigate(`/stores/${s.id}`);
    } catch (err) {
      if (errorInfo(err).code === 'SLUG_TAKEN') setErrors({ slug: 'That address is taken. Try another.' });
    }
  };

  return (
    <PageWrapper title={editing ? 'Edit store' : 'New store'} subtitle={editing ? undefined : 'Your kiosk will live at /k/<address>.'}>
      <GlassCard hover={false} className="max-w-2xl">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          {save.isError && errorInfo(save.error).code !== 'SLUG_TAKEN' && <div className="sm:col-span-2"><ErrorNote error={save.error} /></div>}
          <AnimatedInput label="Store name" value={f.name} onChange={set('name')} error={errors.name} />
          <AnimatedInput label="Kiosk address" value={f.slug} onChange={set('slug')} error={errors.slug} hint={`/k/${f.slug || 'your-store'}`} />
          <AnimatedInput label="GST %" type="number" step="0.1" value={f.gst} onChange={set('gst')} error={errors.gst} />
          <AnimatedInput label="Brand colour" value={f.brand_color} onChange={set('brand_color')} error={errors.brand_color} />
          <AnimatedInput label="Crunch Points per rupee" type="number" step="0.01" value={f.points} onChange={set('points')} error={errors.points} />
          <AnimatedInput label="Idle reset (seconds)" type="number" value={f.idle} onChange={set('idle')} error={errors.idle} />
          <div className="sm:col-span-2"><AnimatedInput label="Logo URL (optional)" value={f.logo_url} onChange={set('logo_url')} /></div>
          <div className="flex gap-2 sm:col-span-2">
            <GradientButton type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create store'}</GradientButton>
            <GradientButton variant="ghost" onClick={() => navigate(-1)}>Cancel</GradientButton>
          </div>
        </form>
      </GlassCard>
    </PageWrapper>
  );
}
