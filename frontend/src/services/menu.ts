import { api } from './api';
import type { CategoryIn, CategoryOut, ImportOut, ItemFilters, MenuItemIn, MenuItemOut } from '../types';

export const menuService = {
  categories: async (storeId: number): Promise<CategoryOut[]> => (await api.get<CategoryOut[]>(`/stores/${storeId}/categories`)).data,
  createCategory: async (storeId: number, body: CategoryIn): Promise<CategoryOut> => (await api.post<CategoryOut>(`/stores/${storeId}/categories`, body)).data,
  updateCategory: async (id: number, body: CategoryIn): Promise<CategoryOut> => (await api.put<CategoryOut>(`/categories/${id}`, body)).data,
  deleteCategory: async (id: number): Promise<void> => { await api.delete(`/categories/${id}`); },
  items: async (storeId: number, filters: ItemFilters = {}): Promise<MenuItemOut[]> =>
    (await api.get<MenuItemOut[]>(`/stores/${storeId}/items`, { params: filters })).data,
  item: async (id: number): Promise<MenuItemOut> => (await api.get<MenuItemOut>(`/items/${id}`)).data,
  createItem: async (storeId: number, body: MenuItemIn): Promise<MenuItemOut> => (await api.post<MenuItemOut>(`/stores/${storeId}/items`, body)).data,
  updateItem: async (id: number, body: MenuItemIn): Promise<MenuItemOut> => (await api.put<MenuItemOut>(`/items/${id}`, body)).data,
  deleteItem: async (id: number): Promise<void> => { await api.delete(`/items/${id}`); },
  setAvailability: async (id: number, is_available: boolean): Promise<MenuItemOut> =>
    (await api.patch<MenuItemOut>(`/items/${id}/availability`, { is_available })).data,
  importCsv: async (storeId: number, file: File): Promise<ImportOut> => {
    const form = new FormData();
    form.append('file', file);
    return (await api.post<ImportOut>(`/stores/${storeId}/items/import`, form)).data;
  },
};
