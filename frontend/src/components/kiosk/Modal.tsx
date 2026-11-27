import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

export interface ModalAction { label: string; variant?: 'ghost' | 'primary'; onClick: () => void; }

interface ModalProps {
  title: string;
  body?: string;
  children?: ReactNode;
  actions?: ModalAction[];
  footer?: ReactNode;
  sheet?: boolean;
  onClose: () => void;
}

const FOCUSABLE = 'button:not([disabled]),input,textarea,select,a[href],[tabindex]:not([tabindex="-1"])';

/** Prototype modal(): focus goes to the last action, Esc/scrim close, Tab is trapped, focus is restored. */
export function Modal({ title, body, children, actions = [], footer, sheet, onClose }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const lastFocus = document.activeElement as HTMLElement | null;
    const m = ref.current;
    const first =
      m?.querySelector<HTMLElement>('.acts .btn:last-child') ??
      m?.querySelector<HTMLElement>('[data-modal-footer] button') ??
      m?.querySelector<HTMLElement>('button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !m) return;
      const f = [...m.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!f.length) return;
      const a = f[0];
      const z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    };
  }, []);

  return createPortal(
    <div
      className={cn('scrim', sheet && 'sheet')}
      data-testid="scrim"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div ref={ref} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {body && <p className="lede">{body}</p>}
        {children}
        {actions.length > 0 && (
          <div className="acts">
            {actions.map((a) => (
              <button key={a.label} type="button" className={cn('btn', a.variant)} onClick={a.onClick}>{a.label}</button>
            ))}
          </div>
        )}
        {footer && <div data-modal-footer className="grid">{footer}</div>}
        {sheet && <button type="button" className="btn link" onClick={onClose}>Close</button>}
      </div>
    </div>,
    document.body,
  );
}
