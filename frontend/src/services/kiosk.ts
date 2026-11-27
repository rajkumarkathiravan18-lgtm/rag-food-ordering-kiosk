import { kioskApi, publicApi } from './api';
import type { Board, KioskConfig, OrderIn, OrderOut, PlannerInputs, PlanRequestIn, PlanResponse, Quote, QuoteIn } from '../types';

export const kioskService = {
  config: async (): Promise<KioskConfig> => (await kioskApi.get<KioskConfig>('/kiosk/config')).data,
  parse: async (text: string): Promise<PlannerInputs> => (await kioskApi.post<PlannerInputs>('/kiosk/parse', { text })).data,
  plan: async (body: PlanRequestIn, signal?: AbortSignal): Promise<PlanResponse> =>
    (await kioskApi.post<PlanResponse>('/kiosk/plan', body, { signal })).data,
  choose: async (planId: number, tray_index: number): Promise<void> => {
    await kioskApi.post(`/kiosk/plan/${planId}/choose`, { tray_index });
  },
  quote: async (body: QuoteIn, signal?: AbortSignal): Promise<Quote> => (await kioskApi.post<Quote>('/kiosk/quote', body, { signal })).data,
  placeOrder: async (body: OrderIn): Promise<OrderOut> => (await kioskApi.post<OrderOut>('/kiosk/orders', body)).data,
  order: async (token: string): Promise<OrderOut> => (await kioskApi.get<OrderOut>(`/kiosk/orders/${encodeURIComponent(token)}`)).data,
};

export const boardService = {
  get: async (slug: string): Promise<Board> => (await publicApi.get<Board>(`/public/stores/${encodeURIComponent(slug)}/board`)).data,
};
