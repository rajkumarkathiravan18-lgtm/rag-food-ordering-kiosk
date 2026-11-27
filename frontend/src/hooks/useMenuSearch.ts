import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useKiosk } from '../context/KioskContext';
import { errorInfo } from '../services/api';
import { kioskService } from '../services/kiosk';
import type { SearchResponse } from '../types';

export type MenuSearchState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'done'; query: string; data: SearchResponse }
  | { status: 'error'; query: string; message: string };

/** POST /kiosk/search with cancellation of stale requests, plus the fire-and-forget "added" signal. */
export function useMenuSearch() {
  const { state } = useKiosk();
  const [search, setSearch] = useState<MenuSearchState>({ status: 'idle' });
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const ask = useCallback(
    async (raw: string) => {
      const query = raw.trim().slice(0, 200);
      if (!query) return;
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setSearch({ status: 'loading', query });
      try {
        const data = await kioskService.search({ query, people: state.budgetSet ? state.people : undefined }, c.signal);
        if (ctrl.current !== c) return;
        setSearch({ status: 'done', query, data });
      } catch (err) {
        if (axios.isCancel(err) || ctrl.current !== c) return;
        const info = errorInfo(err);
        setSearch({
          status: 'error',
          query,
          message: info.status === 429 ? 'Lots of people are asking right now. Please try again in a moment.' : "We couldn't search just now. Please try again.",
        });
      }
    },
    [state.budgetSet, state.people],
  );

  const reset = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setSearch({ status: 'idle' });
  }, []);

  const added = useCallback(
    (itemId: number) => {
      if (search.status === 'done') kioskService.searchAdded(search.data.search_id, itemId);
    },
    [search],
  );

  return { search, ask, reset, added };
}
