import type { CartLine, Goal, OrderOut, OrderType, PaymentMethod, PlannerInputs, PlanResponse, Spice } from '../types';

export type View = 'home' | 'plan' | 'trays' | 'menu' | 'review' | 'done';
export type Step = 1 | 2 | 3;

/** Where "Back" goes when there is no trail (prototype PARENT). */
export const PARENT: Partial<Record<View, View>> = { plan: 'home', trays: 'plan', menu: 'home', review: 'menu' };
/** How back buttons name their target (prototype NAMES). */
export const NAMES: Record<View, string> = { home: 'start', plan: 'questions', trays: 'trays', menu: 'menu', review: 'your order', done: 'start' };

export interface KioskState {
  budget: number;
  people: number;
  veg: number;
  goal: Goal;
  kcalCap: number;
  spice: Spice;
  budgetSet: boolean;
  step: Step;
  planText: string;
  cart: CartLine[];
  lastRemoved: { line: CartLine; index: number } | null;
  orderType: OrderType;
  pay: PaymentMethod;
  plan: PlanResponse | null;
  planStatus: 'idle' | 'loading' | 'error';
  planError: string | null;
  planId: number | null;
  trail: View[];
  menuCat: number | null;
  vegOnly: boolean;
  highProtein: boolean;
  search: string;
  lastOrder: OrderOut | null;
}

export const initialKioskState: KioskState = {
  budget: 1200,
  people: 4,
  veg: 1,
  goal: 'any',
  kcalCap: 700,
  spice: null,
  budgetSet: false,
  step: 1,
  planText: '',
  cart: [],
  lastRemoved: null,
  orderType: 'dine_in',
  pay: 'upi',
  plan: null,
  planStatus: 'idle',
  planError: null,
  planId: null,
  trail: [],
  menuCat: null,
  vegOnly: false,
  highProtein: false,
  search: '',
  lastOrder: null,
};

export type KioskAction =
  | { type: 'setBudget'; budget: number }
  | { type: 'setPeople'; people: number }
  | { type: 'setVeg'; veg: number }
  | { type: 'setGoal'; goal: Goal }
  | { type: 'setKcal'; kcalCap: number }
  | { type: 'toggleSpice'; spice: Exclude<Spice, null> }
  | { type: 'setStep'; step: Step }
  | { type: 'setPlanText'; text: string }
  | { type: 'setOrderType'; orderType: OrderType }
  | { type: 'setPay'; pay: PaymentMethod }
  | { type: 'changeQty'; itemId: number; delta: number }
  | { type: 'undoRemove' }
  | { type: 'applyTray'; lines: CartLine[]; mode: 'replace' | 'add'; planId: number | null }
  | { type: 'planStart' }
  | { type: 'planSuccess'; plan: PlanResponse }
  | { type: 'planError'; message: string }
  | { type: 'applyInputs'; inputs: PlannerInputs }
  | { type: 'pushTrail'; from: View }
  | { type: 'popTrail' }
  | { type: 'clearTrail' }
  | { type: 'setMenuCat'; categoryId: number | null }
  | { type: 'toggleVegOnly' }
  | { type: 'toggleProtein' }
  | { type: 'setSearch'; search: string }
  | { type: 'clearFilters' }
  | { type: 'orderPlaced'; order: OrderOut }
  | { type: 'reset' };

const MAX_QTY = 60;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export const cartCount = (cart: CartLine[]): number => cart.reduce((a, l) => a + l.qty, 0);
export const qtyOf = (cart: CartLine[], itemId: number): number => cart.find((l) => l.item_id === itemId)?.qty ?? 0;

export function kioskReducer(state: KioskState, action: KioskAction): KioskState {
  switch (action.type) {
    case 'setBudget':
      return { ...state, budget: Math.min(200000, Math.round(Number.isFinite(action.budget) ? action.budget : 0)) };
    case 'setPeople': {
      const people = clamp(Math.round(action.people), 1, 60);
      return { ...state, people, veg: Math.min(state.veg, people) };
    }
    case 'setVeg':
      return { ...state, veg: clamp(Math.round(action.veg), 0, state.people) };
    case 'setGoal':
      return { ...state, goal: action.goal };
    case 'setKcal':
      return { ...state, kcalCap: clamp(action.kcalCap, 300, 2000) };
    case 'toggleSpice':
      return { ...state, spice: state.spice === action.spice ? null : action.spice };
    case 'setStep':
      return { ...state, step: action.step };
    case 'setPlanText':
      return { ...state, planText: action.text };
    case 'setOrderType':
      return { ...state, orderType: action.orderType };
    case 'setPay':
      return { ...state, pay: action.pay };
    case 'changeQty': {
      const index = state.cart.findIndex((l) => l.item_id === action.itemId);
      const before = index >= 0 ? state.cart[index].qty : 0;
      const after = clamp(before + action.delta, 0, MAX_QTY);
      if (after === before) return state;
      if (index < 0) return { ...state, cart: [...state.cart, { item_id: action.itemId, qty: after }] };
      if (after === 0) {
        return {
          ...state,
          cart: state.cart.filter((_, i) => i !== index),
          lastRemoved: { line: { item_id: action.itemId, qty: before }, index },
        };
      }
      return { ...state, cart: state.cart.map((l, i) => (i === index ? { ...l, qty: after } : l)) };
    }
    case 'undoRemove': {
      if (!state.lastRemoved) return state;
      const { line, index } = state.lastRemoved;
      const rest = state.cart.filter((l) => l.item_id !== line.item_id);
      const cart = [...rest.slice(0, index), line, ...rest.slice(index)];
      return { ...state, cart, lastRemoved: null };
    }
    case 'applyTray': {
      if (action.mode === 'replace') {
        return { ...state, cart: action.lines.map((l) => ({ ...l })), planId: action.planId, lastRemoved: null };
      }
      const cart = state.cart.map((l) => ({ ...l }));
      for (const l of action.lines) {
        const hit = cart.find((c) => c.item_id === l.item_id);
        if (hit) hit.qty = Math.min(MAX_QTY, hit.qty + l.qty);
        else cart.push({ ...l });
      }
      return { ...state, cart, planId: action.planId };
    }
    case 'planStart':
      return { ...state, budgetSet: true, plan: null, planStatus: 'loading', planError: null };
    case 'planSuccess':
      return { ...state, plan: action.plan, planStatus: 'idle', planError: null };
    case 'planError':
      return { ...state, planStatus: 'error', planError: action.message };
    case 'applyInputs': {
      const i = action.inputs;
      const people = clamp(i.people, 1, 60);
      return {
        ...state,
        budget: i.budget,
        people,
        veg: clamp(i.vegetarians, 0, people),
        goal: i.goal,
        kcalCap: i.kcal_cap ?? state.kcalCap,
        spice: i.spice,
        budgetSet: true,
      };
    }
    case 'pushTrail': {
      const trail = [...state.trail, action.from];
      return { ...state, trail: trail.length > 20 ? trail.slice(1) : trail };
    }
    case 'popTrail':
      return { ...state, trail: state.trail.slice(0, -1) };
    case 'clearTrail':
      return state.trail.length ? { ...state, trail: [] } : state;
    case 'setMenuCat':
      return { ...state, menuCat: action.categoryId, search: '' };
    case 'toggleVegOnly':
      return { ...state, vegOnly: !state.vegOnly };
    case 'toggleProtein':
      return { ...state, highProtein: !state.highProtein };
    case 'setSearch':
      return { ...state, search: action.search };
    case 'clearFilters':
      return { ...state, search: '', vegOnly: false, highProtein: false };
    case 'orderPlaced':
      return { ...state, lastOrder: action.order, cart: [], lastRemoved: null };
    case 'reset':
      return { ...initialKioskState };
    default:
      return state;
  }
}
