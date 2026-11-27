import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { MenuAdminPage } from '../pages/admin/MenuAdminPage';
import { StoreDetailPage } from '../pages/admin/StoreDetailPage';
import { StoreFormPage } from '../pages/admin/StoreFormPage';
import { tokenStore } from '../services/api';
import { authService } from '../services/auth';
import { menuService } from '../services/menu';
import { kioskAdminService, storeService } from '../services/stores';
import { fixtures } from '../test/fixtures';
import { LocationProbe, withProviders } from '../test/utils';

vi.mock('../services/auth', () => ({ authService: { login: vi.fn(), me: vi.fn(), register: vi.fn(), logout: vi.fn(), googleUrl: '' } }));
vi.mock('../services/stores', () => ({
  storeService: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), seedDemo: vi.fn(), staff: vi.fn(), addStaff: vi.fn() },
  kioskAdminService: { list: vi.fn(), create: vi.fn(), update: vi.fn(), rotateKey: vi.fn() },
}));
vi.mock('../services/menu', () => ({
  menuService: { categories: vi.fn(), items: vi.fn(), setAvailability: vi.fn(), createCategory: vi.fn(), deleteCategory: vi.fn() },
}));

const owner = () => { tokenStore.set({ access_token: 'a', refresh_token: 'r' }); vi.mocked(authService.me).mockResolvedValue(fixtures.user); };
const at = (path: string, route: string, el: JSX.Element) =>
  render(withProviders(<AuthProvider><Routes><Route path={path} element={el} /><Route path="*" element={<LocationProbe />} /></Routes></AuthProvider>, { route }));

describe('admin store pages', () => {
  beforeEach(() => {
    owner();
    vi.mocked(storeService.get).mockResolvedValue(fixtures.store);
    vi.mocked(storeService.staff).mockResolvedValue([]);
    vi.mocked(kioskAdminService.list).mockResolvedValue([]);
    vi.mocked(menuService.items).mockResolvedValue([]);
    vi.mocked(menuService.categories).mockResolvedValue(fixtures.config.categories);
  });

  it('Add kiosk shows the device key once with copy buttons and the kiosk URL', async () => {
    vi.mocked(kioskAdminService.create).mockResolvedValue({ id: 7, store_id: 1, name: 'Front counter', is_active: true, last_seen_at: null, created_at: '', device_key: '7.supersecret' });
    const user = userEvent.setup();
    at('/stores/:id', '/stores/1', <StoreDetailPage />);
    await user.type(await screen.findByLabelText('Kiosk name'), 'Front counter');
    await user.click(screen.getByRole('button', { name: 'Add kiosk' }));
    expect(kioskAdminService.create).toHaveBeenCalledWith(1, { name: 'Front counter' });
    expect(await screen.findByTestId('device-key')).toHaveTextContent('7.supersecret');
    expect(screen.getByText(`${window.location.origin}/k/demo?key=7.supersecret`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy key' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));
    expect(screen.queryByTestId('device-key')).not.toBeInTheDocument();
  });

  it('offers "Load demo menu" when the menu is empty', async () => {
    vi.mocked(storeService.seedDemo).mockResolvedValue({ categories: 11, items: 42, offers: 3 });
    const user = userEvent.setup();
    at('/stores/:id', '/stores/1', <StoreDetailPage />);
    await user.click(await screen.findByRole('button', { name: 'Load demo menu' }));
    expect(storeService.seedDemo).toHaveBeenCalledWith(1);
    expect(await screen.findByText('Loaded 42 items in 11 categories and 3 offers.')).toBeInTheDocument();
  });

  it('new store form fills the slug from the name and reports a taken slug', async () => {
    vi.mocked(storeService.create).mockRejectedValue(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { detail: 'taken', code: 'SLUG_TAKEN' } } }));
    const user = userEvent.setup();
    at('/stores/new', '/stores/new', <StoreFormPage />);
    await user.type(await screen.findByLabelText('Store name'), 'Crunchbox MG Road');
    expect(screen.getByLabelText('Kiosk address')).toHaveValue('crunchbox-mg-road');
    await user.click(screen.getByRole('button', { name: 'Create store' }));
    expect(storeService.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Crunchbox MG Road', slug: 'crunchbox-mg-road', gst_rate: 0.05, idle_reset_seconds: 150 }));
    expect(await screen.findByText('That address is taken. Try another.')).toBeInTheDocument();
  });

  it('menu list toggles availability', async () => {
    vi.mocked(menuService.items).mockResolvedValue(fixtures.config.items);
    vi.mocked(menuService.setAvailability).mockResolvedValue({ ...fixtures.config.items[0], is_available: false });
    const user = userEvent.setup();
    at('/stores/:id/menu', '/stores/1/menu', <MenuAdminPage />);
    const sw = await screen.findByRole('switch', { name: 'Duo Meal available' });
    await user.click(sw);
    expect(menuService.setAvailability).toHaveBeenCalledWith(1, false);
    await user.click(screen.getByRole('tab', { name: 'Desserts' }));
    await waitFor(() => expect(screen.queryByText('Duo Meal')).not.toBeInTheDocument());
    expect(within(screen.getByRole('switch', { name: 'Soft Serve available' }).parentElement as HTMLElement).getByText('Available')).toBeInTheDocument();
  });
});
