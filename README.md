# Crunchbox Kiosk

Budget-first, AI-assisted self-ordering kiosk for Indian quick-service restaurants. A diner says how much they want to spend, how many people are eating and how many are vegetarian (or just types "₹1500 for 5, 2 veg, high protein"), and the kiosk builds three trays that fit the budget and make sure everyone gets a main and a drink. Owners get a multi-store admin app to manage menus with nutrition, offers, kiosk devices, a live order board and an analytics dashboard that shows average order value with the planner versus without it. Trays come from Claude when an Anthropic API key is set, with an instant rule-based planner as the fallback.

---

## Screenshots

_Coming soon._

| Kiosk: plan | Kiosk: trays | Admin: dashboard |
|-------------|--------------|------------------|
| `docs/screenshots/kiosk-plan.png` | `docs/screenshots/kiosk-trays.png` | `docs/screenshots/dashboard.png` |

---


## AI assistant: hybrid RAG with Jev

The kiosk menu search follows the pipeline from [Rag_with_Jev_AI](https://github.com/Thirumurugan240/Rag_with_Jev_AI):

1. **Retrieve (hybrid):** the store's live menu and its knowledge base (FAQs, allergen guide, Jain options, timings, payment and offer terms) are searched two ways: semantic vectors in **PostgreSQL + pgvector** and keyword search (BM25 / Postgres full-text). The two rankings are merged with reciprocal rank fusion: up to 12 menu items and 8 knowledge passages.
2. **Filter (Jev):** one TypeSafe **Jev** call scores every candidate with a calibrated probability ("does this help answer the question?") and checks two gates: *answerable* and *prompt injection*. Only candidates with p ≥ `JEV_TAU` (0.5) go on.
3. **Answer:** Claude writes the answer from the kept candidates only and cites the knowledge it used ("From our info"). Hard filters (veg, price, allergens, Jain) are never relaxed, and allergy answers always end with a staff-confirmation line.

Each part works without its key: no `VOYAGE_API_KEY` → built-in offline embeddings; no `TYPESAFE_API_KEY` → no relevance filter; no `ANTHROPIC_API_KEY` → rule-written answers. Owners can test questions and see Jev's score for each candidate in **Stores → Knowledge → Try the assistant**.

| Variable | Purpose |
|---|---|
| `EMBEDDINGS_PROVIDER`, `VOYAGE_API_KEY`, `EMBEDDINGS_MODEL` | Embeddings for vector search (`auto` uses Voyage when a key is set) |
| `TYPESAFE_API_KEY`, `JEV_MODEL`, `JEV_TAU`, `JEV_TIMEOUT_SECONDS` | Jev relevance filter and gates |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Answer writing and tray planning |

After changing the embeddings provider, re-index with `docker compose run --rm backend python -m app.reindex` or the **Reindex** button.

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
│   ├── app/                 models, schemas, routers, services (pricing, planner, AI planner), auth, seed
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
├── docs/prototype/          single-file kiosk prototype (UX reference)
├── PRPs/                    implementation blueprint
├── skills/, agents/         template skills and agent definitions
└── .env.example
```

---

## Built from the MicroSaaS template

This app was generated with the MicroSaaS template workflow: the product is defined in [INITIAL.md](INITIAL.md), turned into the blueprint [PRPs/crunchbox-kiosk-prp.md](PRPs/crunchbox-kiosk-prp.md), and built by parallel backend, frontend and devops agents. Project rules are in [CLAUDE.md](CLAUDE.md).
