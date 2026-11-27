import { api, API_BASE } from './api';
import type { RegisterIn, TokenPair, UserOut } from '../types';

export const authService = {
  async login(email: string, password: string): Promise<TokenPair> {
    const form = new URLSearchParams();
    form.append('username', email);
    form.append('password', password);
    const { data } = await api.post<TokenPair>('/auth/login', form, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return data;
  },
  async register(body: RegisterIn): Promise<UserOut> {
    const { data } = await api.post<UserOut>('/auth/register', body);
    return data;
  },
  async me(): Promise<UserOut> {
    const { data } = await api.get<UserOut>('/auth/me');
    return data;
  },
  async logout(refresh_token: string): Promise<void> {
    await api.post('/auth/logout', { refresh_token });
  },
  googleUrl: `${API_BASE}/auth/google`,
};
