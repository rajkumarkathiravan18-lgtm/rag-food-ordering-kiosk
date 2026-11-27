import { useMemo, useRef, useState } from 'react';
import { BackButton } from '../../components/kiosk/BackButton';
import { ItemCard } from '../../components/kiosk/ItemCard';
import { ItemSheet } from '../../components/kiosk/ItemSheet';
import { useKiosk } from '../../context/KioskContext';
import { qtyOf } from '../../context/kioskReducer';
import { useCartActions } from '../../hooks/useCartActions';
import { useCartQuote } from '../../hooks/useCartQuote';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import type { MenuItemOut } from '../../types';

export function MenuPage() {
  const { config, state, dispatch } = useKiosk();
  const { change } = useCartActions();
  const { totals } = useCartQuote();
  const [sheet, setSheet] = useState<MenuItemOut | null>(null);
  const h = useRef<HTMLHeadingElement>(null);
  useFocusOnMount(h);

  const cats = useMemo(() => [...config.categories].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id), [config.categories]);
  const catName = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);
  const defaultCat = cats.find((c) => c.name === 'Combos')?.id ?? cats[0]?.id ?? null;
  const cat = state.menuCat ?? defaultCat;
  const q = state.search.trim().toLowerCase();
  const gst = config.store.gst_rate;

  const list = config.items.filter((m) =>
    (q ? `${m.name} ${m.description} ${catName.get(m.category_id) ?? ''}`.toLowerCase().includes(q) : m.category_id === cat) &&
    (!state.vegOnly || m.is_veg) &&
    (!state.highProtein || m.protein_g >= 25),
  );
  const left = state.budget - totals.total;

  return (
    <section className="view" aria-labelledby="mH">
      <BackButton />
      <h1 id="mH" ref={h} tabIndex={-1} className="h-page">Menu</h1>
      <div className="menu-tools">
        <div className="search">
          <label className="sr" htmlFor="search">Search the menu</label>
          <input
            id="search"
            type="search"
            placeholder="Search: paneer, wings, lassi…"
            autoComplete="off"
            value={state.search}
            onChange={(e) => dispatch({ type: 'setSearch', search: e.target.value })}
          />
          <div className="chips">
            <button type="button" className="chip" aria-pressed={state.vegOnly} onClick={() => dispatch({ type: 'toggleVegOnly' })}>Veg only</button>
            <button type="button" className="chip" aria-pressed={state.highProtein} onClick={() => dispatch({ type: 'toggleProtein' })}>High protein</button>
          </div>
        </div>
        <div className="tabs" role="tablist" aria-label="Categories">
          {cats.map((c) => {
            const on = c.id === cat && !state.search;
            return (
              <button key={c.id} type="button" className="chip" role="tab" aria-selected={on} onClick={() => dispatch({ type: 'setMenuCat', categoryId: c.id })}>
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="menu-grid">
        {list.length === 0 ? (
          <div className="empty card">
            <b>{q ? `Nothing matches "${state.search}"` : 'Nothing here with these filters'}</b>
            <span>Try another word or turn off a filter.</span>
            <button type="button" className="btn ghost" onClick={() => dispatch({ type: 'clearFilters' })}>Clear search and filters</button>
          </div>
        ) : (
          list.map((m) => {
            const qty = qtyOf(state.cart, m.id);
            const cost = m.price * (1 + gst);
            const overBy = state.budgetSet && cost > left && left >= 0 && !qty ? cost - left : null;
            return <ItemCard key={m.id} item={m} qty={qty} overBy={overBy} onOpen={() => setSheet(m)} onChange={(d) => change(m.id, d)} />;
          })
        )}
      </div>
      {sheet && (
        <ItemSheet item={sheet} inCart={qtyOf(state.cart, sheet.id)} onClose={() => setSheet(null)} onApply={(d) => change(sheet.id, d)} />
      )}
    </section>
  );
}
