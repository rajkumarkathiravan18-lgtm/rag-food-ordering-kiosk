import { api } from './api';
import type { KioskCreated, KioskIn, KioskOut, KioskUpdate, SeedDemoOut, StaffIn, StoreIn, StoreOut, UserOut } from '../types';

export const storeService = {
  list: async (): Promise<StoreOut[]> => (await api.get<StoreOut[]>('/stores')).data,
  get: async (id: number): Promise<StoreOut> => (await api.get<StoreOut>(`/stores/${id}`)).data,
  create: async (body: StoreIn): Promise<StoreOut> => (await api.post<StoreOut>('/stores', body)).data,
  update: async (id: number, body: StoreIn): Promise<StoreOut> => (await api.put<StoreOut>(`/stores/${id}`, body)).data,
  remove: async (id: number): Promise<void> => { await api.delete(`/stores/${id}`); },
  seedDemo: async (id: number): Promise<SeedDemoOut> => (await api.post<SeedDemoOut>(`/stores/${id}/seed-demo`)).data,
  staff: async (id: number): Promise<UserOut[]> => (await api.get<UserOut[]>(`/stores/${id}/staff`)).data,
  addStaff: async (id: number, body: StaffIn): Promise<UserOut> => (await api.post<UserOut>(`/stores/${id}/staff`, body)).data,
};

export const kioskAdminService = {
  list: async (storeId: number): Promise<KioskOut[]> => (await api.get<KioskOut[]>(`/stores/${storeId}/kiosks`)).data,
  create: async (storeId: number, body: KioskIn): Promise<KioskCreated> => (await api.post<KioskCreated>(`/stores/${storeId}/kiosks`, body)).data,
  update: async (id: number, body: KioskUpdate): Promise<KioskOut> => (await api.put<KioskOut>(`/kiosks/${id}`, body)).data,
  rotateKey: async (id: number): Promise<KioskCreated> => (await api.post<KioskCreated>(`/kiosks/${id}/rotate-key`)).data,
};
