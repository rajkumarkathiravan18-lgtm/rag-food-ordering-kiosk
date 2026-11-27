import { useMemo, useRef, useState, type FormEvent } from 'react';
import { AnswerPanel } from '../../components/kiosk/AnswerPanel';
import { BackButton } from '../../components/kiosk/BackButton';
import { ItemCard } from '../../components/kiosk/ItemCard';
import { ItemSheet } from '../../components/kiosk/ItemSheet';
import { useKiosk } from '../../context/KioskContext';
import { qtyOf } from '../../context/kioskReducer';
import { useCartActions } from '../../hooks/useCartActions';
import { useCartQuote } from '../../hooks/useCartQuote';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useMenuSearch } from '../../hooks/useMenuSearch';
import { QUICK_ASKS } from '../../lib/kiosk';
import type { MenuItemOut } from '../../types';

export function MenuPage() {
  const { config, state, dispatch, itemsById } = useKiosk();
  const { change } = useCartActions();
  const { totals } = useCartQuote();
  const { search, ask, reset, added } = useMenuSearch();
  const [sheet, setSheet] = useState<{ item: MenuItemOut; fromSearch: boolean } | null>(null);
  const h = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useFocusOnMount(h);

  const cats = useMemo(() => [...config.categories].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id), [config.categories]);
  const catName = useMemo(() => new Map(cats.map((c) => [c.id, c.name])), [cats]);
  const defaultCat = cats.find((c) => c.name === 'Combos')?.id ?? cats[0]?.id ?? null;
  const cat = state.menuCat ?? defaultCat;
  const q = state.search.trim().toLowerCase();
  const gst = config.store.gst_rate;
  const panel = search.status !== 'idle';

  const passes = (m: MenuItemOut) => (!state.vegOnly || m.is_veg) && (!state.highProtein || m.protein_g >= 25);
  const list = config.items.filter((m) =>
    (q ? `${m.name} ${m.description} ${catName.get(m.category_id) ?? ''}`.toLowerCase().includes(q) : m.category_id === cat) && passes(m),
  );
  const results = search.status === 'done'
    ? search.data.results.filter((r) => { const m = itemsById.get(r.item_id); return !!m && passes(m); })
    : [];
  const left = state.budget - totals.total;

  const run = (text: string) => {
    dispatch({ type: 'setSearch', search: text });
    void ask(text);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!state.search.trim()) { input.current?.focus(); return; }
    void ask(state.search);
  };
  const backToMenu = () => {
    reset();
    dispatch({ type: 'setSearch', search: '' });
    h.current?.focus({ preventScroll: true });
  };
  const changeFromSearch = (id: number, d: number) => {
    change(id, d);
    if (d > 0) added(id);
  };

  const card = (m: MenuItemOut, fromSearch: boolean, reason?: string) => {
    const qty = qtyOf(state.cart, m.id);
    const cost = m.price * (1 + gst);
    const overBy = state.budgetSet && cost > left && left >= 0 && !qty ? cost - left : null;
    return (
      <ItemCard
        key={m.id}
        item={m}
        qty={qty}
        overBy={overBy}
        reason={reason}
        onOpen={() => setSheet({ item: m, fromSearch })}
        onChange={(d) => (fromSearch ? changeFromSearch(m.id, d) : change(m.id, d))}
      />
    );
  };

  return (
    <section className="view" aria-labelledby="mH">
      <BackButton />
      <h1 id="mH" ref={h} tabIndex={-1} className="h-page">Menu</h1>
      <div className="menu-tools">
        <div className="search">
          <form className="ask" role="search" onSubmit={submit}>
            <label className="sr" htmlFor="search">Ask for anything</label>
            <input
              id="search"
              ref={input}
              type="search"
              enterKeyHint="search"
              maxLength={200}
              placeholder={'Try "spicy veg under ₹200" or "something light"'}
              autoComplete="off"
              value={state.search}
              onChange={(e) => { dispatch({ type: 'setSearch', search: e.target.value }); if (panel) reset(); }}
            />
            <button type="submit" className="btn primary">Ask</button>
          </form>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={state.vegOnly} onClick={() => dispatch({ type: 'toggleVegOnly' })}>Veg only</button>
            <button type="button" className="chip" aria-pressed={state.highProtein} onClick={() => dispatch({ type: 'toggleProtein' })}>High protein</button>
          </div>
        </div>
        {!state.search && (
          <div className="tabs quick" role="group" aria-label="Quick asks">
            {QUICK_ASKS.map((x) => <button key={x} type="button" className="chip" onClick={() => run(x)}>{x}</button>)}
          </div>
        )}
        <div className="tabs" role="tablist" aria-label="Categories">
          {cats.map((c) => {
            const on = c.id === cat && !state.search;
            return (
              <button key={c.id} type="button" className="chip" role="tab" aria-selected={on} onClick={() => { reset(); dispatch({ type: 'setMenuCat', categoryId: c.id }); }}>
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
      {panel ? (
        <AnswerPanel
          search={search}
          results={results}
          renderResult={(r) => { const m = itemsById.get(r.item_id); return m ? card(m, true, r.reason) : null; }}
          onSuggestion={run}
          onRetry={() => void ask(search.query)}
          onBack={backToMenu}
        />
      ) : (
        <div className="menu-grid">
          {list.length === 0 ? (
            <div className="empty card">
              <b>{q ? `Nothing matches "${state.search}"` : 'Nothing here with these filters'}</b>
              <span>{q ? 'Try another word, turn off a filter, or tap Ask and we’ll find the closest match.' : 'Try another word or turn off a filter.'}</span>
              <div className="chips justify-center">
                {q && <button type="button" className="btn primary" onClick={() => void ask(state.search)}>Ask</button>}
                <button type="button" className="btn ghost" onClick={() => dispatch({ type: 'clearFilters' })}>Clear search and filters</button>
              </div>
            </div>
          ) : (
            list.map((m) => card(m, false))
          )}
        </div>
      )}
      {sheet && (
        <ItemSheet
          item={sheet.item}
          inCart={qtyOf(state.cart, sheet.item.id)}
          onClose={() => setSheet(null)}
          onApply={(d) => (sheet.fromSearch ? changeFromSearch(sheet.item.id, d) : change(sheet.item.id, d))}
        />
      )}
    </section>
  );
}
