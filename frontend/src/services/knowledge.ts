import { api } from './api';
import type { KbDocumentIn, KbDocumentOut, KbKind, KnowledgeStatus, ReindexResult, SearchResponse } from '../types';

export const knowledgeService = {
  list: async (storeId: number): Promise<KbDocumentOut[]> => (await api.get<KbDocumentOut[]>(`/stores/${storeId}/knowledge`)).data,
  create: async (storeId: number, body: KbDocumentIn): Promise<KbDocumentOut> => (await api.post<KbDocumentOut>(`/stores/${storeId}/knowledge`, body)).data,
  get: async (docId: number): Promise<KbDocumentOut> => (await api.get<KbDocumentOut>(`/knowledge/${docId}`)).data,
  update: async (docId: number, body: KbDocumentIn): Promise<KbDocumentOut> => (await api.put<KbDocumentOut>(`/knowledge/${docId}`, body)).data,
  remove: async (docId: number): Promise<void> => { await api.delete(`/knowledge/${docId}`); },
  upload: async (storeId: number, file: File, opts: { kind?: KbKind; title?: string } = {}): Promise<KbDocumentOut> => {
    const form = new FormData();
    form.append('file', file);
    if (opts.kind) form.append('kind', opts.kind);
    if (opts.title) form.append('title', opts.title);
    return (await api.post<KbDocumentOut>(`/stores/${storeId}/knowledge/upload`, form)).data;
  },
  status: async (storeId: number): Promise<KnowledgeStatus> => (await api.get<KnowledgeStatus>(`/stores/${storeId}/knowledge/status`)).data,
  reindex: async (storeId: number): Promise<ReindexResult> => (await api.post<ReindexResult>(`/stores/${storeId}/knowledge/reindex`)).data,
  preview: async (storeId: number, query: string): Promise<SearchResponse> =>
    (await api.post<SearchResponse>(`/stores/${storeId}/assistant/preview`, { query })).data,
};
