import { useEffect, useRef, useState } from 'react';
import { useKiosk } from '../../context/KioskContext';
import { useResetKiosk } from '../../hooks/useCartActions';
import { useKioskNav } from '../../hooks/useKioskNav';
import { Modal } from './Modal';

/** Prototype idle check: after idle_reset_seconds without input, ask "Still ordering?" with a 30 s countdown. */
export function IdleWatcher() {
  const { config } = useKiosk();
  const { current } = useKioskNav();
  const reset = useResetKiosk();
  const lastAct = useRef(Date.now());
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(30);
  const idleMs = Math.max(30, config.store.idle_reset_seconds || 150) * 1000;
  const viewRef = useRef(current);
  viewRef.current = current;

  useEffect(() => {
    const mark = () => { lastAct.current = Date.now(); };
    const evs: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll'];
    evs.forEach((ev) => window.addEventListener(ev, mark, { passive: true }));
    return () => evs.forEach((ev) => window.removeEventListener(ev, mark));
  }, []);

  useEffect(() => {
    const it = window.setInterval(() => {
      if (open || viewRef.current === 'home' || viewRef.current === 'done' || document.querySelector('.scrim')) return;
      if (Date.now() - lastAct.current < idleMs) return;
      setLeft(30);
      setOpen(true);
    }, 5000);
    return () => window.clearInterval(it);
  }, [idleMs, open]);

  useEffect(() => {
    if (!open) return;
    const it = window.setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          window.clearInterval(it);
          setOpen(false);
          reset();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(it);
  }, [open, reset]);

  if (!open) return null;
  const stay = () => { lastAct.current = Date.now(); setOpen(false); };
  return (
    <Modal
      title="Still ordering?"
      onClose={stay}
      actions={[
        { label: 'Start over', variant: 'ghost', onClick: () => { setOpen(false); reset(); } },
        { label: "Yes, I'm here", variant: 'primary', onClick: stay },
      ]}
    >
      <p className="lede">{`We'll clear this order for the next customer in ${left} seconds.`}</p>
    </Modal>
  );
}
