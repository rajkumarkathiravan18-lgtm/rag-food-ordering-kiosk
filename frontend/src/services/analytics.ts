import { api } from './api';
import type { Analytics, AnalyticsRange } from '../types';

export const analyticsService = {
  get: async (storeId: number, range: AnalyticsRange = {}): Promise<Analytics> =>
    (await api.get<Analytics>(`/stores/${storeId}/analytics`, { params: range })).data,
};
