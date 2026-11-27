import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setAuthLostHandler, tokenStore } from '../services/api';
import { authService } from '../services/auth';
import type { RegisterIn, UserOut } from '../types';

interface AuthContextValue {
  user: UserOut | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<UserOut>;
  register: (body: RegisterIn) => Promise<UserOut>;
  loginWithTokens: (access_token: string, refresh_token: string) => Promise<UserOut>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUser] = useState<UserOut | null>(null);
  const [isLoading, setIsLoading] = useState(() => !!tokenStore.access);

  useEffect(() => {
    setAuthLostHandler(() => { tokenStore.clear(); setUser(null); qc.clear(); });
    if (tokenStore.access) {
      authService.me()
        .then(setUser)
        .catch(() => { tokenStore.clear(); setUser(null); })
        .finally(() => setIsLoading(false));
    }
    return () => setAuthLostHandler(null);
  }, [qc]);

  const loginWithTokens = useCallback(async (access_token: string, refresh_token: string) => {
    tokenStore.set({ access_token, refresh_token });
    const me = await authService.me();
    setUser(me);
    return me;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const pair = await authService.login(email, password);
    return loginWithTokens(pair.access_token, pair.refresh_token);
  }, [loginWithTokens]);

  const register = useCallback(async (body: RegisterIn) => {
    await authService.register(body);
    return login(body.email, body.password);
  }, [login]);

  const logout = useCallback(async () => {
    const refresh = tokenStore.refresh;
    if (refresh) await authService.logout(refresh).catch(() => undefined);
    tokenStore.clear();
    setUser(null);
    qc.clear();
  }, [qc]);

  const value = useMemo(() => ({ user, isLoading, login, register, loginWithTokens, logout }), [user, isLoading, login, register, loginWithTokens, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
