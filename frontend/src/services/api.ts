import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import type { ApiError, TokenPair } from '../types';

/** Empty VITE_API_URL means same origin (nginx proxies /api/ in Docker). */
export const API_ORIGIN: string = import.meta.env.VITE_API_URL ?? '';
export const API_BASE = `${API_ORIGIN}/api/v1`;

/* ---------- admin token storage ---------- */
const ACCESS = 'crunchbox.access_token';
const REFRESH = 'crunchbox.refresh_token';

export const tokenStore = {
  get access(): string | null { return safeGet(ACCESS); },
  get refresh(): string | null { return safeGet(REFRESH); },
  set(pair: Pick<TokenPair, 'access_token' | 'refresh_token'>): void {
    safeSet(ACCESS, pair.access_token);
    safeSet(REFRESH, pair.refresh_token);
  },
  clear(): void { safeRemove(ACCESS); safeRemove(REFRESH); },
};

export function safeGet(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
export function safeSet(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
}
export function safeRemove(key: string): void {
  try { window.localStorage.removeItem(key); } catch { /* storage unavailable */ }
}

/* ---------- admin client (JWT + refresh) ---------- */
export const api: AxiosInstance = axios.create({ baseURL: API_BASE });

api.interceptors.request.use((config) => {
  const token = tokenStore.access;
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

let refreshing: Promise<string | null> | null = null;
let onAuthLost: (() => void) | null = null;
export function setAuthLostHandler(fn: (() => void) | null): void { onAuthLost = fn; }

async function refreshAccessToken(): Promise<string | null> {
  const refresh_token = tokenStore.refresh;
  if (!refresh_token) return null;
  try {
    const { data } = await axios.post<TokenPair>(`${API_BASE}/auth/refresh`, { refresh_token });
    tokenStore.set(data);
    return data.access_token;
  } catch {
    tokenStore.clear();
    return null;
  }
}

type RetryConfig = InternalAxiosRequestConfig & { _retry?: boolean };

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const config = error.config as RetryConfig | undefined;
    const isAuthCall = config?.url?.startsWith('/auth/login') || config?.url?.startsWith('/auth/refresh');
    if (error.response?.status === 401 && config && !config._retry && !isAuthCall) {
      config._retry = true;
      refreshing = refreshing ?? refreshAccessToken().finally(() => { refreshing = null; });
      const token = await refreshing;
      if (token) {
        config.headers.set('Authorization', `Bearer ${token}`);
        return api(config);
      }
      onAuthLost?.();
    }
    return Promise.reject(error);
  },
);

/* ---------- kiosk client (X-Kiosk-Key) ---------- */
export const kioskKeyStorageKey = (slug: string): string => `crunchbox.kioskKey.${slug}`;

let kioskKey: string | null = null;
let onKioskKeyRejected: (() => void) | null = null;
export function setKioskKey(key: string | null): void { kioskKey = key; }
export function setKioskKeyRejectedHandler(fn: (() => void) | null): void { onKioskKeyRejected = fn; }

export const kioskApi: AxiosInstance = axios.create({ baseURL: API_BASE });
kioskApi.interceptors.request.use((config) => {
  if (kioskKey) config.headers.set('X-Kiosk-Key', kioskKey);
  return config;
});
kioskApi.interceptors.response.use(
  (res) => res,
  (error: AxiosError) => {
    if (error.response?.status === 401) onKioskKeyRejected?.();
    return Promise.reject(error);
  },
);

/* ---------- public client (no auth) ---------- */
export const publicApi: AxiosInstance = axios.create({ baseURL: API_BASE });

/* ---------- errors ---------- */
export function errorInfo(err: unknown): ApiError & { status?: number } {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Partial<ApiError> | undefined;
    const detail = typeof data?.detail === 'string' ? data.detail : err.message;
    return { detail, code: data?.code, status: err.response?.status };
  }
  if (err instanceof Error) return { detail: err.message };
  return { detail: 'Something went wrong.' };
}
export const errorMessage = (err: unknown): string => errorInfo(err).detail;
