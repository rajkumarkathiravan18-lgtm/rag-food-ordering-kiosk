import raw from './fixtures.json';
import type { Analytics, CartLine, KioskConfig, KbDocumentOut, KnowledgeStatus, OrderOut, PlanResponse, Quote, ReindexResult, SearchResponse, StoreOut, UserOut } from '../types';

export const fixtures = raw as unknown as {
  config: KioskConfig;
  searches: { spicyVeg: SearchResponse; sweet: SearchResponse; proteinDrink: SearchResponse; eggFree: SearchResponse; closing: SearchResponse; notFound: SearchResponse; blocked: SearchResponse; pii: SearchResponse; guardBlocked: SearchResponse; empty: SearchResponse };
  knowledge: { docs: KbDocumentOut[]; status: KnowledgeStatus; statusVoyage: KnowledgeStatus; reindex: ReindexResult };
  plan: PlanResponse;
  reviewLines: CartLine[];
  reviewQuote: Quote;
  order: OrderOut;
  analytics: Analytics;
  store: StoreOut;
  user: UserOut;
};
