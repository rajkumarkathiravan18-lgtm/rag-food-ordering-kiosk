import { useEffect, type RefObject } from 'react';

/** Moves focus to a screen's heading when it opens (prototype show()). */
export function useFocusOnMount(ref: RefObject<HTMLElement>, enabled = true): void {
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [ref, enabled]);
}
