import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KioskShell } from '../pages/kiosk/KioskShell';
import { AxiosError } from 'axios';
import { kioskApi, kioskKeyStorageKey } from '../services/api';
import type { KioskConfig } from '../types';
import { kioskService } from '../services/kiosk';
import { fixtures } from '../test/fixtures';
import { LocationProbe, withProviders } from '../test/utils';

vi.mock('../services/kiosk', () => ({
  kioskService: { plan: vi.fn(), quote: vi.fn(), choose: vi.fn(), placeOrder: vi.fn(), order: vi.fn(), config: vi.fn(), parse: vi.fn(), search: vi.fn(), searchAdded: vi.fn() },
  boardService: { get: vi.fn() },
}));

const renderShell = (route: string) =>
  render(withProviders(<><Routes><Route path="/k/:slug/*" element={<KioskShell />} /></Routes><LocationProbe /></>, { route }));

describe('KioskShell', () => {
  beforeEach(() => {
    vi.mocked(kioskService.config).mockResolvedValue(fixtures.config);
    vi.mocked(kioskService.quote).mockResolvedValue(fixtures.reviewQuote);
  });

  it('asks for a device key on first visit and stores it', async () => {
    const user = userEvent.setup();
    renderShell('/k/demo');
    expect(screen.getByRole('heading', { name: 'Set up this kiosk' })).toBeInTheDocument();
    const input = screen.getByLabelText('Device key');
    await user.type(input, 'nonsense');
    await user.click(screen.getByRole('button', { name: 'Save and start' }));
    expect(screen.getByText(/doesn’t look like a device key/)).toBeInTheDocument();
    expect(window.localStorage.getItem(kioskKeyStorageKey('demo'))).toBeNull();

    await user.clear(input);
    await user.type(input, '7.s3cr3t-key-value');
    await user.click(screen.getByRole('button', { name: 'Save and start' }));
    expect(window.localStorage.getItem(kioskKeyStorageKey('demo'))).toBe('7.s3cr3t-key-value');
    expect(await screen.findByRole('heading', { name: /Hungry\?/ })).toBeInTheDocument();
    expect(kioskService.config).toHaveBeenCalled();
  });

  it('accepts ?key= once and strips it from the URL', async () => {
    renderShell('/k/demo?key=3.abcdefghijk');
    expect(await screen.findByRole('heading', { name: /Hungry\?/ })).toBeInTheDocument();
    expect(window.localStorage.getItem(kioskKeyStorageKey('demo'))).toBe('3.abcdefghijk');
  });

  it('goes back to setup with a message when the key is rejected (401 through the real kiosk client)', async () => {
    window.localStorage.setItem(kioskKeyStorageKey('demo'), '3.revoked-key');
    let sentKey: unknown;
    vi.mocked(kioskService.config).mockImplementation(async () => {
      const res = await kioskApi.get<KioskConfig>('/kiosk/config', {
        adapter: async (config) => {
          sentKey = config.headers.get('X-Kiosk-Key');
          const response = { status: 401, statusText: 'Unauthorized', headers: {}, config, data: { detail: 'Invalid kiosk key', code: 'KIOSK_KEY_INVALID' } };
          throw new AxiosError('Unauthorized', AxiosError.ERR_BAD_REQUEST, config, null, response);
        },
      });
      return res.data;
    });
    renderShell('/k/demo');
    expect(await screen.findByRole('heading', { name: 'Set up this kiosk' })).toBeInTheDocument();
    expect(sentKey).toBe('3.revoked-key');
    expect(screen.getByRole('alert')).toHaveTextContent('This kiosk key was not accepted.');
    expect(window.localStorage.getItem(kioskKeyStorageKey('demo'))).toBeNull();
  });

  it('header: large text toggle, order type toast and Start over confirmation', async () => {
    window.localStorage.setItem(kioskKeyStorageKey('demo'), '3.abcdefghijk');
    const user = userEvent.setup();
    renderShell('/k/demo/menu');
    await user.click(await screen.findByRole('button', { name: 'Add Duo Meal' }));
    await user.click(screen.getByRole('button', { name: 'Larger text' }));
    expect(document.documentElement).toHaveClass('lg');
    expect(screen.getByRole('button', { name: 'Larger text' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Change dine in or takeaway' }));
    expect(screen.getByRole('button', { name: 'Change dine in or takeaway' })).toHaveTextContent('Takeaway');
    expect(screen.getAllByRole('status').some((n) => n.textContent?.includes('Changed to takeaway.'))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('dialog', { name: 'Start over?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep my order' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    const buttons = screen.getAllByRole('button', { name: 'Start over' });
    await user.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/k\/demo$/));
    expect(screen.getByTestId('cartbar')).not.toBeVisible();
  });
});
