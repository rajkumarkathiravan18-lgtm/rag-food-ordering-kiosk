import { useQuery } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { CartBar } from '../../components/kiosk/CartBar';
import { IdleWatcher } from '../../components/kiosk/IdleWatcher';
import { KioskHeader } from '../../components/kiosk/KioskHeader';
import { PageTransition } from '../../components/kiosk/PageTransition';
import { Toast } from '../../components/kiosk/Toast';
import { KioskProvider, useKiosk } from '../../context/KioskContext';
import { viewFromPath } from '../../hooks/useKioskNav';
import { errorInfo, kioskKeyStorageKey, safeGet, safeRemove, safeSet, setKioskKey, setKioskKeyRejectedHandler } from '../../services/api';
import { kioskService } from '../../services/kiosk';
import { DonePage } from './DonePage';
import { HomePage } from './HomePage';
import { KioskSetupPage } from './KioskSetupPage';
import { MenuPage } from './MenuPage';
import { PlanPage } from './PlanPage';
import { ReviewPage } from './ReviewPage';
import { TraysPage } from './TraysPage';

const REJECTED = 'This kiosk key was not accepted. It may have been switched off or replaced. Ask the store owner for a new key.';

export function KioskShell() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [key, setKey] = useState<string | null>(() => {
    const fromUrl = params.get('key');
    if (fromUrl) {
      safeSet(kioskKeyStorageKey(slug), fromUrl);
      return fromUrl;
    }
    return safeGet(kioskKeyStorageKey(slug));
  });
  const [rejected, setRejected] = useState<string | null>(null);

  // ?key= is accepted once, then stripped from the address bar.
  useEffect(() => {
    if (params.has('key')) {
      const next = new URLSearchParams(params);
      next.delete('key');
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  useLayoutEffect(() => {
    setKioskKey(key);
    setKioskKeyRejectedHandler(() => {
      safeRemove(kioskKeyStorageKey(slug));
      setKey(null);
      setRejected(REJECTED);
    });
    return () => setKioskKeyRejectedHandler(null);
  }, [key, slug]);

  const configQ = useQuery({
    queryKey: ['kiosk', slug, 'config', key],
    queryFn: kioskService.config,
    enabled: !!key,
    staleTime: 5 * 60_000,
    retry: (count, err) => errorInfo(err).status !== 401 && count < 2,
  });

  if (!key) {
    return (
      <KioskSetupPage
        slug={slug}
        error={rejected}
        onSave={(k) => { safeSet(kioskKeyStorageKey(slug), k); setRejected(null); setKey(k); }}
      />
    );
  }

  if (configQ.isPending) {
    return (
      <div className="kiosk-root grid min-h-screen place-items-center" aria-busy="true">
        <p className="loading-msg"><span className="dots"><i /><i /><i /></span>Getting the menu ready…</p>
      </div>
    );
  }

  if (configQ.isError) {
    return (
      <div className="kiosk-root grid min-h-screen place-items-center p-4">
        <div className="card empty max-w-md">
          <b>We couldn’t load the menu</b>
          <span>{errorInfo(configQ.error).detail}</span>
          <button type="button" className="btn primary" onClick={() => configQ.refetch()}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <KioskProvider slug={slug} config={configQ.data}>
      <KioskLayout />
    </KioskProvider>
  );
}

function KioskLayout() {
  const location = useLocation();
  const { dispatch, liveMessage, slug } = useKiosk();
  const view = viewFromPath(location.pathname);

  useEffect(() => {
    if (view === 'home' || view === 'done') dispatch({ type: 'clearTrail' });
    window.scrollTo(0, 0);
  }, [view, dispatch]);

  return (
    <div className="kiosk-root min-h-screen">
      <KioskHeader />
      <main className="wrap kiosk-main">
        <AnimatePresence mode="wait" initial={false}>
          <PageTransition key={view}>
            <Routes location={location}>
              <Route index element={<HomePage />} />
              <Route path="plan" element={<PlanPage />} />
              <Route path="trays" element={<TraysPage />} />
              <Route path="menu" element={<MenuPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="done/:token" element={<DonePage />} />
              <Route path="*" element={<Navigate to={`/k/${slug}`} replace />} />
            </Routes>
          </PageTransition>
        </AnimatePresence>
      </main>
      <CartBar />
      <Toast />
      <div className="sr" aria-live="polite">{liveMessage}</div>
      <IdleWatcher />
    </div>
  );
}
