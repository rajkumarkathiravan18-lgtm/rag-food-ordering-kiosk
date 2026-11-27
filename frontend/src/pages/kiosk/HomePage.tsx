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

  const openQuestions = () => { dispatch({ type: 'setStep', step: 1 }); go('plan'); };
  // Looks like a search box, works as a button: opens the planner with the "just tell us" box ready to type in.
  const openTyping = () => { dispatch({ type: 'setStep', step: 1 }); go('plan', undefined, { focusText: true }); };

  return (
    <section className="view" aria-labelledby="hH">
      <div className="home-hero">
        <span className="eyebrow">Welcome to {config.store.name}</span>
        <h1 id="hH" ref={h} tabIndex={-1}>Hungry? <em>Let&apos;s build your perfect tray.</em></h1>
        <p className="lede">Just say who&apos;s eating and what you&apos;d like to spend. We&apos;ll build trays everyone will love, veg or non-veg, light or filling.</p>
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
        <div className="path main">
          <span className="eyebrow">Recommended · AI assisted</span>
          <h2>Plan my meal</h2>
          <p>Say who&apos;s eating, what you&apos;d like to spend and any food goal. We build 3 trays in seconds.</p>
          <button type="button" className="homeask" onClick={openTyping} aria-label="Describe your meal. Opens the planner to type it.">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <span className="ph">e.g. ₹1200, 4 of us, one is veg</span>
            <span className="arrow" aria-hidden="true">→</span>
          </button>
          <button type="button" className="go" onClick={openQuestions}>Or answer 3 quick questions <span aria-hidden="true">→</span></button>
        </div>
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
