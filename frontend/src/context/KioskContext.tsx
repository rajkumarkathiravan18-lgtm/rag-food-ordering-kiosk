import { createContext, useCallback, useContext, useMemo, useReducer, useRef, useState, type Dispatch, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { KioskConfig, MenuItemOut } from '../types';
import { initialKioskState, kioskReducer, type KioskAction, type KioskState } from './kioskReducer';

export interface ToastAction { label: string; onClick: () => void; }
export interface ToastState { id: number; message: string; action?: ToastAction; path: string | null; }

export interface KioskContextValue {
  slug: string;
  config: KioskConfig;
  itemsById: Map<number, MenuItemOut>;
  state: KioskState;
  dispatch: Dispatch<KioskAction>;
  toast: ToastState | null;
  showToast: (message: string, opts?: { action?: ToastAction; path?: string | null }) => void;
  hideToast: () => void;
  liveMessage: string;
  announce: (message: string) => void;
  largeText: boolean;
  toggleLargeText: () => void;
}

const KioskContext = createContext<KioskContextValue | null>(null);

interface ProviderProps {
  slug: string;
  config: KioskConfig;
  children: ReactNode;
  initialState?: Partial<KioskState>;
}

export function KioskProvider({ slug, config, children, initialState }: ProviderProps) {
  const [state, dispatch] = useReducer(kioskReducer, { ...initialKioskState, ...initialState });
  const [toast, setToast] = useState<ToastState | null>(null);
  const [liveMessage, setLive] = useState('');
  const [largeText, setLargeText] = useState(() => document.documentElement.classList.contains('lg'));
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);
  const location = useLocation();
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  const hideToast = useCallback(() => {
    window.clearTimeout(timer.current);
    setToast(null);
  }, []);

  const showToast = useCallback<KioskContextValue['showToast']>((message, opts = {}) => {
    window.clearTimeout(timer.current);
    seq.current += 1;
    const path = opts.path === undefined ? pathRef.current : opts.path;
    setToast({ id: seq.current, message, action: opts.action, path });
    timer.current = window.setTimeout(() => setToast(null), opts.action ? 5000 : 2800);
  }, []);

  const announce = useCallback((message: string) => setLive(message), []);

  const toggleLargeText = useCallback(() => {
    const on = document.documentElement.classList.toggle('lg');
    setLargeText(on);
  }, []);

  const itemsById = useMemo(() => new Map(config.items.map((i) => [i.id, i])), [config.items]);

  const value = useMemo<KioskContextValue>(
    () => ({ slug, config, itemsById, state, dispatch, toast, showToast, hideToast, liveMessage, announce, largeText, toggleLargeText }),
    [slug, config, itemsById, state, toast, showToast, hideToast, liveMessage, announce, largeText, toggleLargeText],
  );
  return <KioskContext.Provider value={value}>{children}</KioskContext.Provider>;
}

export function useKiosk(): KioskContextValue {
  const ctx = useContext(KioskContext);
  if (!ctx) throw new Error('useKiosk must be used inside <KioskProvider>');
  return ctx;
}
