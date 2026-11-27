/* API contract — must match the backend Pydantic schemas (see /openapi.json) field for field. */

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
export interface MenuItemIn { category_id: number; name: string; description: string; price: number; mrp?: number | null; is_veg: boolean; serves?: number; drinks?: number; sides?: number; desserts?: number; spice_level?: 0|1|2; kcal: number; protein_g: number; tag?: string | null; image_url?: string | null; is_available?: boolean;
  /* Module 9 */
  ingredients?: string;      // default ""
  allergens?: Allergen[];    // default []
}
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
export interface PlanResponse { plan_id: number; source: "ai" | "rules"; note: string | null; tight_budget: boolean; inputs: PlannerInputs; trays: Tray[];
  guardrails: Guardrails;   // input flags only; output: []
}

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
  /* Module 8: AI menu search */
  search_count: number;
  search_conversion_rate: number;                       // searches with ≥1 added item / searches, 0..1
  top_searches: { query: string; count: number; converted: number }[];   // by normalized query, top 10
  unanswered_searches: { query: string; count: number }[];               // zero results, top 10
  /* Module 9 */
  knowledge_answer_rate: number;    // searches with ≥1 source / searches, 0..1
  /* Module 9b */
  blocked_searches: number;
  jev_filtered_rate: number;        // share of searches where Jev dropped ≥1 candidate
  /* Guardrails */
  guardrail_blocked: number;
  pii_redacted: number;
  output_corrections: number;       // searches where any output flag fired
}

/* Module 8 — AI menu search. */
export type ItemKind = "main" | "combo" | "drink" | "side" | "dessert";
export interface SearchFilters {
  is_veg: boolean | null;        // true = veg only, false = non-veg only
  max_price: number | null;      // rupees, compared with item price incl. GST
  max_kcal: number | null;
  min_protein: number | null;    // grams
  spice: "love" | "avoid" | null;
  kinds: ItemKind[];             // empty = any
  categories: string[];          // matched category names, empty = any
  relaxed: string[];             // which filters were relaxed, e.g. ["max_price"]
  /* Module 9 */
  exclude_allergens: Allergen[];
  jain: boolean;
}
export interface SearchResult { item_id: number; reason: string; score: number; }   // reason ≤ 90 chars
export interface SearchResponse {
  search_id: number;
  source: "ai" | "rules";
  answer: string;                // 1–2 short sentences
  filters: SearchFilters;
  results: SearchResult[];       // 0–6, best first (AI picks first, then remaining retrieved items)
  suggestions: string[];         // 0–3 short follow-up queries
  /* Module 9 */
  sources: KnowledgeSource[];                       // 0–4, in the order used
  retrieval: { mode: "hybrid" | "keyword"; embedder: string };   // e.g. "voyage:voyage-3.5-lite", "hash:v1"
  /* Module 9b */
  relevance: Relevance;
  /* Guardrails */
  guardrails: Guardrails;
}

/* Guardrails — contract additions (additive). An older backend may omit `guardrails`: read it with guardrailsOf(). */
export type GuardrailFlag = "pii_redacted" | "injection_pattern" | "abusive" | "ungrounded_price" | "false_allergen_claim" | "ungrounded_item" | "output_sanitised";
export interface Guardrails { input: GuardrailFlag[]; output: GuardrailFlag[]; blocked: boolean; }

/* Module 9b — Jev relevance filter and safety gates. */
export interface RelevanceScore { kind: "item" | "chunk"; id: number; label: string; p: number; kept: boolean; }   // label "I3" / "C2"
export interface Relevance {
  provider: "jev" | "none";
  model: string | null;          // e.g. "jev-latest"
  tau: number;
  answerable: number | null;
  injection: number | null;      // max(passage injection, query injection)
  blocked: boolean;
  scores: RelevanceScore[];      // every candidate Jev scored, in label order; [] when provider "none"
}

/* Module 9 — hybrid RAG + knowledge base. */
export type Allergen = "milk" | "egg" | "gluten" | "nuts" | "peanuts" | "soy" | "sesame" | "mustard" | "onion_garlic";
export interface KnowledgeSource { chunk_id: number; document_id: number; title: string; kind: KbKind; snippet: string; }  // snippet ≤ 240 chars
export type KbKind = "faq" | "policy" | "allergen" | "ingredients" | "offer" | "other";
export interface KbDocumentIn { title: string; kind: KbKind; body: string; is_active?: boolean; }
export interface KbDocumentOut extends Required<KbDocumentIn> { id: number; store_id: number; source_filename: string | null; chunk_count: number; indexed_chunks: number; updated_at: string; }
export interface KnowledgeStatus { embedder: { provider: string; model: string; dim: number; semantic: boolean }; items_total: number; items_indexed: number; documents: number; chunks_total: number; chunks_indexed: number;
  /** NOT in the 9b contract (frontend proposal): lets the status bar show "Relevance filter: …" before any preview. Optional; read defensively. */
  relevance?: { provider: "jev" | "none"; model: string | null; tau: number };
}
export interface ReindexResult { items: number; chunks: number; embedder: string; }
