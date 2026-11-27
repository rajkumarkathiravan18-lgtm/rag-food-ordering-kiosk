import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { BackButton } from '../../components/kiosk/BackButton';
import { VegMark } from '../../components/kiosk/ItemArt';
import { Track } from '../../components/kiosk/Track';
import { useKiosk } from '../../context/KioskContext';
import { useCartActions } from '../../hooks/useCartActions';
import { useCartQuote } from '../../hooks/useCartQuote';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useKioskNav } from '../../hooks/useKioskNav';
import { giftLabel, nextOfferGift } from '../../lib/kiosk';
import { rs } from '../../lib/utils';
import { errorInfo } from '../../services/api';
import { kioskService } from '../../services/kiosk';
import type { OrderIn, OrderType, PaymentMethod } from '../../types';

const PAYS: [PaymentMethod, string, string][] = [
  ['upi', 'UPI', 'Scan a QR on the next screen'],
  ['card', 'Card', 'Tap or insert below the screen'],
  ['counter', 'Pay at counter', 'Cash or card with your token'],
];
const TYPES: [OrderType, string][] = [['dine_in', 'Dine in'], ['takeaway', 'Takeaway']];

export function ReviewPage() {
  const { slug, config, itemsById, state, dispatch, showToast, announce } = useKiosk();
  const { go } = useKioskNav();
  const { change } = useCartActions();
  const { quote, totals } = useCartQuote();
  const qc = useQueryClient();
  const h = useRef<HTMLHeadingElement>(null);
  useFocusOnMount(h);

  const place = useMutation({
    mutationFn: (body: OrderIn) => kioskService.placeOrder(body),
    onSuccess: (order) => {
      dispatch({ type: 'orderPlaced', order });
      announce(`Order placed. Your token is ${order.token}.`);
      go('done', order.token);
    },
    onError: (err) => {
      const info = errorInfo(err);
      if (info.code === 'ITEM_UNAVAILABLE') {
        void qc.invalidateQueries({ queryKey: ['kiosk', slug, 'config'] });
        showToast('Sorry, something in your order just sold out. Please check your order.');
      } else {
        showToast(`We couldn't place your order. ${info.detail}`);
      }
    },
  });

  const header = (
    <>
      <BackButton />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 id="rH" ref={h} tabIndex={-1} className="h-page">Review your order</h1>
        <button type="button" className="btn ghost" onClick={() => go('menu')}>+ Add more items</button>
      </div>
    </>
  );

  if (!state.cart.length) {
    return (
      <section className="view" aria-labelledby="rH">
        {header}
        <div className="review">
          <div className="empty card">
            <b>Your order is empty</b>
            <span>Let us plan a tray for your budget, or pick items yourself.</span>
            <div className="chips">
              <button type="button" className="btn primary" onClick={() => { dispatch({ type: 'setStep', step: 1 }); go('plan'); }}>Plan my meal</button>
              <button type="button" className="btn ghost" onClick={() => go('menu')}>Browse menu</button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const P = state.people;
  const next = quote?.next_offer ?? null;
  const suggested = next?.suggested_item_id != null ? itemsById.get(next.suggested_item_id) : undefined;
  const kcalPP = quote ? quote.kcal_per_person : 0;
  const proteinPP = quote ? quote.protein_per_person : 0;
  const perPerson = totals.total / P;
  const points = quote?.points ?? Math.floor(totals.total * config.store.points_per_rupee);
  const gstPct = Math.round(config.store.gst_rate * 1000) / 10;
  const over = state.budgetSet && totals.total > state.budget;

  const submit = () => {
    if (place.isPending) return;
    place.mutate({
      lines: state.cart,
      order_type: state.orderType,
      payment_method: state.pay,
      people: P,
      budget: state.budgetSet ? state.budget : undefined,
      goal: state.budgetSet ? state.goal : undefined,
      plan_id: state.planId ?? undefined,
    });
  };

  return (
    <section className="view" aria-labelledby="rH">
      {header}
      <div className="review">
        <div className="card lines">
          {state.cart.map(({ item_id: id, qty }) => {
            const m = itemsById.get(id);
            if (!m) return null;
            return (
              <div className="line" key={id}>
                <div className="nm">
                  <div className="iname"><VegMark veg={m.is_veg} /><span>{m.name}</span></div>
                  <small>{`${rs(m.price)} each · ${m.kcal} kcal`}</small>
                </div>
                <div className="rq">
                  <button type="button" aria-label={qty === 1 ? `Remove ${m.name}` : `One less ${m.name}`} onClick={() => change(id, -1)}>{qty === 1 ? '×' : '−'}</button>
                  <output>{qty}</output>
                  <button type="button" aria-label={`One more ${m.name}`} onClick={() => change(id, 1)}>+</button>
                </div>
                <span className="tot">{rs(m.price * qty)}</span>
              </div>
            );
          })}
          {quote?.gifts.map((g) => (
            <div className="line" key={`gift-${g.offer_id}`}>
              <div className="nm">
                <b className="gift">{'Free: ' + giftLabel(g, config, itemsById)}</b>
                <small>Today&apos;s offer, added automatically</small>
              </div>
              <span />
              <span className="tot gift">₹0</span>
            </div>
          ))}
        </div>

        <div className="side">
          {next && (
            <div className="card box" data-testid="next-offer">
              <h3>{`Add ${rs(next.gap)} more for ${nextOfferGift(next, config, itemsById, P)}`}</h3>
              <div className="prog"><Track tone="leaf" value={totals.total} max={next.min_total} label="Progress to the next offer" /></div>
              {suggested && (
                <button type="button" className="btn ghost btn-block" onClick={() => change(suggested.id, 1)}>
                  {`+ Add ${suggested.name} · ${rs(suggested.price)}`}
                </button>
              )}
            </div>
          )}

          <div className="card box">
            <h3>Per person</h3>
            <div className="ntable">
              <div><b>{Math.round(kcalPP)}</b><span>kcal</span></div>
              <div><b>{`${Math.round(proteinPP)} g`}</b><span>protein</span></div>
              <div><b>{rs(perPerson)}</b><span>cost</span></div>
            </div>
            {state.goal === 'calorie' && state.budgetSet && kcalPP > state.kcalCap && (
              <p className="warn">{`This is above your ${state.kcalCap} kcal limit per person.`}</p>
            )}
            {state.goal === 'protein' && state.budgetSet && proteinPP < 35 && (
              <p className="hint">Tip: add a Protein Lassi or Grilled Chicken for more protein.</p>
            )}
          </div>

          <div className="card box">
            <h3>How will you pay?</h3>
            <div className="pay" role="radiogroup" aria-label="Payment method">
              {PAYS.map(([k, l, s]) => (
                <button key={k} type="button" role="radio" aria-checked={state.pay === k} onClick={() => dispatch({ type: 'setPay', pay: k })}>
                  <span><b>{l}</b><small>{s}</small></span>
                </button>
              ))}
            </div>
            <div className="seg" role="radiogroup" aria-label="Order type">
              {TYPES.map(([k, l]) => (
                <button key={k} type="button" role="radio" aria-checked={state.orderType === k} onClick={() => dispatch({ type: 'setOrderType', orderType: k })}>{l}</button>
              ))}
            </div>
            <div className="bill" data-testid="bill">
              <div><span>Items</span><span className="num">{rs(totals.subtotal)}</span></div>
              <div><span>{`GST ${gstPct}%`}</span><span className="num">{rs(totals.gst)}</span></div>
              {totals.saved > 0 && <div className="save"><span>Combo savings</span><span className="num">{'−' + rs(totals.saved)}</span></div>}
              <div className="grand"><span>To pay</span><span className="num">{rs(totals.total)}</span></div>
            </div>
            {over ? (
              <p className="warn">{`This is ${rs(totals.total - state.budget)} over your ${rs(state.budget)} budget. You can still order, or remove something.`}</p>
            ) : state.budgetSet ? (
              <p className="hint">{`${rs(state.budget - totals.total)} stays in your budget.`}</p>
            ) : null}
            <p className="hint">{`You'll earn ${points} Crunch Points.`}</p>
            <button type="button" className="btn primary btn-block" onClick={submit} disabled={place.isPending} aria-busy={place.isPending}>
              {state.pay === 'counter' ? `Place order · pay ${rs(totals.total)} at counter` : `Pay ${rs(totals.total)} & place order`}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
