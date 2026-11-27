import { useState } from 'react';
import { ALLERGEN_LABEL } from '../../lib/kiosk';
import { rs } from '../../lib/utils';
import type { MenuItemOut } from '../../types';
import { ItemArt, VegMark } from './ItemArt';
import { Modal } from './Modal';

interface Props { item: MenuItemOut; inCart: number; onClose: () => void; onApply: (delta: number) => void; }

/** Item details sheet with nutrition and a quantity stepper (prototype itemSheet). */
export function ItemSheet({ item: m, inCart, onClose, onApply }: Props) {
  const [q, setQ] = useState(Math.max(1, inCart || 1));
  const typeVal = m.serves ? `${m.serves}` : m.drinks ? 'drink' : m.desserts ? 'dessert' : 'side';
  const label = q === 0 ? 'Remove from order' : `${inCart ? 'Update order' : 'Add to order'} · ${rs(m.price * q)}`;
  return (
    <Modal
      title={m.name}
      sheet
      onClose={onClose}
      footer={
        <button type="button" className="btn primary btn-block" onClick={() => { onClose(); if (q - inCart) onApply(q - inCart); }}>
          {label}
        </button>
      }
    >
      <div className="modal-body">
        <ItemArt item={m} big />
        <div className="iname"><VegMark veg={m.is_veg} /><span>{m.is_veg ? 'Vegetarian' : 'Non-vegetarian'}</span></div>
        <p className="desc">{m.description}</p>
        {(m.ingredients || (m.allergens ?? []).length > 0) && (
          <div className="ingr" data-testid="ingredients">
            {m.ingredients && <p><b>Ingredients</b> {m.ingredients}</p>}
            <p className="contains">
              {(m.allergens ?? []).length ? <><b>Contains:</b> {m.allergens.map((a) => ALLERGEN_LABEL[a] ?? a).join(', ')}</> : 'No listed allergens'}
            </p>
          </div>
        )}
        <div className="ntable">
          <div><b>{m.kcal}</b><span>kcal</span></div>
          <div><b>{`${m.protein_g} g`}</b><span>protein</span></div>
          <div><b>{typeVal}</b><span>{m.serves ? 'serves' : 'type'}</span></div>
        </div>
        <div className="counter card">
          <div className="lbl"><b>Quantity</b><span>{rs(m.price) + ' each' + (m.mrp ? ` · was ${rs(m.mrp)}` : '')}</span></div>
          <div className="stepper">
            <button type="button" aria-label="Less" disabled={q <= (inCart ? 0 : 1)} onClick={() => setQ(q - 1)}>−</button>
            <output>{q}</output>
            <button type="button" aria-label="More" disabled={q >= 60} onClick={() => setQ(q + 1)}>+</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
