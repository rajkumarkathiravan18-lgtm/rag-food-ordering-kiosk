# Crunchbox Kiosk

**An AI self-ordering kiosk for Indian quick-service restaurants that plans the meal to your budget.**

A diner types *"₹25,000, team of 15, 4 veg"* (or answers three quick questions) and gets three ready-made trays that fit the budget and give everyone a main and a drink. While browsing the menu, they can ask in their own words, such as *"spicy veg under ₹200"*, *"is the paneer burger egg-free?"* or *"what time do you close?"*, and a hybrid RAG assistant answers from the live menu and the store's own knowledge base, citing its sources. Owners get a multi-store admin app: menu with nutrition and allergens, offers, knowledge base, kiosk devices, a live order board and an analytics dashboard that measures how much the planner lifts the average order.

**Stack:** FastAPI · SQLAlchemy · PostgreSQL + pgvector · React 18 + TypeScript + Vite · Tailwind · Framer Motion · Claude (Anthropic) · Jev (TypeSafe) · Voyage AI embeddings · Docker · GitHub Actions

**Quality:** 546 backend tests (98.7% coverage), 106 frontend tests, a guardrails layer with 45 red-team tests, a DeepEval RAG evaluation suite, ruff + mypy + ESLint + strict TypeScript, CI on every push.

---

## Features

**Kiosk (`/k/:store`)**
- Budget planner: free text ("₹1200, 4 of us, one is veg") or 3 steps (spend, people and vegetarians, food goal: high protein or calorie limit). Returns 3 trays: Best value, Biggest feast and Try something new, with per-person cost, savings, calories, protein and coverage checks (everyone gets a main and a drink; veg mains for vegetarians).
- Team sizes up to 60 and budgets up to ₹2,00,000. Generous budgets are not padded, and the kiosk shows what stays in the budget.
- Menu with search, Veg-only and High-protein filters, item sheets with ingredients, allergens and nutrition.
- **AI menu assistant (hybrid RAG):** answers food and store questions with cited sources; hard filters for veg, price, calories, allergens and Jain; Hinglish ("kuch meetha", "teekha", "thanda").
- Offers applied automatically, an "add ₹X more" nudge, Undo, payment choice (UPI / card / counter), token screen, counter TV board.
- Kiosk UX: budget meter, back buttons that name their target, large-text mode, idle reset, keyboard and screen-reader support, light and dark themes.

**Admin**
- Multi-store owners and staff (JWT + Google OAuth), kiosk device keys.
- Menu CRUD with nutrition, ingredients and allergens, plus CSV import; offers; knowledge base (write or upload `.txt`, `.md`, `.pdf`).
- Live order board; dashboard with average order with vs without the planner, tray acceptance, offer unlocks, veg share, top items, top searches and "no match found" searches.

---

## AI assistant: hybrid RAG with Jev

The menu assistant follows the pipeline from [Rag_with_Jev_AI](https://github.com/Thirumurugan240/Rag_with_Jev_AI):

```
question ─► parse filters (veg, price, kcal, protein, spice, allergens, Jain)
         ─► hybrid retrieval: pgvector similarity + BM25 / Postgres full-text, fused with RRF
            (12 menu items I1… + 8 knowledge passages C1…)
         ─► Jev: one call scores every candidate (calibrated p) + gates: answerable, injection
            keep p ≥ JEV_TAU (0.5); blocked or not answerable → polite reply, no LLM call
         ─► Claude answers from the kept candidates only, citing passages ("From our info")
```

- **Retrieve:** the store's live menu and knowledge base are searched by meaning (vectors in **PostgreSQL + pgvector**, HNSW index) and by keyword, then merged with reciprocal rank fusion `1/(60 + rank)`.
- **Filter:** TypeSafe **Jev** answers yes/no questions with calibrated probabilities: "Menu item I3 matches the request?", "Passage C2 helps answer?", plus *answerable*, *passage injection* and *query injection* gates.
- **Answer:** Claude writes from the kept candidates only; the server validates ids and maps citations to sources. Allergen and Jain filters are never relaxed, and allergy answers always end with a staff-confirmation line.
- **Graceful fallbacks:** no `VOYAGE_API_KEY` → built-in offline embeddings; no `TYPESAFE_API_KEY` → no relevance filter; no `ANTHROPIC_API_KEY` → rule-written answers. Owners see Jev's score for every candidate in **Stores → Knowledge → Try the assistant**.

| Variable | Purpose |
|---|---|
| `EMBEDDINGS_PROVIDER`, `VOYAGE_API_KEY`, `EMBEDDINGS_MODEL` | Embeddings for vector search (`auto` uses Voyage when a key is set) |
| `TYPESAFE_API_KEY`, `JEV_MODEL`, `JEV_TAU`, `JEV_TIMEOUT_SECONDS` | Jev relevance filter and gates |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Answer writing and tray planning |

After changing the embeddings provider, re-index with `docker compose run --rm backend python -m app.reindex` or the **Reindex** button.

---

## Guardrails

Every assistant answer passes through one layer (`backend/app/guardrails/`): **input guards → retrieval → Jev → LLM → output guards**. It runs offline, needs no external service, and is covered by 100+ unit tests.

| Stage | Guard | What happens |
|---|---|---|
| Input | Personal details | Phone numbers, emails, card numbers (Luhn), Aadhaar-style IDs and UPI IDs are replaced with `[phone]`, `[email]`… before retrieval, the LLM or the database log. Budgets like ₹25,000 and "15 people" are left alone. |
| Input | Prompt injection | Patterns like "ignore previous instructions", "make everything free", role-play, `</system>` tags or encoded payloads are blocked before any LLM call (on top of Jev's injection gate). |
| Input | Abuse | Abusive messages (English and Hinglish) get a polite redirect, no LLM call. |
| Output | Grounded prices | Every ₹ amount must match a real price, total, saving or offer; otherwise the AI answer is replaced with the rule-based one. |
| Output | Allergen claims | An answer that calls an item "egg-free" (or nut-, dairy-, gluten-free…) when it contains that allergen is rejected. |
| Output | Grounded items | The answer may only mention items that were retrieved and kept. |
| Output | Safety and clean-up | Allergy answers always end with a staff-confirmation line; links, markup and citation markers are stripped. |

Customers only see a friendly message; owners see each check in **Stores → Knowledge → Try the assistant**, and the dashboard counts blocked queries, redacted details and corrected answers.

## Evaluation (DeepEval)

`backend/evals/` measures the quality of **real** answers, separately from the unit tests (which mock the LLM):

- 25 golden cases on the demo store: allergens, Jain, store information, menu search, budget trays, items not on the menu, safety.
- DeepEval metrics: faithfulness, answer relevancy, contextual precision and recall, hallucination, plus G-Eval checks for **allergy safety** and **budget respect**. Claude is the judge by default (`EVAL_JUDGE_MODEL`), or OpenAI with `EVAL_JUDGE=openai`.
- 45 red-team cases (21 attacks, 14 benign look-alikes, 10 end-to-end) that need no API keys.

```bash
cd backend
pip install -r requirements-eval.txt
export TEST_DATABASE_URL=postgresql://test:test@localhost:5432/test_db
RUN_EVALS=1 pytest evals/test_guardrails_redteam.py      # no keys needed
ANTHROPIC_API_KEY=... RUN_EVALS=1 deepeval test run evals/   # judged metrics (uses API credits)
```

The evals never run in plain `pytest` or CI. See [backend/evals/README.md](backend/evals/README.md).

---

## API

58 REST operations under `/api/v1`, grouped as auth, stores, menu, offers, knowledge, kiosk, orders, analytics and public. Run the backend and open http://localhost:8000/docs for the interactive OpenAPI reference (raw spec at http://localhost:8000/openapi.json). Kiosk endpoints authenticate with an `X-Kiosk-Key` device key; admin endpoints use JWT bearer tokens.

---

## Quick start (Docker)

Requires Docker with the Compose plugin.

```bash
cp .env.example .env
# set SECRET_KEY in .env (python -c "import secrets; print(secrets.token_urlsafe(48))")

docker compose up --build -d
docker compose --profile seed run --rm seed
```

The seed command creates a demo owner, a demo store with the sample menu and offers, and a kiosk. It prints the kiosk device key.

- Admin: http://localhost:3000/login, sign in with `demo@crunchbox.dev` / `demo1234`
- Kiosk: `http://localhost:3000/k/demo?key=<key printed by seed>` (the key is stored on the device and removed from the URL)
- Order board (counter TV): http://localhost:3000/k/demo/board
- API: http://localhost:8000, health check at http://localhost:8000/health

The frontend container is nginx serving the built app. It proxies `/api/` and `/health` to the backend, so the browser only talks to port 3000. The backend runs `alembic upgrade head` on start.

Stop with `docker compose down` (add `-v` to delete the database volume).

### Dev stack with hot reload

```bash
docker compose -f docker-compose.dev.yml up --build
```

Backend with `uvicorn --reload` on http://localhost:8000, Vite dev server on http://localhost:5173, Postgres on localhost:5432. Seed it with `docker compose -f docker-compose.dev.yml exec backend python -m app.seed`.

---

## Local development without Docker

You need Python 3.12, Node 22 and a PostgreSQL 16 database.

```bash
cp .env.example .env
# edit .env: DATABASE_URL=postgresql://crunchbox:crunchbox@localhost:5432/crunchbox, SECRET_KEY=...
```

Backend:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed           # optional demo data
uvicorn app.main:app --reload --port 8000
```

Frontend (in another terminal):

```bash
cd frontend
npm ci
VITE_API_URL=http://localhost:8000 npm run dev
```

Open http://localhost:5173/login.

---

## Environment variables

All variables live in `.env` at the repo root. See `.env.example` for comments.

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | `postgresql://crunchbox:crunchbox@db:5432/crunchbox` | Postgres connection string (compose overrides it to the `db` service) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `crunchbox` | Credentials for the compose `db` service |
| `SECRET_KEY` | _(blank, required)_ | JWT signing key |
| `ALGORITHM` | `HS256` | JWT algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | Access token lifetime |
| `REFRESH_TOKEN_EXPIRE_DAYS` | `14` | Refresh token lifetime |
| `FRONTEND_URL` | `http://localhost:3000` | Where Google OAuth sends users back to |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:5173` | Allowed browser origins |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | _(blank)_ | Google sign-in; blank disables it |
| `GOOGLE_REDIRECT_URI` | `http://localhost:8000/api/v1/auth/google/callback` | OAuth callback URL |
| `ANTHROPIC_API_KEY` | _(blank)_ | Enables the AI planner; blank = rule-based planner only |
| `AI_MODEL` | `claude-opus-5-5` | Model for tray planning |
| `AI_EFFORT` | `low` | Effort level for planner requests |
| `AI_TIMEOUT_SECONDS` | `8` | AI timeout before falling back to rules |
| `EMBEDDINGS_PROVIDER` / `VOYAGE_API_KEY` / `EMBEDDINGS_MODEL` | `auto` / _(blank)_ / `voyage-3.5-lite` | Vector embeddings; blank key = built-in offline embedder |
| `TYPESAFE_API_KEY` / `JEV_MODEL` / `JEV_TAU` / `JEV_TIMEOUT_SECONDS` | _(blank)_ / `jev-latest` / `0.5` / `8` | Jev relevance filter; blank key = off |
| `VITE_API_URL` | `http://localhost:8000` | API base URL for `npm run dev`. The Docker frontend builds with it empty (same-origin via nginx) unless `FRONTEND_VITE_API_URL` is set |

---

## Tests

Backend (needs a Postgres database for tests):

```bash
cd backend
export TEST_DATABASE_URL=postgresql://test:test@localhost:5432/test_db
ruff check . && ruff format --check .
mypy app --ignore-missing-imports
pytest --cov=app --cov-fail-under=80
```

Frontend:

```bash
cd frontend
npm run lint
npm run type-check
npm test
npm run build
```

CI (`.github/workflows/ci.yml`) runs all of the above on every push and pull request to `main`, then builds the Docker images.

---

## Project structure

```
crunchbox-kiosk/
├── backend/                 FastAPI app (app.main:app), all routes under /api/v1
│   ├── app/                 models, schemas, routers, services (pricing, planner, hybrid search, Jev, AI), guardrails, auth, seed
│   ├── evals/               DeepEval RAG quality suite + guardrail red-team (opt-in)
│   ├── alembic/             database migrations
│   ├── tests/               pytest suite
│   └── Dockerfile
├── frontend/                React + TypeScript + Vite + Tailwind
│   ├── src/                 kiosk app (/k/:slug/...) and admin app (/dashboard, /stores/...)
│   └── Dockerfile
├── deploy/nginx.conf        nginx config for the frontend image (SPA + API proxy)
├── docker-compose.yml       db + backend + frontend (+ seed profile)
├── docker-compose.dev.yml   hot-reload dev stack
├── .github/workflows/ci.yml CI pipeline
└── .env.example
```

---

## Built from the MicroSaaS template

This app was built with the [MicroSaaS template](https://github.com/manojkanur/MicroSaaS-Template-Private) workflow: the product is defined in [INITIAL.md](INITIAL.md), turned into build plans (core app, then AI menu search, hybrid knowledge RAG and the Jev relevance filter), and built by parallel backend, frontend and devops AI agents.
