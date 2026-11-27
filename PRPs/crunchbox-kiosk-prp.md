# PRP: Crunchbox Kiosk

> Implementation blueprint for parallel agent execution. Source: `INITIAL.md`. UX reference: `docs/prototype/kiosk.html` (working single-file prototype; its planner logic, copy and screens are the spec for the kiosk).

---

## METADATA

| Field | Value |
|-------|-------|
| **Product** | Crunchbox Kiosk |
| **Type** | Multi-tenant SaaS (owner → stores → kiosks) |
| **Version** | 1.0 |
| **Created** | 2026-11-27 |
| **Complexity** | High |

---

## PRODUCT OVERVIEW

**Description:** Budget-first, AI-assisted self-ordering kiosk for Indian quick-service restaurants. Diners describe budget, group and diet; the kiosk builds 3 trays that fit. Owners manage menu, nutrition, offers, kiosks, orders and analytics.

**Value proposition:** Higher average order value and faster group ordering. The dashboard proves it: AOV with planner vs without.

**MVP scope:** stores + kiosk keys, menu with nutrition, offers, kiosk app (planner, trays, menu, review, token), AI planner with rule fallback, orders + live board, analytics dashboard.

---

## TECH STACK

| Layer | Technology | Skill Reference |
|-------|------------|-----------------|
| Backend | FastAPI + Python 3.11+ (sync SQLAlchemy 2.0 sessions, `def`/`async def` routes per skill) | skills/BACKEND.md |
| Frontend | React 18 + TypeScript + Vite, react-router-dom, @tanstack/react-query, axios | skills/FRONTEND.md |
| Database | PostgreSQL 16 + SQLAlchemy + Alembic | skills/DATABASE.md |
| Auth | JWT (python-jose) + bcrypt (passlib) + Google OAuth; kiosk device keys | skills/BACKEND.md |
| UI | Tailwind CSS 3 + Framer Motion | skills/FRONTEND.md |
| AI | `anthropic` Python SDK, `AsyncAnthropic`, model `claude-opus-5-5`, effort `low` | this file § AI |
| Testing | pytest + pytest-cov (Postgres), Vitest + React Testing Library | skills/TESTING.md |
| Deployment | Docker + docker-compose + GitHub Actions | skills/DEPLOYMENT.md |

**Conventions (binding for all agents):**
- All API routes are under the prefix **`/api/v1`**. Health check: `GET /health` (no prefix) → `{"status":"ok"}`.
- JSON is snake_case. Money is a JSON number in rupees (2 decimals max). `total` is rounded to whole rupees: `total = round(subtotal + gst)` (as in the prototype).
- Errors: `{"detail": "<message>", "code": "<CODE>"}` with proper HTTP status (400 validation, 401, 403, 404, 409).
- Timestamps ISO 8601 UTC.
- No `print`, no `console.log`, no `any`, no inline styles, no hardcoded secrets.

---

## DATABASE MODELS

All tables have `id` (int PK), `created_at`, `updated_at` (TimestampMixin).

| Model | Fields |
|-------|--------|
| **User** | email (unique), hashed_password (nullable for Google), full_name, role (`owner`\|`staff`), store_id (FK stores, nullable; set for staff), is_active, google_id (unique, nullable) |
| **RefreshToken** | user_id FK, token_hash (unique), expires_at, revoked (bool) |
| **Store** | owner_id FK users, name, slug (unique, lowercase, `^[a-z0-9-]{3,40}$`), gst_rate (Numeric(4,3), default 0.05), brand_color (default `#F2A007`), logo_url null, points_per_rupee (Numeric(5,3), default 0.1), idle_reset_seconds (default 150), token_counter_date (date null), token_counter (int default 0) |
| **Kiosk** | store_id FK, name, key_hash (sha256 hex of secret), is_active, last_seen_at null |
| **Category** | store_id FK, name, sort_order int |
| **MenuItem** | store_id FK, category_id FK, name, description, price Numeric(10,2), mrp Numeric(10,2) null, is_veg, serves Numeric(5,2) default 0, drinks int 0, sides Numeric(5,2) 0, desserts int 0, spice_level int 0..2, kcal int, protein_g int, tag null, image_url null, is_available default true |
| **Offer** | store_id FK, title, min_total Numeric(10,2), gift_item_id FK menu_items null, gift_qty int default 1, per_member bool, is_active, starts_at null, ends_at null |
| **PlanRequest** | store_id FK, kiosk_id FK, raw_text null, budget, people, vegetarians, goal, kcal_cap null, spice null, source (`ai`\|`rules`), latency_ms, trays_json (JSONB), chosen_tray_index null |
| **Order** | store_id FK, kiosk_id FK, plan_request_id FK null, token, order_type (`dine_in`\|`takeaway`), payment_method (`upi`\|`card`\|`counter`), payment_status (`paid`\|`pending`), status (`new`\|`preparing`\|`ready`\|`collected`\|`cancelled`), people null, budget null, goal null, subtotal, gst, total, saved, points_earned |
| **OrderItem** | order_id FK, menu_item_id FK, name_snapshot, unit_price, qty, is_free_gift |

Indexes: store_id on every store-owned table; (store_id, status) on orders; (store_id, created_at) on orders and plan_requests.

---

## API CONTRACT (authoritative for backend AND frontend)

TypeScript shapes below; backend Pydantic schemas must match field-for-field.

### Shared types

```ts
type Role = "owner" | "staff";
type Goal = "any" | "protein" | "calorie";
type Spice = "love" | "avoid" | null;
type OrderType = "dine_in" | "takeaway";
type PaymentMethod = "upi" | "card" | "counter";
type OrderStatus = "new" | "preparing" | "ready" | "collected" | "cancelled";

interface UserOut { id: number; email: string; full_name: string | null; role: Role; store_id: number | null; is_active: boolean; created_at: string; }
interface TokenPair { access_token: string; refresh_token: string; token_type: "bearer"; }

interface StoreIn { name: string; slug: string; gst_rate?: number; brand_color?: string; logo_url?: string | null; points_per_rupee?: number; idle_reset_seconds?: number; }
interface StoreOut extends Required<StoreIn> { id: number; created_at: string; }
interface KioskOut { id: number; store_id: number; name: string; is_active: boolean; last_seen_at: string | null; created_at: string; }
interface KioskCreated extends KioskOut { device_key: string; }   // shown once: "<kiosk_id>.<secret>"

interface CategoryIn { name: string; sort_order?: number; }
interface CategoryOut { id: number; store_id: number; name: string; sort_order: number; }
interface MenuItemIn { category_id: number; name: string; description: string; price: number; mrp?: number | null; is_veg: boolean; serves?: number; drinks?: number; sides?: number; desserts?: number; spice_level?: 0|1|2; kcal: number; protein_g: number; tag?: string | null; image_url?: string | null; is_available?: boolean; }
interface MenuItemOut extends Required<MenuItemIn> { id: number; store_id: number; }
interface OfferIn { title: string; min_total: number; gift_item_id: number | null; gift_qty?: number; per_member?: boolean; is_active?: boolean; starts_at?: string | null; ends_at?: string | null; }
interface OfferOut extends Required<OfferIn> { id: number; store_id: number; }

interface CartLine { item_id: number; qty: number; }   // qty 1..60
interface PlannerInputs { budget: number; people: number; vegetarians: number; goal: Goal; kcal_cap: number | null; spice: Spice; }

interface QuoteLine { item_id: number; name: string; is_veg: boolean; unit_price: number; mrp: number | null; qty: number; line_total: number; kcal: number; protein_g: number; }
interface Gift { offer_id: number; title: string; item_id: number | null; qty: number; }
interface NextOffer { offer_id: number; title: string; min_total: number; gap: number; suggested_item_id: number | null; }
interface Quote {
  lines: QuoteLine[]; gifts: Gift[];
  subtotal: number; gst: number; total: number; saved: number;
  people: number; per_person: number; budget: number | null; budget_left: number | null;
  next_offer: NextOffer | null;
  kcal_per_person: number; protein_per_person: number;
  points: number;
}
interface Coverage { people: number; vegetarians: number; veg_mains: number; nonveg_mains: number; drinks: number; desserts: number; veg_ok: boolean; nonveg_ok: boolean; drinks_ok: boolean; }
interface Tray { title: string; badge: string; pitch: string; recommended: boolean; lines: CartLine[]; quote: Quote; coverage: Coverage; }
interface PlanResponse { plan_id: number; source: "ai" | "rules"; note: string | null; tight_budget: boolean; inputs: PlannerInputs; trays: Tray[]; }

interface KioskConfig {
  store: { name: string; slug: string; brand_color: string; logo_url: string | null; gst_rate: number; idle_reset_seconds: number; points_per_rupee: number; };
  categories: CategoryOut[]; items: MenuItemOut[];   // available items only
  offers: OfferOut[];                                // active, in date window, sorted by min_total
}
interface OrderItemOut { menu_item_id: number; name_snapshot: string; unit_price: number; qty: number; is_free_gift: boolean; }
interface OrderOut { id: number; token: string; status: OrderStatus; order_type: OrderType; payment_method: PaymentMethod; payment_status: "paid" | "pending"; people: number | null; budget: number | null; goal: Goal | null; subtotal: number; gst: number; total: number; saved: number; points_earned: number; eta_minutes: number; items: OrderItemOut[]; created_at: string; }
interface Board { preparing: string[]; ready: string[]; }
interface Analytics {
  orders: number; revenue: number; aov: number;
  aov_with_planner: number | null; aov_without_planner: number | null;
  planner_use_rate: number; tray_acceptance_rate: number; ai_share: number; avg_planner_latency_ms: number | null;
  offer_unlock_rate: number; veg_share: number;
  goal_mix: { any: number; protein: number; calorie: number };
  top_items: { item_id: number; name: string; qty: number; revenue: number }[];
  daily: { date: string; orders: number; revenue: number }[];
}
```

### Module 1: Auth — `/api/v1/auth`

| Method | Path | Body → Response |
|--------|------|-----------------|
| POST | /auth/register | `{email, password (min 8), full_name}` → 201 `UserOut` (role owner) |
| POST | /auth/login | form-data `username`,`password` (OAuth2PasswordRequestForm) → `TokenPair` |
| POST | /auth/refresh | `{refresh_token}` → `TokenPair` (rotates; old one revoked) |
| POST | /auth/logout | `{refresh_token}` → 204 |
| GET | /auth/me | → `UserOut` |
| GET | /auth/google | → 307 redirect to Google (503 `OAUTH_DISABLED` if not configured) |
| GET | /auth/google/callback | → 307 to `{FRONTEND_URL}/oauth#access_token=..&refresh_token=..` |

Access token 30 min, refresh 14 days. Owners see their own stores. Staff (`store_id` set) may only: list/read their store, toggle item availability, read orders and change order status. Everything else → 403.

### Module 2: Stores & Kiosks (owner)

| Method | Path | Notes |
|--------|------|-------|
| GET/POST | /stores | list mine / create (`StoreIn` → `StoreOut`, 409 `SLUG_TAKEN`) |
| GET/PUT/DELETE | /stores/{id} | |
| POST | /stores/{id}/seed-demo | loads the prototype's sample menu (42 items, 11 categories, nutrition) + 3 offers into an empty store; 409 if menu not empty → `{categories, items, offers}` counts |
| GET/POST | /stores/{id}/staff | list / create staff `{email,password,full_name}` → `UserOut` |
| GET/POST | /stores/{id}/kiosks | list `KioskOut[]` / create `{name}` → `KioskCreated` |
| PUT | /kiosks/{id} | `{name?, is_active?}` → `KioskOut` |
| POST | /kiosks/{id}/rotate-key | → `KioskCreated` |

### Module 3: Menu (owner; staff only availability)

| Method | Path | Notes |
|--------|------|-------|
| GET/POST | /stores/{id}/categories | |
| PUT/DELETE | /categories/{id} | delete → 409 `CATEGORY_NOT_EMPTY` if items exist |
| GET/POST | /stores/{id}/items | GET filters: `category_id`, `is_veg`, `is_available`, `q` |
| GET/PUT/DELETE | /items/{id} | |
| PATCH | /items/{id}/availability | `{is_available}` (staff allowed) |
| POST | /stores/{id}/items/import | multipart CSV; header `category,name,description,price,mrp,is_veg,serves,drinks,sides,desserts,spice_level,kcal,protein_g,tag`; creates missing categories → `{created, errors:[{row, message}]}` |

### Module 4: Offers (owner)

GET/POST `/stores/{id}/offers`, PUT/DELETE `/offers/{id}`.

### Module 5: Kiosk API — header `X-Kiosk-Key: <kiosk_id>.<secret>`

Missing/invalid/inactive key → 401 `KIOSK_KEY_INVALID`. Every call updates `last_seen_at`. Rate limit: 60 req/min per kiosk (in-memory is fine) → 429.

| Method | Path | Body → Response |
|--------|------|-----------------|
| GET | /kiosk/config | → `KioskConfig` |
| POST | /kiosk/parse | `{text}` → `PlannerInputs` (regex parser; defaults budget 1200, people 4, vegetarians 1 only for fields not found… see planner) |
| POST | /kiosk/plan | `{text?, budget?, people?, vegetarians?, goal?, kcal_cap?, spice?, order_type}` → `PlanResponse` |
| POST | /kiosk/plan/{plan_id}/choose | `{tray_index}` → 204 |
| POST | /kiosk/quote | `{lines: CartLine[], people?, budget?}` → `Quote` |
| POST | /kiosk/orders | `{lines, order_type, payment_method, people?, budget?, goal?, plan_id?}` → 201 `OrderOut` |
| GET | /kiosk/orders/{token} | today's order with that token → `OrderOut` |

Public (no auth): `GET /public/stores/{slug}/board` → `Board` (today's orders: `new`+`preparing` → preparing, `ready` → ready).

**Server is the only source of prices.** Quote/order ignore any client price. Unknown or unavailable item → 400 `ITEM_UNAVAILABLE` with the item id.

### Module 6: Orders (owner + staff)

| Method | Path | Notes |
|--------|------|-------|
| GET | /stores/{id}/orders | filters `status`, `date` (YYYY-MM-DD, default today) → `OrderOut[]` newest first |
| GET | /orders/{id} | |
| PATCH | /orders/{id}/status | `{status}`; allowed transitions: new→preparing→ready→collected; any except collected → cancelled; else 409 `BAD_TRANSITION` |

Token: per store per day counter; `D-07` (dine in) / `T-12` (takeaway), zero-padded to 2. payment upi/card → `paid` (simulated), counter → `pending`. `eta_minutes = min(25, 8 + ceil(total_qty/4))`. Points = floor(total × points_per_rupee).

### Module 7: Analytics (owner)

`GET /stores/{id}/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD` (default last 7 days) → `Analytics`. Cancelled orders excluded. "With planner" = order has plan_request_id. Rates are 0..1.

---

## PRICING, OFFERS & PLANNER RULES (backend `services/pricing.py`, `services/planner.py`, `services/text_parser.py`)

**Quote:** subtotal = Σ price×qty; gst = subtotal × store.gst_rate; total = round(subtotal+gst); saved = Σ (mrp−price)×qty where mrp set; per_person = total/people (people default 1); budget_left = budget − total if budget given. Gifts: every active offer with total ≥ min_total; qty = gift_qty × (people if per_member else 1). next_offer: lowest active offer with min_total > total; gap = min_total − total; suggested_item_id = cheapest available item whose price×(1+gst) ≥ gap, only when gap ≤ 300. Nutrition per person = Σ kcal×qty / people, Σ protein×qty / people (gifts excluded). points = floor(total × points_per_rupee).

**Rule-based planner = exact port of `localPlans(goalW)` and `parseText` in `docs/prototype/kiosk.html`** (read that code). Mapping: `m.serves→serves`, `m.drinks→drinks`, `m.side→sides`, `m.dessert→desserts`, `m.spicy→spice_level`, `m.p→protein_g`, `m.mrp→mrp`, `m.veg→is_veg`. Use only the store's available items. Differences from the prototype:
- the drink reserve uses the store's cheapest available standalone drink price instead of the hardcoded 69;
- "skip Soft Serve when the per-member offer applies" becomes: skip the per-member offer's gift item when total×(1+gst) would reach that offer;
- `Math.random()` in the variety score → `random.Random(seed)` seeded from the request so tests are deterministic.
Keep: goal bonuses, the 3 strategies (Best value / Biggest feast / Try something new), the main + drink for everyone first, the reserve, `perItemCap = max(2, ceil(P/3))`, kcal cap, recommended-tray fallback to "Everyone covered" when the first tray leaves anyone without a main or drink, de-duplication of identical trays, goal-aware pitches. `tight_budget` = every tray fails coverage.

**AI planner (`services/ai_planner.py`):**
- `AsyncAnthropic(timeout=settings.AI_TIMEOUT_SECONDS, max_retries=1)`; skip AI entirely (source `rules`) when `ANTHROPIC_API_KEY` is unset.
- Call `client.beta.messages.create(model=settings.AI_MODEL, max_tokens=16000, betas=["server-side-fallback-2026-07-01"], fallbacks="default", output_config={"effort": settings.AI_EFFORT, "format": {"type": "json_schema", "schema": <AIPlanOut JSON schema, additionalProperties false, all fields required>}}, system=<rules>, messages=[{"role":"user","content": <customer text + resolved inputs + menu JSON + offers>}])`. If the installed SDK rejects `fallbacks`/`betas`, fall back to `client.messages.create` with the same `output_config` (log once).
- Check `stop_reason`: on `refusal` or `max_tokens` → use rules. Read the first `text` block, `json.loads`, validate with Pydantic `AIPlanOut {greeting: str, tip: str, plans: [{title, badge, pitch, items: [{id: int, qty: int}]}]}`.
- Prompt content = the prompt in the prototype's `runPlans` (same rules: veg servings, main + drink each, combos preferred, never exceed budget, don't pad generous budgets, 3 distinct plans, recommended first, plain short sentences).
- Validate: drop unknown/unavailable ids, clamp qty 1..60, trim cheapest-first until subtotal×(1+gst) ≤ budget, drop empty trays, max 3. If none survive → rules.
- Catch the SDK error chain (`anthropic.RateLimitError`, `anthropic.APIStatusError`, `anthropic.APIConnectionError`, `anthropic.APITimeoutError`) and `ValidationError`/`JSONDecodeError` → rules with a friendly `note`.
- `note` = AI greeting + tip, or "Instant picks from our budget planner." for rules.
- Tests must mock the client (never call the network).

---

## FRONTEND

One Vite app, two areas. Design tokens, fonts (Bricolage Grotesque, DM Sans, JetBrains Mono), colours (light + dark), spacing and every kiosk string come from `docs/prototype/kiosk.html` — port its `:root` tokens into `tailwind.config.ts` as CSS-variable colours, and support dark mode via `prefers-color-scheme`.

### Kiosk app `/k/:slug/*` (no login; device key)
- First visit: "Set up this kiosk" screen asks for the device key; stored in `localStorage` (`crunchbox.kioskKey.<slug>`); `?key=` in the URL is accepted once and stripped. 401 → back to setup with a clear message.
- Routes: `/k/:slug` (Start), `/k/:slug/plan` (3 steps + "or just tell us" with tap-to-use example cards), `/k/:slug/trays`, `/k/:slug/menu`, `/k/:slug/review`, `/k/:slug/done/:token`, `/k/:slug/board` (counter TV, polls every 5 s).
- Recreate the prototype behaviour 1:1: header with budget meter, Dine in/Takeaway toggle, Aa large text, Start over confirm; persistent cart bar; back buttons that name their target and remember the path; summary chips with Change; tray cards (facts grid, coverage checks, collapsible extra items, Choose → Replace/Add modal); menu search + Veg only / High protein filters + category tabs + item sheet with nutrition; review with qty steppers + Undo toast, offer progress with suggested add-on, per-person nutrition, payment method, place order; done screen with token, 3 steps and 45 s auto reset; idle "Still ordering?" modal using `idle_reset_seconds`; focus management and aria-live announcements; reduced motion.
- Cart state in a `KioskContext` (reducer). Totals shown in the UI always come from `POST /kiosk/quote` (debounced 250 ms; optimistic local sum while loading).
- Framer Motion: page transition (fade/slide 12px, 180 ms), disabled under reduced motion.

### Admin app (JWT)
- `/login`, `/register`, `/oauth` (reads hash tokens), `/profile`.
- `/dashboard` (store picker + analytics: KPI tiles, AOV with vs without planner bar, daily revenue line (inline SVG, no chart lib), top items table, goal mix).
- `/stores`, `/stores/new`, `/stores/:id` (settings, kiosks list, "Add kiosk" shows device key once with copy button and the kiosk URL `/k/<slug>?key=<key>`, staff, "Load demo menu" button when empty), `/stores/:id/edit`.
- `/stores/:id/menu` (category tabs, availability toggles, search), `/stores/:id/menu/new`, `/stores/:id/menu/:itemId/edit`, `/stores/:id/menu/import`.
- `/stores/:id/offers`, `/stores/:id/offers/new`, `/stores/:id/offers/:offerId/edit`.
- `/stores/:id/orders` (columns New / Preparing / Ready, poll 5 s, buttons to advance or cancel), `/stores/:id/orders/:orderId`.
- `/settings`.
- Use GlassCard, GradientButton, PageWrapper, AnimatedList from skills/FRONTEND.md, restyled to the Crunchbox tokens (saffron/ink, not purple gradients).

---

## PHASE EXECUTION PLAN

**Phase 1+2 (3 agents in parallel; contract above removes the dependency):**
- BACKEND-AGENT: database models + Alembic migration, foundation, all 7 modules, seed script, backend tests (≥80% coverage) — `backend/`
- FRONTEND-AGENT: Vite foundation, kiosk app, admin app, Vitest tests — `frontend/`
- DEVOPS-AGENT: Dockerfiles, compose (prod + dev), `.env.example`, `.gitignore`, CI — repo root

**Phase 3 (orchestrator):** integration run (backend on Postgres + seeded demo store + frontend build against it, browser walkthrough of the kiosk flow), security/quality review, fixes.

---

## VALIDATION GATES

| Gate | Commands |
|------|----------|
| 1 | `alembic upgrade head`, `npm install`, `docker compose config` |
| 2 | `ruff check backend/`, `npm run lint`, `npm run type-check` |
| 3 | `pytest --cov=app --cov-fail-under=80`, `npm test` |
| Final | backend + frontend running; seed demo; kiosk flow end-to-end in a browser; `curl localhost:8000/health` |

---

## ENVIRONMENT VARIABLES

```env
DATABASE_URL=postgresql://crunchbox:crunchbox@localhost:5432/crunchbox
SECRET_KEY=change-me
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=14
FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000,http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:8000/api/v1/auth/google/callback
ANTHROPIC_API_KEY=
AI_MODEL=claude-opus-5-5
AI_EFFORT=low
AI_TIMEOUT_SECONDS=8
VITE_API_URL=http://localhost:8000
```

---

## NEXT STEP

`/execute-prp PRPs/crunchbox-kiosk-prp.md`
