import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { ErrorNote, Loading } from '../../components/ui/States';
import { Switch } from '../../components/ui/Switch';
import { useCategories, useDeleteItem, useItem, useSaveItem } from '../../hooks/useAdmin';
import { useStoreId } from '../../lib/useStoreId';
import { ALLERGENS, ALLERGEN_LABEL } from '../../lib/kiosk';
import type { Allergen, MenuItemIn } from '../../types';

type Num = 'price' | 'mrp' | 'serves' | 'drinks' | 'sides' | 'desserts' | 'kcal' | 'protein_g';
interface F { name: string; description: string; category_id: string; tag: string; image_url: string; is_veg: boolean; is_available: boolean; spice_level: 0 | 1 | 2; nums: Record<Num, string>; ingredients: string; allergens: Allergen[]; }
const EMPTY: F = { name: '', description: '', category_id: '', tag: '', image_url: '', is_veg: true, is_available: true, spice_level: 0, ingredients: '', allergens: [],
  nums: { price: '', mrp: '', serves: '0', drinks: '0', sides: '0', desserts: '0', kcal: '0', protein_g: '0' } };

const NUM_FIELDS: [Num, string, string?][] = [
  ['price', 'Price (₹, before GST)'], ['mrp', 'MRP (₹, optional)', 'Shows a strike-through saving'],
  ['serves', 'Serves (main portions)', 'e.g. 1, 2, 3.5'], ['drinks', 'Drinks included'], ['sides', 'Side portions'], ['desserts', 'Desserts included'],
  ['kcal', 'Calories (kcal)'], ['protein_g', 'Protein (g)'],
];

export function MenuItemFormPage() {
  const storeId = useStoreId();
  const { itemId } = useParams();
  const iid = Number(itemId) || 0;
  const item = useItem(iid);
  const cats = useCategories(storeId);
  const save = useSaveItem(storeId, iid || undefined);
  const del = useDeleteItem(storeId);
  const navigate = useNavigate();
  const [f, setF] = useState<F>(EMPTY);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const m = item.data;
    if (!m) return;
    setF({ name: m.name, description: m.description, category_id: String(m.category_id), tag: m.tag ?? '', image_url: m.image_url ?? '', is_veg: m.is_veg, is_available: m.is_available, spice_level: m.spice_level, ingredients: m.ingredients ?? '', allergens: m.allergens ?? [],
      nums: { price: String(m.price), mrp: m.mrp != null ? String(m.mrp) : '', serves: String(m.serves), drinks: String(m.drinks), sides: String(m.sides), desserts: String(m.desserts), kcal: String(m.kcal), protein_g: String(m.protein_g) } });
  }, [item.data]);
  useEffect(() => {
    if (!iid && !f.category_id && cats.data?.length) setF((p) => ({ ...p, category_id: String(cats.data[0].id) }));
  }, [cats.data, iid, f.category_id]);

  if (iid && item.isPending) return <Loading />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = f.nums;
    if (!f.name.trim() || !f.category_id) { setErr('Name and category are required.'); return; }
    if (!(Number(n.price) > 0)) { setErr('Price must be more than 0.'); return; }
    setErr(null);
    const body: MenuItemIn = {
      category_id: Number(f.category_id), name: f.name.trim(), description: f.description.trim(), price: Number(n.price),
      mrp: n.mrp ? Number(n.mrp) : null, is_veg: f.is_veg, serves: Number(n.serves) || 0, drinks: Math.round(Number(n.drinks) || 0),
      sides: Number(n.sides) || 0, desserts: Math.round(Number(n.desserts) || 0), spice_level: f.spice_level,
      kcal: Math.round(Number(n.kcal) || 0), protein_g: Math.round(Number(n.protein_g) || 0), tag: f.tag.trim() || null,
      image_url: f.image_url.trim() || null, is_available: f.is_available,
      ingredients: f.ingredients.trim(), allergens: ALLERGENS.filter((a) => f.allergens.includes(a)),
    };
    await save.mutateAsync(body);
    navigate(`/stores/${storeId}/menu`);
  };

  return (
    <PageWrapper title={iid ? 'Edit item' : 'New item'}>
      <GlassCard hover={false} className="max-w-3xl">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          {err && <p className="warn sm:col-span-2" role="alert">{err}</p>}
          {save.isError && <div className="sm:col-span-2"><ErrorNote error={save.error} /></div>}
          <AnimatedInput label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <div className="field">
            <label htmlFor="cat">Category</label>
            <select id="cat" className="input" value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}>
              {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field sm:col-span-2">
            <label htmlFor="desc">Description</label>
            <textarea id="desc" className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </div>
          <div className="field sm:col-span-2">
            <label htmlFor="ingredients">Ingredients</label>
            <textarea id="ingredients" className="input" placeholder="paneer patty, wheat bun, mint mayo (egg-free), lettuce, onion" value={f.ingredients} onChange={(e) => setF({ ...f, ingredients: e.target.value })} />
          </div>
          <fieldset className="field m-0 border-0 p-0 sm:col-span-2">
            <legend className="mb-1.5 text-[0.85rem] font-bold">Allergens</legend>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const on = f.allergens.includes(a);
                return (
                  <label key={a} className={on ? 'chip inline-flex cursor-pointer items-center gap-2 !border-ink !bg-ink !text-bg' : 'chip inline-flex cursor-pointer items-center gap-2'}>
                    <input type="checkbox" className="accent-saffron" checked={on} onChange={() => setF({ ...f, allergens: on ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] })} />
                    {ALLERGEN_LABEL[a]}
                  </label>
                );
              })}
            </div>
            <span className="hint">Onion &amp; garlic marks items that are not suitable for a Jain diet.</span>
          </fieldset>
          {NUM_FIELDS.map(([k, label, hint]) => (
            <AnimatedInput key={k} label={label} hint={hint} type="number" step="any" min={0} value={f.nums[k]} onChange={(e) => setF({ ...f, nums: { ...f.nums, [k]: e.target.value } })} />
          ))}
          <AnimatedInput label="Tag (optional)" placeholder="Bestseller" value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })} />
          <AnimatedInput label="Image URL (optional)" value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} />
          <div className="field">
            <span id="spiceLbl">Spice level</span>
            <div className="seg" role="radiogroup" aria-labelledby="spiceLbl">
              {([0, 1, 2] as const).map((s) => <button key={s} type="button" role="radio" aria-checked={f.spice_level === s} onClick={() => setF({ ...f, spice_level: s })}>{['Mild', 'Medium', 'Hot'][s]}</button>)}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <label className="flex items-center gap-2 font-bold"><Switch checked={f.is_veg} label="Vegetarian" onChange={(v) => setF({ ...f, is_veg: v })} />Vegetarian</label>
            <label className="flex items-center gap-2 font-bold"><Switch checked={f.is_available} label="Available" onChange={(v) => setF({ ...f, is_available: v })} />Available</label>
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <GradientButton type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save item'}</GradientButton>
            <GradientButton variant="ghost" onClick={() => navigate(-1)}>Cancel</GradientButton>
            {iid > 0 && <GradientButton variant="danger" className="ml-auto" onClick={async () => { await del.mutateAsync(iid); navigate(`/stores/${storeId}/menu`); }}>Delete</GradientButton>}
          </div>
        </form>
      </GlassCard>
    </PageWrapper>
  );
}
