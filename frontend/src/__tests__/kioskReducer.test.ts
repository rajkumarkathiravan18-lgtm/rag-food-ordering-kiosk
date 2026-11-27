import { describe, expect, it } from 'vitest';
import { cartCount, initialKioskState, kioskReducer, qtyOf, type KioskState } from '../context/kioskReducer';

const withCart = (cart: KioskState['cart']): KioskState => ({ ...initialKioskState, cart });

describe('kioskReducer cart', () => {
  it('adds a new line and increments an existing one', () => {
    let s = kioskReducer(initialKioskState, { type: 'changeQty', itemId: 5, delta: 1 });
    s = kioskReducer(s, { type: 'changeQty', itemId: 5, delta: 1 });
    s = kioskReducer(s, { type: 'changeQty', itemId: 7, delta: 1 });
    expect(s.cart).toEqual([{ item_id: 5, qty: 2 }, { item_id: 7, qty: 1 }]);
    expect(cartCount(s.cart)).toBe(3);
  });

  it('caps quantity at 60 and ignores removing what is not there', () => {
    const s = kioskReducer(withCart([{ item_id: 1, qty: 59 }]), { type: 'changeQty', itemId: 1, delta: 5 });
    expect(qtyOf(s.cart, 1)).toBe(60);
    const same = kioskReducer(s, { type: 'changeQty', itemId: 99, delta: -1 });
    expect(same).toBe(s);
  });

  it('removes a line and undo puts it back in its place', () => {
    const start = withCart([{ item_id: 1, qty: 1 }, { item_id: 2, qty: 3 }, { item_id: 3, qty: 1 }]);
    const removed = kioskReducer(start, { type: 'changeQty', itemId: 2, delta: -3 });
    expect(removed.cart.map((l) => l.item_id)).toEqual([1, 3]);
    expect(removed.lastRemoved).toEqual({ line: { item_id: 2, qty: 3 }, index: 1 });
    const undone = kioskReducer(removed, { type: 'undoRemove' });
    expect(undone.cart).toEqual(start.cart);
    expect(undone.lastRemoved).toBeNull();
    expect(kioskReducer(undone, { type: 'undoRemove' })).toBe(undone);
  });

  it('replaces the cart with a tray, or adds the tray on top', () => {
    const start = withCart([{ item_id: 1, qty: 1 }, { item_id: 2, qty: 1 }]);
    const tray = [{ item_id: 2, qty: 2 }, { item_id: 9, qty: 1 }];
    const replaced = kioskReducer(start, { type: 'applyTray', lines: tray, mode: 'replace', planId: 42 });
    expect(replaced.cart).toEqual(tray);
    expect(replaced.cart).not.toBe(tray);
    expect(replaced.planId).toBe(42);
    const added = kioskReducer(start, { type: 'applyTray', lines: tray, mode: 'add', planId: 42 });
    expect(added.cart).toEqual([{ item_id: 1, qty: 1 }, { item_id: 2, qty: 3 }, { item_id: 9, qty: 1 }]);
  });

  it('clears the cart when an order is placed and on reset', () => {
    const s = kioskReducer(withCart([{ item_id: 1, qty: 1 }]), { type: 'orderPlaced', order: { token: 'D-01' } as never });
    expect(s.cart).toEqual([]);
    expect(s.lastOrder?.token).toBe('D-01');
    expect(kioskReducer(s, { type: 'reset' })).toEqual(initialKioskState);
  });
});

describe('kioskReducer planner answers', () => {
  it('keeps vegetarians within people', () => {
    let s = kioskReducer({ ...initialKioskState, veg: 4, people: 4 }, { type: 'setPeople', people: 2 });
    expect(s.veg).toBe(2);
    s = kioskReducer(s, { type: 'setVeg', veg: 9 });
    expect(s.veg).toBe(2);
    s = kioskReducer(s, { type: 'setPeople', people: 0 });
    expect(s.people).toBe(1);
  });

  it('clamps budget and calorie cap like the prototype', () => {
    expect(kioskReducer(initialKioskState, { type: 'setBudget', budget: 999999 }).budget).toBe(200000);
    expect(kioskReducer(initialKioskState, { type: 'setKcal', kcalCap: 100 }).kcalCap).toBe(300);
    expect(kioskReducer(initialKioskState, { type: 'setKcal', kcalCap: 5000 }).kcalCap).toBe(2000);
  });

  it('spice is a toggle between love / avoid / none', () => {
    let s = kioskReducer(initialKioskState, { type: 'toggleSpice', spice: 'love' });
    expect(s.spice).toBe('love');
    s = kioskReducer(s, { type: 'toggleSpice', spice: 'avoid' });
    expect(s.spice).toBe('avoid');
    s = kioskReducer(s, { type: 'toggleSpice', spice: 'avoid' });
    expect(s.spice).toBeNull();
  });

  it('applies parsed inputs from the server and marks the budget as set', () => {
    const s = kioskReducer(initialKioskState, { type: 'applyInputs', inputs: { budget: 25000, people: 15, vegetarians: 4, goal: 'protein', kcal_cap: null, spice: 'love' } });
    expect(s).toMatchObject({ budget: 25000, people: 15, veg: 4, goal: 'protein', kcalCap: 700, spice: 'love', budgetSet: true });
  });

  it('keeps at most 20 trail entries', () => {
    let s = initialKioskState;
    for (let i = 0; i < 25; i++) s = kioskReducer(s, { type: 'pushTrail', from: i % 2 ? 'menu' : 'trays' });
    expect(s.trail).toHaveLength(20);
    expect(kioskReducer(s, { type: 'popTrail' }).trail).toHaveLength(19);
    expect(kioskReducer(s, { type: 'clearTrail' }).trail).toHaveLength(0);
  });
});
