import { useKiosk } from '../../context/KioskContext';
import { giftLabel } from '../../lib/kiosk';
import { cn, plural, rs } from '../../lib/utils';
import type { Goal, QuoteLine, Tray } from '../../types';

interface Props {
  tray: Tray;
  recommended: boolean;
  budget: number;
  goal: Goal;
  kcalCap: number;
  onChoose: () => void;
}

function Check({ ok, children }: { ok: boolean | null; children: string }) {
  return <span className={cn('check', ok === true && 'ok', ok === false && 'bad')}>{children}</span>;
}

function Line({ l }: { l: QuoteLine }) {
  return (
    <li>
      <span>{`${l.qty} × ${l.name}`}</span>
      <span className="num">{rs(l.line_total)}</span>
    </li>
  );
}

export function TrayCard({ tray, recommended, budget, goal, kcalCap, onChoose }: Props) {
  const { config, itemsById } = useKiosk();
  const { quote: q, coverage: c } = tray;
  const P = c.people;
  const V = c.vegetarians;
  const drinks = Math.floor(c.drinks);
  const kp = Math.round(q.kcal_per_person);
  const pp = Math.round(q.protein_per_person);
  const left = q.budget_left ?? budget - q.total;
  const entries = [...q.lines].sort((a, b) => b.line_total - a.line_total);
  const extra = entries.length - 4;

  return (
    <article className={cn('card tray', recommended && 'rec')} aria-label={tray.title}>
      {recommended && <span className="ribbon">Recommended for you</span>}
      <div className="grid gap-1.5">
        <span className="eyebrow">{tray.badge}</span>
        <h3>{tray.title}</h3>
        {tray.pitch && <p className="pitch">{tray.pitch}</p>}
      </div>
      <div className="facts">
        <div className="fact"><span>Total</span><b className="num">{rs(q.total)}</b></div>
        <div className="fact"><span>Per person</span><b className="num">{rs(q.per_person)}</b></div>
        <div className="fact"><span>Stays in budget</span><b className="num">{rs(left)}</b></div>
        <div className="fact"><span>You save</span><b className={cn('num', q.saved > 0 && 'good')}>{q.saved > 0 ? rs(q.saved) : '—'}</b></div>
      </div>
      <div className="checks">
        {V > 0 && <Check ok={c.veg_ok}>{`Veg mains for ${V}`}</Check>}
        {P > V && <Check ok={c.nonveg_ok}>{`Non-veg for ${P - V}`}</Check>}
        <Check ok={c.drinks_ok}>{`${drinks} ${plural(drinks, 'drink')}`}</Check>
        <Check ok={goal === 'calorie' ? kp <= kcalCap : null}>{`≈ ${kp} kcal each`}</Check>
        <Check ok={goal === 'protein' ? pp >= 35 : null}>{`${pp} g protein each`}</Check>
      </div>
      <ul className="items">
        {entries.slice(0, 4).map((l) => <Line key={l.item_id} l={l} />)}
        {q.gifts.map((g) => (
          <li className="gift" key={`g${g.offer_id}`}>
            <span>{'Free: ' + giftLabel(g, config, itemsById)}</span><span>₹0</span>
          </li>
        ))}
      </ul>
      {extra > 0 && (
        <details className="more">
          <summary>{`${extra} more ${plural(extra, 'item')}`}</summary>
          <ul className="items">{entries.slice(4).map((l) => <Line key={l.item_id} l={l} />)}</ul>
        </details>
      )}
      <button type="button" className={cn('btn btn-block', recommended && 'primary')} onClick={onChoose}>Choose this tray</button>
    </article>
  );
}
