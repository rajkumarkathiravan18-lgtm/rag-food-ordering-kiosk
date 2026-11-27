import { act, render, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IdleWatcher } from '../components/kiosk/IdleWatcher';
import { KioskProvider } from '../context/KioskContext';
import { BoardPage } from '../pages/kiosk/BoardPage';
import { boardService, kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { currentPath, LocationProbe, renderKiosk, withProviders } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

afterEach(() => { vi.useRealTimers(); });

describe('kiosk extras', () => {
  it('counter board shows preparing and ready tokens', async () => {
    vi.mocked(boardService.get).mockResolvedValue({ preparing: ['D-07', 'T-08'], ready: ['D-05'] });
    render(withProviders(<Routes><Route path="/k/:slug/board" element={<BoardPage />} /></Routes>, { route: '/k/demo/board' }));
    expect(await screen.findByText('T-08')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Ready to collect' })).toHaveTextContent('D-05');
    expect(boardService.get).toHaveBeenCalledWith('demo');
  });

  it('done screen loads the order by token after a reload, then resets after 45 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(kioskService.order).mockResolvedValue(fixtures.order);
    renderKiosk('/k/demo/done/D-07');
    expect(await screen.findByTestId('token')).toHaveTextContent('D-07');
    expect(kioskService.order).toHaveBeenCalledWith('D-07');
    await act(async () => { await vi.advanceTimersByTimeAsync(46_000); });
    expect(currentPath()).toBe('/k/demo');
  });

  it('idle watcher asks "Still ordering?" and clears the order when nobody answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const config = { ...fixtures.config, store: { ...fixtures.config.store, idle_reset_seconds: 30 } };
    render(withProviders(
      <Routes>
        <Route path="/k/:slug/*" element={<KioskProvider slug="demo" config={config}><IdleWatcher /><LocationProbe /></KioskProvider>} />
      </Routes>,
      { route: '/k/demo/menu' },
    ));
    await act(async () => { await vi.advanceTimersByTimeAsync(36_000); });
    expect(screen.getByRole('dialog', { name: 'Still ordering?' })).toHaveTextContent(/next customer in \d+ seconds/);
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(currentPath()).toBe('/k/demo');
  });
});
