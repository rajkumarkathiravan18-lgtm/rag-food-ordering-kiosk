import { useRef } from 'react';
import { useKiosk } from '../../context/KioskContext';
import { useFocusOnMount } from '../../hooks/useFocusOnMount';
import { useKioskNav } from '../../hooks/useKioskNav';
import { rs } from '../../lib/utils';
import type { OrderType } from '../../types';

const TYPES: [OrderType, string][] = [['dine_in', 'Dine in'], ['takeaway', 'Takeaway']];

export function HomePage() {
  const { config, state, dispatch } = useKiosk();
  const { go } = useKioskNav();
  const h = useRef<HTMLHeadingElement>(null);
  useFocusOnMount(h);

  return (
    <section className="view" aria-labelledby="hH">
      <div className="home-hero">
        <span className="eyebrow">Welcome to {config.store.name}</span>
        <h1 id="hH" ref={h} tabIndex={-1}>Hungry? <em>Let&apos;s build your perfect tray.</em></h1>
        <p className="lede">Tell us who&apos;s eating and we&apos;ll put together trays everyone will love, with veg, protein and portions sorted. Three quick taps, and every rupee well spent.</p>
      </div>
      <div>
        <span className="eyebrow" id="typeLbl">Eating here or taking away?</span>
        <div className="seg mt-2" role="radiogroup" aria-labelledby="typeLbl">
          {TYPES.map(([t, label]) => (
            <button key={t} type="button" role="radio" aria-checked={state.orderType === t} onClick={() => dispatch({ type: 'setOrderType', orderType: t })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="paths">
        <button type="button" className="path main" onClick={() => { dispatch({ type: 'setStep', step: 1 }); go('plan'); }}>
          <span className="eyebrow">Recommended · AI assisted</span>
          <h2>Plan my meal</h2>
          <p>Who&apos;s eating, what you&apos;d like to spend, any food goal. We build 3 trays in seconds.</p>
          <div className="steps-mini" aria-hidden="true"><span>1 Spend</span><span>2 People</span><span>3 Goal</span></div>
          <span className="go">Start <span aria-hidden="true">→</span></span>
        </button>
        <button type="button" className="path" onClick={() => go('menu')}>
          <span className="eyebrow">I know what I want</span>
          <h2>Browse the menu</h2>
          <p>{"Search by name or just ask, like 'spicy veg under ₹200'."}</p>
          <span className="go">Open menu <span aria-hidden="true">→</span></span>
        </button>
      </div>
      {config.offers.length > 0 && (
        <div>
          <span className="eyebrow">Today&apos;s offers, applied automatically</span>
          <div className="offers mt-2">
            {config.offers.map((o) => (
              <div className="offer" key={o.id}><b>{rs(o.min_total)}+</b><span>{o.title}</span></div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
