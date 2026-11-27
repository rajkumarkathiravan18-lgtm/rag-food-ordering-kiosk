import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useKiosk } from '../../context/KioskContext';
import { useResetKiosk } from '../../hooks/useCartActions';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { rs } from '../../lib/utils';
import { kioskService } from '../../services/kiosk';

const RESET_SECONDS = 45;

export function DonePage() {
  const { token = '' } = useParams();
  const { slug, state } = useKiosk();
  const reset = useResetKiosk();
  const h = useRef<HTMLHeadingElement>(null);
  const [left, setLeft] = useState(RESET_SECONDS);
  const local = state.lastOrder?.token === token ? state.lastOrder : null;

  const q = useQuery({
    queryKey: ['kiosk', slug, 'order', token],
    queryFn: () => kioskService.order(token),
    enabled: !local && !!token,
    retry: false,
  });
  const o = local ?? q.data ?? null;
  useFocusOnMount(h, !!o);

  useEffect(() => {
    const it = window.setInterval(() => setLeft((s) => s - 1), 1000);
    return () => window.clearInterval(it);
  }, []);
  useEffect(() => {
    if (left <= 0) reset();
  }, [left, reset]);

  if (!o) {
    if (q.isError || !token) return <Navigate to={`/k/${slug}`} replace />;
    return <p className="loading-msg" aria-busy="true"><span className="dots"><i /><i /><i /></span>Loading your order…</p>;
  }

  const items = o.items.filter((i) => !i.is_free_gift).reduce((a, i) => a + i.qty, 0);
  const step1 = o.payment_method === 'counter'
    ? `Pay ${rs(o.total)} at the counter. Show token ${o.token}.`
    : o.payment_method === 'upi' ? 'Payment received by UPI. Nothing more to pay.' : 'Card payment received. Nothing more to pay.';
  const step3 = o.order_type === 'dine_in'
    ? 'Collect your tray when your token shows, and find a table.'
    : 'Collect your packed bag at the takeaway counter.';

  return (
    <section className="view" aria-labelledby="dH">
      <div className="done">
        <span className="eyebrow">Order placed · thank you</span>
        <h1 id="dH" ref={h} tabIndex={-1}>Your token number</h1>
        <div className="token num" data-testid="token">{o.token}</div>
        <p className="lede">{`${items} items · ${rs(o.total)}${o.saved > 0 ? ` · you saved ${rs(o.saved)}` : ''} · ${o.points_earned} Crunch Points earned`}</p>
        <ol className="next">
          <li className="card"><b>1</b><span>{step1}</span></li>
          <li className="card"><b>2</b><span>{`Watch the screen above the counter. Ready in about ${o.eta_minutes} minutes.`}</span></li>
          <li className="card"><b>3</b><span>{step3}</span></li>
        </ol>
        <button type="button" className="btn primary" onClick={reset}>Start a new order</button>
        <p className="hint">{`This screen resets for the next customer in ${Math.max(0, left)}s.`}</p>
      </div>
    </section>
  );
}
