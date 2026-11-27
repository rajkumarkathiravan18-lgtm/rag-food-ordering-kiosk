# CLAUDE.md - Project Rules

> Rules for anyone (human or AI assistant) changing this codebase.

---

## Tech Stack

- **Backend:** FastAPI + Python 3.12, SQLAlchemy 2, Alembic
- **Frontend:** React 18 + TypeScript (strict) + Vite, Tailwind + Framer Motion
- **Database:** PostgreSQL 16 + pgvector
- **Auth:** JWT + Google OAuth (admin), device keys (kiosk)
- **AI:** Claude (answers, tray planning), Jev / TypeSafe (relevance filter), Voyage AI (embeddings); every AI step has a non-AI fallback

---

## Project Structure

```
crunchbox-kiosk/
├── backend/
│   ├── app/
│   │   ├── main.py, config.py, database.py, seed.py, reindex.py
│   │   ├── models/, schemas/, routers/, services/, auth/
│   ├── alembic/
│   └── tests/
├── frontend/
│   └── src/
│       ├── components/, pages/, hooks/, services/, context/, types/
├── docs/            # screenshots, OpenAPI spec, prototype
├── INITIAL.md       # product definition
└── PRPs/            # implementation blueprints, one per module
```

---

## Code Standards

### Python
```python
# Type hints required
def get_user(db: Session, user_id: int) -> User:
    pass

# Async endpoints
@router.get("/users/{id}")
async def get_user(id: int, db: Session = Depends(get_db)):
    pass
```

### TypeScript
```typescript
// Interfaces required - NO any types
interface User { id: number; email: string; }

const fetchUser = async (id: number): Promise<User> => { ... };
```

The API contract lives in `PRPs/` and `docs/api/openapi.json`; backend Pydantic schemas and `frontend/src/types/api.ts` must match it field for field.

---

## Forbidden

- `print()` → use `logging`
- Plain passwords → use bcrypt
- Hardcoded secrets → use env vars
- `any` type in TypeScript
- `console.log` in production
- Inline styles → use Tailwind / CSS classes
- Prices or totals from the client → the server always re-quotes
- Relaxing allergen or Jain filters in search

---

## Workflow for new features

```
1. Describe the feature in INITIAL.md
2. Write a PRP in PRPs/ with the exact API contract
3. Build backend and frontend against that contract, with tests
```

---

## Validation

```bash
cd backend && ruff check . && ruff format --check . && mypy app --ignore-missing-imports && pytest --cov=app --cov-fail-under=80
cd frontend && npm run lint && npm run type-check && npm test && npm run build
docker compose build
```

---

## Environment Variables

See `.env.example` for the full list with comments. Minimum to run:

```env
DATABASE_URL=postgresql://crunchbox:crunchbox@localhost:5432/crunchbox
SECRET_KEY=your-secret-key
VITE_API_URL=http://localhost:8000
```
