import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useKiosk } from '../context/KioskContext';
import { NAMES, PARENT, type View } from '../context/kioskReducer';

const VIEWS: View[] = ['home', 'plan', 'trays', 'menu', 'review', 'done'];

export function viewFromPath(pathname: string): View {
  const m = pathname.match(/^\/k\/[^/]+\/?([^/]*)/);
  const seg = (m?.[1] ?? '') as View;
  return VIEWS.includes(seg) ? seg : 'home';
}

export function viewPath(slug: string, view: View, token?: string): string {
  if (view === 'home') return `/k/${slug}`;
  if (view === 'done') return `/k/${slug}/done/${encodeURIComponent(token ?? '')}`;
  return `/k/${slug}/${view}`;
}

/** Navigation that remembers the path the customer took, so Back can name its target. */
export function useKioskNav() {
  const { slug, state, dispatch } = useKiosk();
  const navigate = useNavigate();
  const location = useLocation();
  const current = viewFromPath(location.pathname);

  const go = useCallback(
    (view: View, token?: string, navState?: { focusText?: boolean }) => {
      if (view !== current && current !== 'done') dispatch({ type: 'pushTrail', from: current });
      navigate(viewPath(slug, view, token), navState ? { state: navState } : undefined);
    },
    [current, dispatch, navigate, slug],
  );

  const backTarget: View = state.trail[state.trail.length - 1] ?? PARENT[current] ?? 'home';
  const backLabel = `Back to ${NAMES[backTarget]}`;

  const goBack = useCallback(() => {
    if (state.trail.length) dispatch({ type: 'popTrail' });
    if (backTarget === 'plan') dispatch({ type: 'setStep', step: 3 });
    navigate(viewPath(slug, backTarget));
  }, [backTarget, dispatch, navigate, slug, state.trail.length]);

  return { current, go, goBack, backTarget, backLabel, pathFor: (v: View, token?: string) => viewPath(slug, v, token) };
}
