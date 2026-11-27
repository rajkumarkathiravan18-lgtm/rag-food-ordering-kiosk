import { useKiosk } from '../../context/KioskContext';
import { useCartQuote } from '../../hooks/useCartQuote';
import { useKioskNav } from '../../hooks/useKioskNav';
import { plural, rs } from '../../lib/utils';

export function CartBar() {
  const { state } = useKiosk();
  const { current, go } = useKioskNav();
  const { totals, count } = useCartQuote();
  const visible = count > 0 && ['trays', 'menu', 'home', 'plan'].includes(current);
  const over = totals.total > state.budget;
  const sub = state.budgetSet
    ? over ? `${rs(totals.total - state.budget)} over your budget` : `${rs(state.budget - totals.total)} left of your budget`
    : 'Incl. GST';
  return (
    <div className="cartbar" hidden={!visible} data-testid="cartbar">
      <div className="wrap">
        <div className="info">
          <b className="num">{`${count} ${plural(count, 'item')} · ${rs(totals.total)}`}</b>
          <span>{sub}</span>
        </div>
        <button type="button" className="btn" onClick={() => go('review')}>Review order →</button>
      </div>
    </div>
  );
}
