import { safeGet, safeSet } from '../services/api';

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'crunchbox.theme';

export function readTheme(): Theme {
  const t = safeGet(KEY);
  return t === 'light' || t === 'dark' ? t : 'system';
}

export function applyTheme(t: Theme = readTheme()): void {
  safeSet(KEY, t);
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
