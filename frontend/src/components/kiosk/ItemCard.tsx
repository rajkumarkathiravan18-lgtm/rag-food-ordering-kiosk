import { rs } from '../../lib/utils';
import type { MenuItemOut } from '../../types';
import { ItemArt, VegMark } from './ItemArt';

interface Props {
  item: MenuItemOut;
  qty: number;
  overBy: number | null;
  onOpen: () => void;
  onChange: (delta: number) => void;
  /** One-line reason from the menu search, shown under the name. */
  reason?: string;
}

export function ItemCard({ item: m, qty, overBy, onOpen, onChange, reason }: Props) {
  return (
    <article className="card item">
      <button type="button" className="open" aria-label={`${m.name}, ${rs(m.price)}. Details`} onClick={onOpen}>
        <ItemArt item={m} />
        <div className="iname"><VegMark veg={m.is_veg} /><span>{m.name}</span></div>
        {reason && <p className="reason">{reason}</p>}
        <p className="desc">{m.description}</p>
        <span className="nutri">{`${m.kcal} kcal · ${m.protein_g} g protein`}</span>
      </button>
      <div className="price-row">
        <span className="price num">{rs(m.price)}{m.mrp ? <span className="mrp">{rs(m.mrp)}</span> : null}</span>
        {qty === 0 ? (
          <button type="button" className="add" aria-label={`Add ${m.name}`} onClick={() => onChange(1)}>Add</button>
        ) : (
          <div className="mini">
            <button type="button" aria-label={`Remove one ${m.name}`} onClick={() => onChange(-1)}>−</button>
            <output>{qty}</output>
            <button type="button" aria-label={`Add one more ${m.name}`} onClick={() => onChange(1)}>+</button>
          </div>
        )}
      </div>
      {overBy !== null && <span className="over-note">{`Goes ${rs(overBy)} over your budget`}</span>}
    </article>
  );
}
