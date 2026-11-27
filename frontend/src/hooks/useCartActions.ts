import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useKiosk } from '../context/KioskContext';
import { cartCount, kioskReducer } from '../context/kioskReducer';
import { rs } from '../lib/utils';
import { localTotals } from './useCartQuote';

/** Prototype change(): update qty, offer Undo on removal, announce the new state. */
export function useCartActions() {
  const { state, dispatch, itemsById, config, showToast, announce } = useKiosk();

  const change = useCallback(
    (itemId: number, delta: number) => {
      const next = kioskReducer(state, { type: 'changeQty', itemId, delta });
      if (next === state) return;
      dispatch({ type: 'changeQty', itemId, delta });
      const name = itemsById.get(itemId)?.name ?? 'Item';
      const before = state.cart.find((l) => l.item_id === itemId)?.qty ?? 0;
      const after = next.cart.find((l) => l.item_id === itemId)?.qty ?? 0;
      if (!after && before) {
        showToast(`${name} removed.`, { action: { label: 'Undo', onClick: () => dispatch({ type: 'undoRemove' }) } });
      }
      const t = localTotals(next.cart, itemsById, config.store.gst_rate);
      announce(`${name}: ${after}. ${cartCount(next.cart)} items, ${rs(t.total)}.`);
    },
    [announce, config.store.gst_rate, dispatch, itemsById, showToast, state],
  );

  return { change };
}

export function useResetKiosk() {
  const { slug, dispatch, hideToast } = useKiosk();
  const navigate = useNavigate();
  return useCallback(() => {
    hideToast();
    dispatch({ type: 'reset' });
    navigate(`/k/${slug}`);
  }, [dispatch, hideToast, navigate, slug]);
}
