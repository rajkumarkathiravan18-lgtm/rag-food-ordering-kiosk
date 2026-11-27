import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useKiosk } from '../context/KioskContext';
import { cartCount } from '../context/kioskReducer';
import { kioskService } from '../services/kiosk';
import type { CartLine, MenuItemOut, Quote } from '../types';
import { useDebouncedValue } from './useDebouncedValue';

export interface CartTotals { subtotal: number; gst: number; total: number; saved: number; }

/** Optimistic local sum used only while the server quote is loading. */
export function localTotals(lines: CartLine[], itemsById: Map<number, MenuItemOut>, gstRate: number): CartTotals {
  let subtotal = 0;
  let mrp = 0;
  for (const l of lines) {
    const m = itemsById.get(l.item_id);
    if (!m) continue;
    subtotal += m.price * l.qty;
    mrp += (m.mrp ?? m.price) * l.qty;
  }
  const gst = subtotal * gstRate;
  return { subtotal, gst, total: Math.round(subtotal + gst), saved: mrp - subtotal };
}

export interface CartQuote {
  quote: Quote | null;
  fresh: boolean;
  totals: CartTotals;
  count: number;
  isError: boolean;
}

/** Totals shown in the UI come from POST /kiosk/quote (debounced 250 ms). */
export function useCartQuote(): CartQuote {
  const { slug, state, itemsById, config } = useKiosk();
  const key = JSON.stringify(state.cart);
  const people = state.people;
  const budget = state.budgetSet ? state.budget : undefined;
  const debouncedKey = useDebouncedValue(key, 250);
  const debouncedLines = useMemo(() => JSON.parse(debouncedKey) as CartLine[], [debouncedKey]);

  const q = useQuery({
    queryKey: ['kiosk', slug, 'quote', debouncedKey, people, budget ?? null],
    queryFn: ({ signal }) => kioskService.quote({ lines: debouncedLines, people, budget }, signal),
    enabled: debouncedLines.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: 1,
  });

  const local = useMemo(() => localTotals(state.cart, itemsById, config.store.gst_rate), [state.cart, itemsById, config.store.gst_rate]);
  const empty = state.cart.length === 0;
  const fresh = !empty && !!q.data && !q.isPlaceholderData && !q.isFetching && debouncedKey === key;
  const quote = empty ? null : (q.data ?? null);
  const totals: CartTotals = fresh && quote
    ? { subtotal: quote.subtotal, gst: quote.gst, total: quote.total, saved: quote.saved }
    : local;
  return { quote, fresh, totals, count: cartCount(state.cart), isError: q.isError };
}
