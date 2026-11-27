import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, API_BASE, errorInfo, kioskApi, setAuthLostHandler, setKioskKey, tokenStore } from '../services/api';
import { kioskService } from '../services/kiosk';
import { menuService } from '../services/menu';
import { offerService } from '../services/offers';
import { kioskAdminService, storeService } from '../services/stores';
import { analyticsService } from '../services/analytics';

const reply = (status: number, data: unknown) => (config: InternalAxiosRequestConfig) => {
  const response = { status, statusText: String(status), headers: {}, config, data };
  return status < 400 ? Promise.resolve(response) : Promise.reject(new AxiosError('fail', 'ERR', config, null, response));
};

afterEach(() => { vi.restoreAllMocks(); setKioskKey(null); setAuthLostHandler(null); });

describe('api clients', () => {
  it('builds the base URL with /api/v1 (empty VITE_API_URL means same origin)', () => {
    expect(API_BASE.endsWith('/api/v1')).toBe(true);
  });

  it('sends the bearer token and refreshes once on 401, then retries', async () => {
    tokenStore.set({ access_token: 'old', refresh_token: 'r1' });
    const seen: (string | undefined)[] = [];
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { access_token: 'new', refresh_token: 'r2', token_type: 'bearer' } });
    const res = await api.get('/auth/me', {
      adapter: (config) => {
        const auth = config.headers.get('Authorization') as string | undefined;
        seen.push(auth);
        return reply(auth === 'Bearer new' ? 200 : 401, { ok: true })(config);
      },
    });
    expect(res.data).toEqual({ ok: true });
    expect(seen).toEqual(['Bearer old', 'Bearer new']);
    expect(post).toHaveBeenCalledWith(`${API_BASE}/auth/refresh`, { refresh_token: 'r1' });
    expect(tokenStore.access).toBe('new');
    expect(tokenStore.refresh).toBe('r2');
  });

  it('clears tokens and reports auth lost when refresh fails', async () => {
    tokenStore.set({ access_token: 'old', refresh_token: 'r1' });
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('expired'));
    const lost = vi.fn();
    setAuthLostHandler(lost);
    await expect(api.get('/stores', { adapter: reply(401, { detail: 'no' }) })).rejects.toBeTruthy();
    expect(lost).toHaveBeenCalled();
    expect(tokenStore.access).toBeNull();
  });

  it('kiosk client sends X-Kiosk-Key', async () => {
    setKioskKey('9.secret');
    let key: unknown;
    await kioskApi.get('/kiosk/config', { adapter: (c) => { key = c.headers.get('X-Kiosk-Key'); return reply(200, {})(c); } });
    expect(key).toBe('9.secret');
  });

  it('errorInfo reads the contract error shape', () => {
    const err = new AxiosError('x', 'ERR', undefined, null, { status: 409, statusText: '', headers: {}, config: {} as InternalAxiosRequestConfig, data: { detail: 'Slug taken', code: 'SLUG_TAKEN' } });
    expect(errorInfo(err)).toEqual({ detail: 'Slug taken', code: 'SLUG_TAKEN', status: 409 });
    expect(errorInfo(new Error('boom')).detail).toBe('boom');
    expect(errorInfo('??').detail).toBe('Something went wrong.');
  });
});

describe('service modules hit the contract paths', () => {
  it('admin + kiosk services', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: [] });
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: {} });
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: {} });
    const del = vi.spyOn(api, 'delete').mockResolvedValue({ data: null });
    const kpost = vi.spyOn(kioskApi, 'post').mockResolvedValue({ data: {} });

    await storeService.list(); expect(get).toHaveBeenLastCalledWith('/stores');
    await storeService.seedDemo(3); expect(post).toHaveBeenLastCalledWith('/stores/3/seed-demo');
    await kioskAdminService.create(3, { name: 'Front' }); expect(post).toHaveBeenLastCalledWith('/stores/3/kiosks', { name: 'Front' });
    await kioskAdminService.rotateKey(8); expect(post).toHaveBeenLastCalledWith('/kiosks/8/rotate-key');
    await kioskAdminService.update(8, { is_active: false }); expect(put).toHaveBeenLastCalledWith('/kiosks/8', { is_active: false });
    await menuService.items(3, { q: 'paneer' }); expect(get).toHaveBeenLastCalledWith('/stores/3/items', { params: { q: 'paneer' } });
    await menuService.setAvailability(5, false); expect(patch).toHaveBeenLastCalledWith('/items/5/availability', { is_available: false });
    await menuService.deleteCategory(2); expect(del).toHaveBeenLastCalledWith('/categories/2');
    await offerService.remove(4); expect(del).toHaveBeenLastCalledWith('/offers/4');
    await analyticsService.get(3, { from: '2026-11-01', to: '2026-11-07' });
    expect(get).toHaveBeenLastCalledWith('/stores/3/analytics', { params: { from: '2026-11-01', to: '2026-11-07' } });
    await kioskService.choose(42, 2); expect(kpost).toHaveBeenLastCalledWith('/kiosk/plan/42/choose', { tray_index: 2 });
    await kioskService.quote({ lines: [{ item_id: 1, qty: 2 }], people: 2 });
    expect(kpost).toHaveBeenLastCalledWith('/kiosk/quote', { lines: [{ item_id: 1, qty: 2 }], people: 2 }, { signal: undefined });
  });
});
