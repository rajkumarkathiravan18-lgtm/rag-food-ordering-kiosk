import { api } from './api';
import type { OrderFilters, OrderOut, OrderStatus } from '../types';

export const orderService = {
  list: async (storeId: number, filters: OrderFilters = {}): Promise<OrderOut[]> =>
    (await api.get<OrderOut[]>(`/stores/${storeId}/orders`, { params: filters })).data,
  get: async (id: number): Promise<OrderOut> => (await api.get<OrderOut>(`/orders/${id}`)).data,
  setStatus: async (id: number, status: OrderStatus): Promise<OrderOut> =>
    (await api.patch<OrderOut>(`/orders/${id}/status`, { status })).data,
};
