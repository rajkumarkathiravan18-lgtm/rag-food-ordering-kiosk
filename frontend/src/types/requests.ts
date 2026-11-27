/* Request bodies taken from the endpoint tables in the PRP API contract. */
import type { CartLine, Goal, OrderStatus, OrderType, PaymentMethod, Spice } from './api';

export interface ApiError { detail: string; code?: string; }

export interface RegisterIn { email: string; password: string; full_name: string; }
export interface StaffIn { email: string; password: string; full_name: string; }
export interface KioskIn { name: string; }
export interface KioskUpdate { name?: string; is_active?: boolean; }
export interface SeedDemoOut { categories: number; items: number; offers: number; }
export interface ImportOut { created: number; errors: { row: number; message: string }[]; }
export interface ItemFilters { category_id?: number; is_veg?: boolean; is_available?: boolean; q?: string; }
export interface OrderFilters { status?: OrderStatus; date?: string; }
export interface AnalyticsRange { from?: string; to?: string; }

export interface PlanRequestIn {
  text?: string; budget?: number; people?: number; vegetarians?: number;
  goal?: Goal; kcal_cap?: number | null; spice?: Spice; order_type: OrderType;
}
export interface QuoteIn { lines: CartLine[]; people?: number; budget?: number; }
export interface OrderIn {
  lines: CartLine[]; order_type: OrderType; payment_method: PaymentMethod;
  people?: number; budget?: number; goal?: Goal; plan_id?: number;
}

export interface SearchIn { query: string; people?: number; }
export interface PreviewIn { query: string; }
