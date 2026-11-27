import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { KioskProvider } from '../context/KioskContext';
import type { KioskState } from '../context/kioskReducer';
import { CartBar } from '../components/kiosk/CartBar';
import { Toast } from '../components/kiosk/Toast';
import { DonePage } from '../pages/kiosk/DonePage';
import { HomePage } from '../pages/kiosk/HomePage';
import { MenuPage } from '../pages/kiosk/MenuPage';
import { PlanPage } from '../pages/kiosk/PlanPage';
import { ReviewPage } from '../pages/kiosk/ReviewPage';
import { TraysPage } from '../pages/kiosk/TraysPage';
import { fixtures } from './fixtures';

export const testQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });

export function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}</div>;
}

export function withProviders(ui: ReactNode, { route = '/', client = testQueryClient() }: { route?: string; client?: QueryClient } = {}) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

/** Renders the kiosk screens (without page transitions) at a route, with optional starting state. */
export function renderKiosk(route: string, state: Partial<KioskState> = {}): ReturnType<typeof render> {
  const ui: ReactElement = (
    <Routes>
      <Route
        path="/k/:slug/*"
        element={
          <KioskProvider slug="demo" config={fixtures.config} initialState={state}>
            <Routes>
              <Route index element={<HomePage />} />
              <Route path="plan" element={<PlanPage />} />
              <Route path="trays" element={<TraysPage />} />
              <Route path="menu" element={<MenuPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="done/:token" element={<DonePage />} />
            </Routes>
            <CartBar />
            <Toast />
            <LocationProbe />
          </KioskProvider>
        }
      />
    </Routes>
  );
  return render(withProviders(ui, { route }));
}

export const currentPath = (): string => screen.getByTestId('location').textContent ?? '';

/** The kiosk toast (role=status; <output> elements also carry that role). */
export const toastEl = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('.toast');
  if (!el) throw new Error('toast not rendered');
  return el;
};
