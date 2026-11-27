import { useState } from 'react';
import { useKiosk } from '../../context/KioskContext';
import { useCartQuote } from '../../hooks/useCartQuote';
import { useResetKiosk } from '../../hooks/useCartActions';
import { useKioskNav } from '../../hooks/useKioskNav';
import { rs } from '../../lib/utils';
import { Modal } from './Modal';
import { Track } from './Track';

export function KioskHeader() {
  const { config, state, dispatch, showToast, largeText, toggleLargeText } = useKiosk();
  const { go, current } = useKioskNav();
  const { totals, count } = useCartQuote();
  const reset = useResetKiosk();
  const [confirm, setConfirm] = useState(false);

  const over = totals.total > state.budget;
  const showMeter = state.budgetSet && current !== 'done';

  const toggleType = () => {
    const next = state.orderType === 'dine_in' ? 'takeaway' : 'dine_in';
    dispatch({ type: 'setOrderType', orderType: next });
    showToast(next === 'dine_in' ? 'Changed to dine in.' : 'Changed to takeaway.');
  };

  const startOver = () => {
    if (!count && !state.budgetSet) { reset(); return; }
    setConfirm(true);
  };

  return (
    <header className="bar">
      <div className="wrap">
        <button type="button" className="logo" aria-label={`${config.store.name}, go to start`} onClick={() => go('home')}>
          <i aria-hidden="true" />
          {config.store.name}
        </button>
        {showMeter && (
          <div className="bar-meter" data-testid="budget-meter">
            <div className="t">
              <span>{over ? `${rs(totals.total - state.budget)} over budget` : `${rs(state.budget - totals.total)} left`}</span>
              <span className="num">of {rs(state.budget)}</span>
            </div>
            <Track value={totals.total} max={state.budget} over={over} />
          </div>
        )}
        <div className="bar-actions">
          <button type="button" className="bar-btn" aria-label="Change dine in or takeaway" onClick={toggleType}>
            {state.orderType === 'dine_in' ? 'Dine in' : 'Takeaway'}
          </button>
          <button type="button" className="bar-btn" aria-pressed={largeText} aria-label="Larger text" onClick={toggleLargeText}>Aa</button>
          <button type="button" className="bar-btn" onClick={startOver}>Start over</button>
        </div>
      </div>
      {confirm && (
        <Modal
          title="Start over?"
          body="This clears your order and answers so the next person can begin."
          onClose={() => setConfirm(false)}
          actions={[
            { label: 'Keep my order', variant: 'ghost', onClick: () => setConfirm(false) },
            { label: 'Start over', variant: 'primary', onClick: () => { setConfirm(false); reset(); } },
          ]}
        />
      )}
    </header>
  );
}
