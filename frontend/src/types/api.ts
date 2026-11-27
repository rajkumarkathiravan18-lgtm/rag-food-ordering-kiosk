/* API contract — copied verbatim from PRPs/crunchbox-kiosk-prp.md ("API CONTRACT").
   Do not edit shapes here without changing the PRP and the backend schemas. */

export type Role = "owner" | "staff";
export type Goal = "any" | "protein" | "calorie";
export type Spice = "love" | "avoid" | null;
export type OrderType = "dine_in" | "takeaway";
export type PaymentMethod = "upi" | "card" | "counter";
export type OrderStatus = "new" | "preparing" | "ready" | "collected" | "cancelled";

export interface UserOut { id: number; email: string; full_name: string | null; role: Role; store_id: number | null; is_active: boolean; created_at: string; }
export interface TokenPair { access_token: string; refresh_token: string; token_type: "bearer"; }

export interface StoreIn { name: string; slug: string; gst_rate?: number; brand_color?: string; logo_url?: string | null; points_per_rupee?: number; idle_reset_seconds?: number; }
export interface StoreOut extends Required<StoreIn> { id: number; created_at: string; }
export interface KioskOut { id: number; store_id: number; name: string; is_active: boolean; last_seen_at: string | null; created_at: string; }
export interface KioskCreated extends KioskOut { device_key: string; }   // shown once: "<kiosk_id>.<secret>"

export interface CategoryIn { name: string; sort_order?: number; }
export interface CategoryOut { id: number; store_id: number; name: string; sort_order: number; }
export interface MenuItemIn { category_id: number; name: string; description: string; price: number; mrp?: number | null; is_veg: boolean; serves?: number; drinks?: number; sides?: number; desserts?: number; spice_level?: 0|1|2; kcal: number; protein_g: number; tag?: string | null; image_url?: string | null; is_available?: boolean; }
export interface MenuItemOut extends Required<MenuItemIn> { id: number; store_id: number; }
export interface OfferIn { title: string; min_total: number; gift_item_id: number | null; gift_qty?: number; per_member?: boolean; is_active?: boolean; starts_at?: string | null; ends_at?: string | null; }
export interface OfferOut extends Required<OfferIn> { id: number; store_id: number; }

export interface CartLine { item_id: number; qty: number; }   // qty 1..60
export interface PlannerInputs { budget: number; people: number; vegetarians: number; goal: Goal; kcal_cap: number | null; spice: Spice; }

export interface QuoteLine { item_id: number; name: string; is_veg: boolean; unit_price: number; mrp: number | null; qty: number; line_total: number; kcal: number; protein_g: number; }
export interface Gift { offer_id: number; title: string; item_id: number | null; qty: number; }
export interface NextOffer { offer_id: number; title: string; min_total: number; gap: number; suggested_item_id: number | null; }
export interface Quote {
  lines: QuoteLine[]; gifts: Gift[];
  subtotal: number; gst: number; total: number; saved: number;
  people: number; per_person: number; budget: number | null; budget_left: number | null;
  next_offer: NextOffer | null;
  kcal_per_person: number; protein_per_person: number;
  points: number;
}
export interface Coverage { people: number; vegetarians: number; veg_mains: number; nonveg_mains: number; drinks: number; desserts: number; veg_ok: boolean; nonveg_ok: boolean; drinks_ok: boolean; }
export interface Tray { title: string; badge: string; pitch: string; recommended: boolean; lines: CartLine[]; quote: Quote; coverage: Coverage; }
export interface PlanResponse { plan_id: number; source: "ai" | "rules"; note: string | null; tight_budget: boolean; inputs: PlannerInputs; trays: Tray[]; }

export interface KioskConfig {
  store: { name: string; slug: string; brand_color: string; logo_url: string | null; gst_rate: number; idle_reset_seconds: number; points_per_rupee: number; };
  categories: CategoryOut[]; items: MenuItemOut[];   // available items only
  offers: OfferOut[];                                // active, in date window, sorted by min_total
}
export interface OrderItemOut { menu_item_id: number; name_snapshot: string; unit_price: number; qty: number; is_free_gift: boolean; }
export interface OrderOut { id: number; token: string; status: OrderStatus; order_type: OrderType; payment_method: PaymentMethod; payment_status: "paid" | "pending"; people: number | null; budget: number | null; goal: Goal | null; subtotal: number; gst: number; total: number; saved: number; points_earned: number; eta_minutes: number; items: OrderItemOut[]; created_at: string; }
export interface Board { preparing: string[]; ready: string[]; }
export interface Analytics {
  orders: number; revenue: number; aov: number;
  aov_with_planner: number | null; aov_without_planner: number | null;
  planner_use_rate: number; tray_acceptance_rate: number; ai_share: number; avg_planner_latency_ms: number | null;
  offer_unlock_rate: number; veg_share: number;
  goal_mix: { any: number; protein: number; calorie: number };
  top_items: { item_id: number; name: string; qty: number; revenue: number }[];
  daily: { date: string; orders: number; revenue: number }[];
}
