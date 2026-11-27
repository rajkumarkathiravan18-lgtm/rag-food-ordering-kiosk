# INITIAL.md: Crunchbox Kiosk product definition

> Product definition for Crunchbox Kiosk. The implementation blueprints built from it are in [`PRPs/`](PRPs/).

---

## PRODUCT

**Name:** Crunchbox Kiosk

**Description:** A budget-first, AI-assisted self-ordering kiosk for quick-service restaurants (fried chicken, burgers, cafés) in India. A customer says or taps "₹1200, 4 of us, 1 veg, high protein" and the kiosk builds 3 ready-made trays that fit the budget, cover every person (veg/non-veg, a main and a drink each), respect calorie or protein goals, and apply the store's offers. The customer picks a tray, edits it, pays, and gets a token.

**Who it's for:**
- **Restaurant owners / managers** (paying customers): manage menu, nutrition, offers and kiosks; see what sells and how much the AI planner lifts order value.
- **Diners** (kiosk users, no login): families, office teams, gym-goers, solo diners.

**Type:** SaaS (multi-tenant: one account → many stores → many kiosks)

**Reference prototype:** single-page kiosk already validated in a clickable demo (Start → 3-step planner → Trays → Menu → Review → Token). Recreate its flow and UX copy.

---

## TECH STACK

| Layer | Choice |
|-------|--------|
| Backend | FastAPI + Python |
| Frontend | React + TypeScript + Vite |
| Database | PostgreSQL |
| Auth | JWT + Google OAuth (owners/staff only; kiosk uses a device key) |
| UI | Tailwind + Framer Motion |
| AI | Anthropic Claude API via backend only (`claude-opus-5-5`, low effort for kiosk speed, server-side refusal fallback; set by env `AI_MODEL`); rule-based planner as fallback |
| Payments | None for MVP (UPI / card / pay-at-counter recorded as a method, no gateway). Razorpay in v2 |

---

## MODULES

### Module 1: Authentication (Built-in)

**Models:** User, RefreshToken

**Endpoints:**
- POST /auth/register, /auth/login, /auth/refresh
- GET /auth/me, /auth/google

**Pages:** /login, /register, /profile

**Roles:** `owner` (everything), `staff` (orders + menu availability only)

---

### Module 2: Stores & Kiosks

**Description:** An owner creates stores (tax, currency, branding) and registers kiosk devices. Each kiosk gets a device key used by the public kiosk app.

**Models:**
```
Store:
  - id, owner_id (FK User)
  - name: str, slug: str (unique)
  - gst_rate: decimal (default 0.05)
  - brand_color: str, logo_url: str | null
  - points_per_rupee: decimal (default 0.1)   # loyalty: 1 point per ₹10
  - idle_reset_seconds: int (default 150)
  - created_at, updated_at

Kiosk:
  - id, store_id (FK Store)
  - name: str
  - device_key_hash: str        # key shown once on creation
  - is_active: bool, last_seen_at: datetime | null
  - created_at, updated_at
```

**Endpoints:**
```
GET    /api/stores                     - List my stores
POST   /api/stores                     - Create
GET    /api/stores/{id}                - Get one
PUT    /api/stores/{id}                - Update
DELETE /api/stores/{id}                - Delete
GET    /api/stores/{id}/kiosks         - List kiosks
POST   /api/stores/{id}/kiosks         - Register kiosk (returns device key once)
PUT    /api/kiosks/{id}                - Rename / deactivate
POST   /api/kiosks/{id}/rotate-key     - New device key
```

**Pages:**
```
/stores                 - List
/stores/new             - Create
/stores/{id}            - Detail (settings, kiosks, kiosk link + key)
/stores/{id}/edit       - Edit
```

---

### Module 3: Menu & Nutrition

**Description:** Per-store menu with the data the planner needs: price, MRP (for "You save"), veg flag, how many people a main serves, drinks/sides/desserts included, spice level, kcal and protein. Staff can mark items sold out instantly.

**Models:**
```
Category:
  - id, store_id (FK)
  - name: str, sort_order: int
  - created_at, updated_at

MenuItem:
  - id, store_id (FK), category_id (FK)
  - name: str, description: str
  - price: decimal, mrp: decimal | null
  - is_veg: bool
  - serves: decimal (main portions, e.g. 3.5 for an 8pc bucket; 0 if not a main)
  - drinks: int, sides: decimal, desserts: int   # contents counted by the planner
  - spice_level: int (0-2)
  - kcal: int, protein_g: int
  - tag: str | null   # "Bestseller", "New", "High protein"
  - image_url: str | null
  - is_available: bool
  - created_at, updated_at
```

**Endpoints:**
```
GET    /api/stores/{id}/categories        - List
POST   /api/stores/{id}/categories        - Create
PUT    /api/categories/{id}               - Update / reorder
DELETE /api/categories/{id}               - Delete
GET    /api/stores/{id}/items             - List (filter: category, veg, available)
POST   /api/stores/{id}/items             - Create
GET    /api/items/{id}                    - Get one
PUT    /api/items/{id}                    - Update
PATCH  /api/items/{id}/availability       - Sold out / back in stock (staff)
DELETE /api/items/{id}                    - Delete
POST   /api/stores/{id}/items/import      - Bulk import from CSV
```

**Pages:**
```
/stores/{id}/menu             - List with category tabs, sold-out toggles
/stores/{id}/menu/new         - Create item
/stores/{id}/menu/{item}/edit - Edit item (incl. nutrition)
/stores/{id}/menu/import      - CSV import
```

---

### Module 4: Offers

**Description:** Spend-threshold offers applied automatically on the kiosk, e.g. ₹799+ → 2 free Soft Serves; ₹4,999+ → a free Soft Serve per group member. Shown on the start screen, on trays, and as a "add ₹X more" progress bar at review.

**Models:**
```
Offer:
  - id, store_id (FK)
  - title: str               # "Free Large Cola"
  - min_total: decimal       # incl. GST
  - gift_item_id: FK MenuItem | null
  - gift_qty: int
  - per_member: bool         # qty multiplied by group size
  - is_active: bool, starts_at, ends_at: datetime | null
  - created_at, updated_at
```

**Endpoints:**
```
GET    /api/stores/{id}/offers   - List
POST   /api/stores/{id}/offers   - Create
PUT    /api/offers/{id}          - Update
DELETE /api/offers/{id}          - Delete
```

**Pages:**
```
/stores/{id}/offers           - List
/stores/{id}/offers/new       - Create
/stores/{id}/offers/{id}/edit - Edit
```

---

### Module 5: Kiosk App + AI Meal Planner (public, device-key auth)

**Description:** The customer-facing kiosk. No customer login. Authenticated with header `X-Kiosk-Key`. All prices, totals and offers are computed on the server; the client never sends prices.

**Planner rules (must match the prototype):**
- Inputs: budget (incl. GST), people, vegetarians, goal (`any` | `protein` | `calorie` + kcal cap per person), spice (`love` | `avoid` | none), optional free text.
- Free text is parsed into those fields (e.g. "Team of 15, budget ₹25000, 4 people are veg", "₹1000 for 2 of us, high protein please", "under 700 calories each"). Use the LLM, with a regex parser fallback.
- Returns up to 3 distinct trays: Best value, Biggest feast, Try something new (goal-aware titles/pitches). First tray is "Recommended".
- Every person gets a main and a drink before anything else; vegetarians get veg mains; money for one drink per person is reserved while choosing mains.
- Never exceed budget. Generous budgets (> ~₹500/person) are NOT padded; show how much stays in budget.
- Calorie goal: hard cap on kcal per person. Protein goal: favour protein per kcal and per rupee.
- If the recommended tray can't cover everyone, replace it with a plain value tray titled "Everyone covered" and return a `tight_budget` flag.
- LLM output is validated server-side: unknown item ids dropped, quantities clamped, tray trimmed to budget. On any LLM error/timeout (8 s), fall back to the rule-based planner. Response says `source: "ai" | "rules"`.
- Per tray: items, total, per-person cost, stays-in-budget, savings vs MRP, coverage checks (veg mains, non-veg, drinks), kcal and protein per person, unlocked offers.

**Models:**
```
PlanRequest (analytics log):
  - id, store_id (FK), kiosk_id (FK)
  - raw_text: str | null
  - budget: decimal, people: int, vegetarians: int
  - goal: str, kcal_cap: int | null, spice: str | null
  - source: str ("ai" | "rules"), latency_ms: int
  - trays_json: jsonb
  - chosen_tray_index: int | null
  - created_at, updated_at
```

**Endpoints:**
```
GET    /api/kiosk/config              - Store branding, categories, available items, active offers
POST   /api/kiosk/parse               - Free text → planner fields
POST   /api/kiosk/plan                - Planner fields (+ optional text) → trays
POST   /api/kiosk/plan/{id}/choose    - Record which tray was chosen
POST   /api/kiosk/quote               - Cart (item ids + qty) → server totals, GST, savings, offers, next-offer gap, nutrition
```

**Pages (kiosk app, route `/k/{store_slug}`):**
```
/k/{slug}           - Start: "Hungry? Let's build your perfect tray." Dine in / Takeaway, Plan my meal / Browse menu, today's offers
/k/{slug}/plan      - 3 steps: How much would you like to spend? → Who's eating? → Any food goal? (+ "or just tell us" box with tap-to-use example cards)
/k/{slug}/trays     - Trays with summary chips (each "Change"), facts, coverage checks, Choose this tray (Replace / Add if cart not empty)
/k/{slug}/menu      - Search, Veg only / High protein filters, category tabs, item detail sheet with nutrition
/k/{slug}/review    - Edit quantities with Undo, offer progress + suggested add-on, per-person nutrition, payment method, place order
/k/{slug}/done      - Token, 3 next steps, auto-reset countdown
```

**Kiosk UX requirements:**
- Header: logo (home), budget meter ("₹40 left of ₹1,200"), Dine in/Takeaway toggle, large-text toggle, Start over (with confirm).
- Back button on Trays, Menu and Review that names its target ("← Back to trays") and remembers the path.
- Persistent cart bar (items, total, budget left) on Start/Plan/Trays/Menu.
- Idle check: "Still ordering?" modal after `idle_reset_seconds`, then clear.
- Accessibility: 48px+ tap targets, keyboard support, focus management on screen change, aria-live cart announcements, light and dark themes, reduced motion.

---

### Module 6: Orders & Kitchen Display

**Description:** Orders placed at the kiosk, with a token. Staff see a live kitchen/counter board and move orders through statuses.

**Models:**
```
Order:
  - id, store_id (FK), kiosk_id (FK), plan_request_id (FK | null)
  - token: str (e.g. "D-42" dine in, "T-17" takeaway; daily sequence per store)
  - order_type: str ("dine_in" | "takeaway")
  - payment_method: str ("upi" | "card" | "counter")
  - payment_status: str ("paid" | "pending")
  - status: str ("new" | "preparing" | "ready" | "collected" | "cancelled")
  - people: int | null, budget: decimal | null, goal: str | null
  - subtotal, gst, total, saved: decimal
  - points_earned: int
  - created_at, updated_at

OrderItem:
  - id, order_id (FK), menu_item_id (FK)
  - name_snapshot: str, unit_price: decimal, qty: int
  - is_free_gift: bool
  - created_at, updated_at
```

**Endpoints:**
```
POST   /api/kiosk/orders               - Place order (kiosk key; server re-quotes the cart)
GET    /api/kiosk/orders/{token}       - Order status for the token screen
GET    /api/stores/{id}/orders         - List (filter: status, date) (staff)
GET    /api/orders/{id}                - Get one (staff)
PATCH  /api/orders/{id}/status         - preparing / ready / collected / cancelled (staff)
```

**Pages:**
```
/stores/{id}/orders         - Live board (columns by status, auto-refresh)
/stores/{id}/orders/{id}    - Order detail
/k/{slug}/board             - Public "token ready" screen for the counter TV
```

---

### Module 8: AI menu search (RAG) for normal ordering

**Description:** Diners who browse the menu instead of using the planner can ask in their own words ("spicy veg under ₹200", "something light", "high protein drink", "kuch meetha") and get matching items with a one-line reason each, ready to add. Retrieval runs over the store's live menu (BM25 + parsed filters); Claude writes the answer and picks only from the retrieved items; a rule-based answer is used when AI is off or fails. Owners see what customers asked for and what had no match.

**Models:** SearchQuery (store_id, kiosk_id, query, normalized, filters_json, result_ids, source, latency_ms, added_item_ids)

**Endpoints:** POST /api/kiosk/search, POST /api/kiosk/search/{id}/added; analytics gains search stats

**Spec:** `PRPs/module-8-menu-search-prp.md`

---

### Module 9: Hybrid RAG + Knowledge base

**Description:** Menu search becomes hybrid: keyword BM25 plus semantic vector search (PostgreSQL + pgvector, Voyage AI embeddings with an offline fallback), fused with Reciprocal Rank Fusion. Owners add a knowledge base (FAQs, allergen guide, Jain options, timings, payment and offer terms; typed or uploaded as .txt/.md/.pdf) and item ingredients/allergens. The kiosk assistant answers questions from that knowledge with cited sources, filters by allergens and Jain needs, and always adds an allergy safety line.

**Models:** ItemEmbedding, KbDocument, KbChunk; MenuItem gains ingredients + allergens

**Spec:** `PRPs/module-9-hybrid-knowledge-rag-prp.md`

---

### Module 7: Dashboard

**Pages:** /dashboard, /settings

**Dashboard shows (per store, date range):**
- Orders, revenue, average order value (AOV)
- AOV with planner vs without planner (the product's main selling point)
- Planner use rate, tray acceptance rate, AI vs rules share, average planner latency
- Offer unlock rate and "add ₹X more" nudge conversion
- Top items, veg vs non-veg mix, goal mix (any / protein / calorie)

---

## MVP SCOPE

Must Have:
- [x] User registration/login (owners, staff)
- [ ] Stores + kiosk device keys
- [ ] Menu with nutrition + sold-out toggle + CSV import
- [ ] Spend-threshold offers
- [ ] Kiosk app: start, 3-step planner, free-text planning, trays, menu, review, token
- [ ] AI planner with validated output and rule-based fallback
- [ ] Orders with tokens + live staff board
- [ ] Dashboard with planner vs non-planner AOV
- [ ] AI menu search (RAG) on the menu screen, with search insights for owners
- [ ] Hybrid RAG (pgvector + BM25) and a store knowledge base with cited answers

Later (v2):
- [ ] Razorpay UPI / card payments
- [ ] Hindi / Tamil kiosk UI and AI replies
- [ ] Voice ordering
- [ ] Loyalty accounts by phone number

---

## ACCEPTANCE CRITERIA

- [ ] Owners can register, login, and CRUD stores, kiosks, categories, menu items and offers
- [ ] Staff can mark items sold out and move orders through statuses
- [ ] Kiosk endpoints reject requests without a valid, active device key
- [ ] Planner: for "₹1200, 4 people, 1 veg" the recommended tray covers 4 mains (≥1 veg) and 4 drinks within ₹1,200 incl. GST
- [ ] Planner: for "Team of 15, budget ₹25000, 4 veg" the recommended tray feeds all 15 and does not try to spend the whole ₹25,000
- [ ] Planner: calorie goal trays never exceed the kcal cap per person; no tray ever exceeds budget
- [ ] Planner returns trays within 10 s; falls back to rules when the AI fails, with `source: "rules"`
- [ ] Server-side quote is the only source of prices, GST, savings and offers
- [ ] Placing an order returns a token; the token appears on the staff board and the counter screen
- [ ] Dashboard shows AOV with vs without planner
- [ ] Kiosk passes keyboard-only use and WCAG AA contrast in light and dark themes
- [ ] 80%+ test coverage (planner rules covered by unit tests)
- [ ] Docker builds successfully

---

## ENVIRONMENT (in addition to CLAUDE.md)

```env
ANTHROPIC_API_KEY=xxx
AI_MODEL=claude-opus-5-5
AI_EFFORT=low
AI_TIMEOUT_SECONDS=8
```

---

## STATUS

Built. Blueprints: [`PRPs/`](PRPs/). How to run: [README](README.md).
