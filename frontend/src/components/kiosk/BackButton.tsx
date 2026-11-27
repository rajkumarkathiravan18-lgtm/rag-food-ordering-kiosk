import { useKioskNav } from '../../hooks/useKioskNav';

/** "← Back to …" — names the screen it returns to and follows the customer's trail. */
export function BackButton() {
  const { goBack, backLabel } = useKioskNav();
  return (
    <button type="button" className="back" onClick={goBack} aria-label={backLabel}>
      ← {backLabel}
    </button>
  );
}
