import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/admin/LoginPage';
import { OrdersBoardPage } from '../pages/admin/OrdersBoardPage';
import { DashboardPage } from '../pages/admin/DashboardPage';
import { api, tokenStore } from '../services/api';
import { authService } from '../services/auth';
import { orderService } from '../services/orders';
import { storeService } from '../services/stores';
import { analyticsService } from '../services/analytics';
import { fixtures } from '../test/fixtures';
import { LocationProbe, withProviders } from '../test/utils';
import type { OrderOut } from '../types';

vi.mock('../services/auth', () => ({ authService: { login: vi.fn(), me: vi.fn(), register: vi.fn(), logout: vi.fn(), googleUrl: '/api/v1/auth/google' } }));
vi.mock('../services/orders', async (orig) => {
  const real = await orig<typeof import('../services/orders')>();
  return { orderService: { ...real.orderService, list: vi.fn() } };
});
vi.mock('../services/stores', () => ({ storeService: { list: vi.fn() }, kioskAdminService: {} }));
vi.mock('../services/analytics', () => ({ analyticsService: { get: vi.fn() } }));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.mocked(authService.login).mockResolvedValue({ access_token: 'a', refresh_token: 'r', token_type: 'bearer' });
    vi.mocked(authService.me).mockResolvedValue(fixtures.user);
  });

  it('validates, signs in, stores tokens and goes to the dashboard', async () => {
    const user = userEvent.setup();
    render(withProviders(<AuthProvider><Routes><Route path="/login" element={<LoginPage />} /><Route path="*" element={<LocationProbe />} /></Routes></AuthProvider>, { route: '/login' }));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email and password.');
    await user.type(screen.getByLabelText('Email'), 'owner@example.com');
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(authService.login).toHaveBeenCalledWith('owner@example.com', 'password123');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'));
    expect(tokenStore.access).toBe('a');
    expect(tokenStore.refresh).toBe('r');
  });

  it('shows a friendly error for wrong credentials', async () => {
    vi.mocked(authService.login).mockRejectedValue(Object.assign(new Error('401'), { isAxiosError: true, response: { status: 401, data: { detail: 'Invalid' } } }));
    const user = userEvent.setup();
    render(withProviders(<AuthProvider><LoginPage /></AuthProvider>, { route: '/login' }));
    await user.type(screen.getByLabelText('Email'), 'x@example.com');
    await user.type(screen.getByLabelText('Password'), 'nope-nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  });
});

describe('OrdersBoardPage', () => {
  const order = (over: Partial<OrderOut>): OrderOut => ({ ...fixtures.order, ...over });

  it('lists orders by column and Advance sends PATCH /orders/{id}/status', async () => {
    vi.mocked(orderService.list).mockResolvedValue([
      order({ id: 1, token: 'D-01', status: 'new' }),
      order({ id: 2, token: 'T-02', status: 'preparing', order_type: 'takeaway' }),
      order({ id: 3, token: 'D-03', status: 'ready', payment_method: 'counter', payment_status: 'pending' }),
    ]);
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: order({ id: 1, token: 'D-01', status: 'preparing' }) });
    const user = userEvent.setup();
    render(withProviders(<AuthProvider><Routes><Route path="/stores/:id/orders" element={<OrdersBoardPage />} /></Routes></AuthProvider>, { route: '/stores/1/orders' }));

    const newCol = await screen.findByRole('region', { name: /New/ });
    expect(within(newCol).getByText('D-01')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /Preparing/ })).getByText('T-02')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: /Ready/ })).getByText('Collect ₹754')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Start preparing D-01' }));
    expect(patch).toHaveBeenCalledWith('/orders/1/status', { status: 'preparing' });
    await user.click(screen.getByRole('button', { name: 'Cancel T-02' }));
    expect(patch).toHaveBeenCalledWith('/orders/2/status', { status: 'cancelled' });
    expect(orderService.list).toHaveBeenCalledWith(1, { date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
  });
});

describe('DashboardPage', () => {
  it('renders KPI tiles, planner uplift, the SVG chart and top items', async () => {
    vi.mocked(storeService.list).mockResolvedValue([fixtures.store]);
    vi.mocked(analyticsService.get).mockResolvedValue(fixtures.analytics);
    render(withProviders(<AuthProvider><DashboardPage /></AuthProvider>));
    expect(await screen.findByText('₹1,70,700')).toBeInTheDocument();
    expect(screen.getByText('+52% with the planner')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Daily revenue, 7 days/ })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Grilled Chicken Protein Bowl' })).toBeInTheDocument();
  });
});
