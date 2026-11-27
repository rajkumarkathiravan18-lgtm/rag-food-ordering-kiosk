import { api } from './api';
import type { OfferIn, OfferOut } from '../types';

export const offerService = {
  list: async (storeId: number): Promise<OfferOut[]> => (await api.get<OfferOut[]>(`/stores/${storeId}/offers`)).data,
  create: async (storeId: number, body: OfferIn): Promise<OfferOut> => (await api.post<OfferOut>(`/stores/${storeId}/offers`, body)).data,
  update: async (id: number, body: OfferIn): Promise<OfferOut> => (await api.put<OfferOut>(`/offers/${id}`, body)).data,
  remove: async (id: number): Promise<void> => { await api.delete(`/offers/${id}`); },
};
