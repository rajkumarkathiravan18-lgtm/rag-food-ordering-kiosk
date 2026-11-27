import raw from './fixtures.json';
import type { Analytics, CartLine, KioskConfig, OrderOut, PlanResponse, Quote, StoreOut, UserOut } from '../types';

export const fixtures = raw as unknown as {
  config: KioskConfig;
  plan: PlanResponse;
  reviewLines: CartLine[];
  reviewQuote: Quote;
  order: OrderOut;
  analytics: Analytics;
  store: StoreOut;
  user: UserOut;
};
