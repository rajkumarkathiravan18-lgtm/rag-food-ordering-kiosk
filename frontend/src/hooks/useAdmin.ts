import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { analyticsService } from '../services/analytics';
import { knowledgeService } from '../services/knowledge';
import { menuService } from '../services/menu';
import { offerService } from '../services/offers';
import { orderService } from '../services/orders';
import { kioskAdminService, storeService } from '../services/stores';
import type { AnalyticsRange, CategoryIn, KbDocumentIn, KbKind, KioskUpdate, MenuItemIn, OfferIn, OrderFilters, OrderStatus, StaffIn, StoreIn } from '../types';

export const qk = {
  stores: ['stores'] as const,
  store: (id: number) => ['stores', id] as const,
  kiosks: (id: number) => ['stores', id, 'kiosks'] as const,
  staff: (id: number) => ['stores', id, 'staff'] as const,
  categories: (id: number) => ['stores', id, 'categories'] as const,
  items: (id: number) => ['stores', id, 'items'] as const,
  item: (id: number) => ['items', id] as const,
  offers: (id: number) => ['stores', id, 'offers'] as const,
  orders: (id: number, f: OrderFilters) => ['stores', id, 'orders', f] as const,
  order: (id: number) => ['orders', id] as const,
  analytics: (id: number, r: AnalyticsRange) => ['stores', id, 'analytics', r] as const,
};

/* stores */
export const useStores = () => useQuery({ queryKey: qk.stores, queryFn: storeService.list });
export const useStore = (id: number) => useQuery({ queryKey: qk.store(id), queryFn: () => storeService.get(id), enabled: id > 0 });
export function useSaveStore(id?: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: StoreIn) => (id ? storeService.update(id, body) : storeService.create(body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.stores }),
  });
}
export function useDeleteStore() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: storeService.remove, onSuccess: () => qc.invalidateQueries({ queryKey: qk.stores }) });
}
export function useSeedDemo(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => storeService.seedDemo(id), onSuccess: () => qc.invalidateQueries({ queryKey: qk.store(id) }) });
}

/* kiosks + staff */
export const useKiosks = (id: number) => useQuery({ queryKey: qk.kiosks(id), queryFn: () => kioskAdminService.list(id), enabled: id > 0 });
export function useCreateKiosk(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (name: string) => kioskAdminService.create(id, { name }), onSuccess: () => qc.invalidateQueries({ queryKey: qk.kiosks(id) }) });
}
export function useUpdateKiosk(storeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: KioskUpdate }) => kioskAdminService.update(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.kiosks(storeId) }),
  });
}
export function useRotateKey(storeId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: kioskAdminService.rotateKey, onSuccess: () => qc.invalidateQueries({ queryKey: qk.kiosks(storeId) }) });
}
export const useStaff = (id: number, enabled = true) => useQuery({ queryKey: qk.staff(id), queryFn: () => storeService.staff(id), enabled: id > 0 && enabled });
export function useAddStaff(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (body: StaffIn) => storeService.addStaff(id, body), onSuccess: () => qc.invalidateQueries({ queryKey: qk.staff(id) }) });
}

/* menu */
export const useCategories = (id: number) => useQuery({ queryKey: qk.categories(id), queryFn: () => menuService.categories(id), enabled: id > 0 });
export const useItems = (id: number) => useQuery({ queryKey: qk.items(id), queryFn: () => menuService.items(id), enabled: id > 0 });
export const useItem = (id: number) => useQuery({ queryKey: qk.item(id), queryFn: () => menuService.item(id), enabled: id > 0 });
export function useCreateCategory(storeId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (body: CategoryIn) => menuService.createCategory(storeId, body), onSuccess: () => qc.invalidateQueries({ queryKey: qk.categories(storeId) }) });
}
export function useDeleteCategory(storeId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: menuService.deleteCategory, onSuccess: () => qc.invalidateQueries({ queryKey: qk.categories(storeId) }) });
}
export function useSaveItem(storeId: number, itemId?: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MenuItemIn) => (itemId ? menuService.updateItem(itemId, body) : menuService.createItem(storeId, body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.items(storeId) }),
  });
}
export function useDeleteItem(storeId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: menuService.deleteItem, onSuccess: () => qc.invalidateQueries({ queryKey: qk.items(storeId) }) });
}
export function useToggleAvailability(storeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, value }: { id: number; value: boolean }) => menuService.setAvailability(id, value),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.items(storeId) }),
  });
}
export function useImportCsv(storeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => menuService.importCsv(storeId, file),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qk.items(storeId) }); void qc.invalidateQueries({ queryKey: qk.categories(storeId) }); },
  });
}

/* offers */
export const useOffers = (id: number) => useQuery({ queryKey: qk.offers(id), queryFn: () => offerService.list(id), enabled: id > 0 });
export function useSaveOffer(storeId: number, offerId?: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OfferIn) => (offerId ? offerService.update(offerId, body) : offerService.create(storeId, body)),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.offers(storeId) }),
  });
}
export function useDeleteOffer(storeId: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: offerService.remove, onSuccess: () => qc.invalidateQueries({ queryKey: qk.offers(storeId) }) });
}

/* orders */
export const useOrders = (id: number, filters: OrderFilters = {}, pollMs?: number) =>
  useQuery({ queryKey: qk.orders(id, filters), queryFn: () => orderService.list(id, filters), enabled: id > 0, refetchInterval: pollMs });
export const useOrder = (id: number) => useQuery({ queryKey: qk.order(id), queryFn: () => orderService.get(id), enabled: id > 0 });
export function useSetOrderStatus(storeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: OrderStatus }) => orderService.setStatus(id, status),
    onSuccess: (o) => {
      void qc.invalidateQueries({ queryKey: ['stores', storeId, 'orders'] });
      qc.setQueryData(qk.order(o.id), o);
    },
  });
}

/* analytics */
export const useAnalytics = (id: number, range: AnalyticsRange) =>
  useQuery({ queryKey: qk.analytics(id, range), queryFn: () => analyticsService.get(id, range), enabled: id > 0 });

/* knowledge (Module 9) */
export const qkKnowledge = {
  docs: (id: number) => ['stores', id, 'knowledge'] as const,
  status: (id: number) => ['stores', id, 'knowledge', 'status'] as const,
};
export const useKnowledgeDocs = (id: number) => useQuery({ queryKey: qkKnowledge.docs(id), queryFn: () => knowledgeService.list(id), enabled: id > 0 });
export const useKnowledgeStatus = (id: number) => useQuery({ queryKey: qkKnowledge.status(id), queryFn: () => knowledgeService.status(id), enabled: id > 0 });
function useInvalidateKnowledge(id: number) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: qkKnowledge.docs(id) });
}
export function useSaveKbDoc(storeId: number) {
  const invalidate = useInvalidateKnowledge(storeId);
  return useMutation({
    mutationFn: ({ id, body }: { id?: number; body: KbDocumentIn }) => (id ? knowledgeService.update(id, body) : knowledgeService.create(storeId, body)),
    onSuccess: invalidate,
  });
}
export function useDeleteKbDoc(storeId: number) {
  const invalidate = useInvalidateKnowledge(storeId);
  return useMutation({ mutationFn: knowledgeService.remove, onSuccess: invalidate });
}
export function useUploadKbDoc(storeId: number) {
  const invalidate = useInvalidateKnowledge(storeId);
  return useMutation({
    mutationFn: ({ file, kind, title }: { file: File; kind?: KbKind; title?: string }) => knowledgeService.upload(storeId, file, { kind, title }),
    onSuccess: invalidate,
  });
}
export function useReindex(storeId: number) {
  const invalidate = useInvalidateKnowledge(storeId);
  return useMutation({ mutationFn: () => knowledgeService.reindex(storeId), onSuccess: invalidate });
}
export function useAssistantPreview(storeId: number) {
  return useMutation({ mutationFn: (query: string) => knowledgeService.preview(storeId, query) });
}
