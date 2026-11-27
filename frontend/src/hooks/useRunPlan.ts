import axios from 'axios';
import { useCallback } from 'react';
import { useKiosk } from '../context/KioskContext';
import { errorInfo } from '../services/api';
import { kioskService } from '../services/kiosk';
import type { PlanRequestIn } from '../types';
import { useKioskNav } from './useKioskNav';

let inflight: AbortController | null = null;

/** Sends the planner answers (or the typed sentence) to POST /kiosk/plan and shows the trays screen. */
export function useRunPlan() {
  const { state, dispatch } = useKiosk();
  const { go, current } = useKioskNav();

  return useCallback(
    async (text: string | null, opts: { navigate?: boolean } = {}) => {
      inflight?.abort();
      const ctrl = new AbortController();
      inflight = ctrl;
      dispatch({ type: 'planStart' });
      if (opts.navigate !== false && current !== 'trays') go('trays');
      const body: PlanRequestIn = text
        ? { text, order_type: state.orderType }
        : {
            budget: state.budget,
            people: state.people,
            vegetarians: state.veg,
            goal: state.goal,
            kcal_cap: state.goal === 'calorie' ? state.kcalCap : null,
            spice: state.spice,
            order_type: state.orderType,
          };
      try {
        const plan = await kioskService.plan(body, ctrl.signal);
        if (inflight !== ctrl) return;
        dispatch({ type: 'applyInputs', inputs: plan.inputs });
        dispatch({ type: 'planSuccess', plan });
      } catch (err) {
        if (axios.isCancel(err) || inflight !== ctrl) return;
        const info = errorInfo(err);
        dispatch({
          type: 'planError',
          message: info.status === 429
            ? 'Our assistant is busy. Please try again in a minute.'
            : "Couldn't reach our planner. Please try again, or build your own from the menu.",
        });
      } finally {
        if (inflight === ctrl) inflight = null;
      }
    },
    [current, dispatch, go, state.budget, state.goal, state.kcalCap, state.orderType, state.people, state.spice, state.veg],
  );
}
