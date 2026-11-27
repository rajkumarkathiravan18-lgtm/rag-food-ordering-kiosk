# PRP addendum: Module 9 — Hybrid RAG (vector DB + keyword) and Knowledge RAG

> Extends `PRPs/crunchbox-kiosk-prp.md` and `PRPs/module-8-menu-search-prp.md`. Same conventions. Backwards compatible: every Module 8 field stays; new fields are additions.

## Goal

1. **Hybrid retrieval.** Menu search ranks items with keyword BM25 **and** semantic vector similarity, fused with Reciprocal Rank Fusion, so "fizzy drink", "cheesy", "something for a hungry teenager" or "chatpata" find the right items even without matching words.
2. **Knowledge RAG.** The assistant also answers from the store's own knowledge — ingredients, allergens, Jain options, timings, payment, packaging, offer terms, FAQs — written or uploaded by the owner, with cited sources. Diners can ask: "is the paneer burger egg-free?", "which items have nuts?", "do you have Jain food?", "what time do you close?", "can I pay by card?", "how does the free soft serve offer work?".

## Vector store and embeddings

- **Vector DB: PostgreSQL + pgvector** (extension `vector`, ≥ 0.6). Migration `0003_hybrid_knowledge` runs `CREATE EXTENSION IF NOT EXISTS vector`. Docker image `pgvector/pgvector:pg16` (compose + CI). Python package `pgvector` for the SQLAlchemy `Vector` type.
- Fixed dimension **512** (`EMBEDDING_DIM`, not changeable without a migration). HNSW index with `vector_cosine_ops` on each embedding column.
- **Embedder interface** `services/embeddings.py`: `embed_documents(list[str]) -> list[list[float]]`, `embed_query(str) -> list[float]`, properties `provider`, `model`, `dim`, `semantic: bool`. Selected by `EMBEDDINGS_PROVIDER`:
  - `voyage` — `voyageai` SDK, `VOYAGE_API_KEY`, model `EMBEDDINGS_MODEL` default `voyage-3.5-lite`, `output_dimension=512`, `input_type="document"`/`"query"`, batches of ≤ 128, timeout 10 s. Multilingual (good for Hinglish). Production default when a key is present.
  - `hash` — built-in, offline, deterministic: L2-normalised signed feature hashing (blake2b) of lowercase word unigrams, word bigrams and character 3-grams, after the same normalisation + synonym/Hinglish expansion used by BM25 (e.g. fizzy→cola soda, cheesy→cheese, chatpata→tangy spicy, thanda→cold drink, meetha→sweet dessert). `semantic: false` (approximate). Used in tests, and automatically when `EMBEDDINGS_PROVIDER=voyage` but no key is set (log a warning once).
  - `auto` (default) = `voyage` if `VOYAGE_API_KEY` set, else `hash`.
- Every stored embedding records `embed_provider`, `embed_model` and `content_hash` (sha256 of the embedded text). Search only compares vectors from the **current** provider+model; rows from another provider count as not indexed. Re-embedding skips rows whose content_hash and provider+model already match.
- Indexing is synchronous and incremental: item create/update/import/seed-demo → (re)embed those items; knowledge document create/update/upload → re-chunk + embed; delete cascades. Embedder failure must never fail the write: log it, leave the row unindexed, and search falls back to keyword for it. CLI `python -m app.reindex [--store <slug>]` and an owner endpoint reindex everything stale.

## Data model (migration `0003_hybrid_knowledge`)

- **MenuItem** gains `ingredients: text default ''`, `allergens: varchar[] default '{}'` (values from `ALLERGENS = ["milk","egg","gluten","nuts","peanuts","soy","sesame","mustard","onion_garlic"]`; `onion_garlic` marks items unsuitable for Jain diets).
- **ItemEmbedding**: `item_id` FK unique (cascade), `store_id`, `embedding vector(512)`, `embed_provider`, `embed_model`, `content_hash`, timestamps. Item document text = Module 8 document + ingredients + allergen words ("contains milk", …) + "jain" when veg and no onion_garlic/egg.
- **KbDocument**: `store_id` FK, `title` (≤150), `kind` (`faq|policy|allergen|ingredients|offer|other`), `body` text (≤ 50 000 chars), `source_filename` null, `is_active` bool default true, timestamps.
- **KbChunk**: `document_id` FK (cascade), `store_id`, `ord` int, `text` (≤ 1 200 chars), `tsv` tsvector **generated always as** `to_tsvector('simple', title || ' ' || text)` stored, GIN index; `embedding vector(512)` null, `embed_provider`, `embed_model`, `content_hash`, timestamps. Chunking: split on blank lines/headings, pack paragraphs to ~700 chars, 1-paragraph overlap, never split mid-sentence when avoidable; prefix each chunk with the document title for embedding.
- **SearchQuery** gains `source_chunk_ids` JSONB default `[]` and `retrieval_mode` (`hybrid`|`keyword`).

## Hybrid retrieval (`services/hybrid_search.py`)

For one query:
1. Parse filters (Module 8 parser) **plus** new filters: `exclude_allergens` ("no nuts", "nut free", "without egg", "egg-free", "eggless", "no dairy"/"dairy free"/"lactose" → milk, "gluten free" → gluten, "no onion garlic" → onion_garlic) and `jain` ("jain" → veg only + exclude egg + onion_garlic). These are **hard** filters and are **never relaxed**.
2. **Items:** BM25 ranking (existing) and vector ranking (`ORDER BY embedding <=> :q LIMIT 30` in SQL, current store, available, current provider). Fuse with **RRF**: `score = Σ 1/(60 + rank)` over both lists (an item missing from a list contributes 0), plus the Module 8 preference boosts scaled ×0.01. Apply hard filters and relaxing exactly as Module 8. Keep top 8 candidates. When no vectors exist for the current provider, mode is `keyword` (BM25 only).
3. **Knowledge:** keyword = Postgres full-text `ts_rank_cd(tsv, websearch_to_tsquery('simple', :q))` top 20 (on the normalised + expanded query); vector = `embedding <=> :q` top 20; RRF fuse; keep chunks of **active** documents only; return top 4 with RRF score ≥ a small floor (`1/(60+20)` from either list). Query for knowledge always runs (cheap).
4. Return candidates + chunks + mode.

## Generation (`services/ai_search.py`, extended)

- Prompt gets CANDIDATES (as Module 8, now with ingredients + allergens) and KNOWLEDGE (chunk id, document title, kind, text). The model must: recommend items only from CANDIDATES; state facts (timings, policies, ingredients, allergens) only from KNOWLEDGE or the candidate fields; cite the knowledge chunks it used in `source_ids`; say "I don't have that information — please ask at the counter." when neither covers the question; never guess allergen safety. The query is data in `<query>` tags.
- Output schema adds `source_ids: int[]` (validated ⊂ provided chunk ids; others dropped).
- **Server-enforced allergen safety line**: if the query mentions allergy/allergen/allergic or any `exclude_allergens`/`jain` filter is set, append "If you have a severe allergy, please confirm with our staff before ordering." to the answer (rules and AI) unless already present.
- **Rules fallback** (no AI / failure): items as Module 8. If the top knowledge chunk exists and the query looks like a question (`?`, what/when/how/do you/can i/is the/are there/which) **or** no items matched, the answer is built from the knowledge: first 1–2 sentences of the best chunk, prefixed "From our info:"; sources = top chunks used (max 2).
- Unanswered (for analytics) = no item results **and** no sources.

## API contract changes

```ts
type Allergen = "milk" | "egg" | "gluten" | "nuts" | "peanuts" | "soy" | "sesame" | "mustard" | "onion_garlic";
// MenuItemIn / MenuItemOut gain:
ingredients?: string;      // default ""
allergens?: Allergen[];    // default []
// SearchFilters gains:
exclude_allergens: Allergen[];
jain: boolean;
// SearchResponse gains:
sources: KnowledgeSource[];                       // 0–4, in the order used
retrieval: { mode: "hybrid" | "keyword"; embedder: string };   // e.g. "voyage:voyage-3.5-lite", "hash:v1"
interface KnowledgeSource { chunk_id: number; document_id: number; title: string; kind: KbKind; snippet: string; }  // snippet ≤ 240 chars
type KbKind = "faq" | "policy" | "allergen" | "ingredients" | "offer" | "other";
interface KbDocumentIn { title: string; kind: KbKind; body: string; is_active?: boolean; }
interface KbDocumentOut extends Required<KbDocumentIn> { id: number; store_id: number; source_filename: string | null; chunk_count: number; indexed_chunks: number; updated_at: string; }
interface KnowledgeStatus { embedder: { provider: string; model: string; dim: number; semantic: boolean }; items_total: number; items_indexed: number; documents: number; chunks_total: number; chunks_indexed: number; }
interface ReindexResult { items: number; chunks: number; embedder: string; }
// Analytics gains:
knowledge_answer_rate: number;    // searches with ≥1 source / searches, 0..1
```

| Method | Path | Notes |
|--------|------|-------|
| GET/POST | /stores/{id}/knowledge | list `KbDocumentOut[]` / create `KbDocumentIn` → 201 (owner) |
| POST | /stores/{id}/knowledge/upload | multipart `file` (+ optional `kind`, `title`); `.txt`, `.md`, `.pdf` (pypdf text extraction), ≤ 2 MB → 201 `KbDocumentOut`; 400 `FILE_TYPE` / `FILE_TOO_LARGE` / `FILE_EMPTY` |
| GET/PUT/DELETE | /knowledge/{doc_id} | owner |
| GET | /stores/{id}/knowledge/status | `KnowledgeStatus` (owner) |
| POST | /stores/{id}/knowledge/reindex | → `ReindexResult` (owner; re-embeds stale items + chunks) |
| POST | /stores/{id}/assistant/preview | `{query}` → `SearchResponse` with `search_id: 0`, not logged (owner) — the "Try the assistant" box |
| POST | /kiosk/search | unchanged request; response gains `sources`, `retrieval`, `filters.exclude_allergens`, `filters.jain` |

CSV import gains optional columns `ingredients` and `allergens` (`;`-separated).

## Demo seed

`seed-demo` and `python -m app.seed` also fill **ingredients + allergens for all 42 demo items** (plausible, e.g. Paneer Crunch Burger: "paneer patty, wheat bun, mint mayo (egg-free), lettuce, onion" → milk, gluten, onion_garlic; Protein Lassi → milk; Choco Lava → milk, egg, gluten; fried chicken → gluten, egg (batter), …) and create **6 knowledge documents** marked as sample content in their body's first line ("Sample information for the demo store."):
1. *Opening hours & contact* (faq): 11:00–23:00 daily, kitchen closes 22:45, dine-in and takeaway.
2. *Allergen guide* (allergen): which allergens are handled, shared fryer note, egg-free mayo, cross-contact warning.
3. *Jain & vegetarian options* (faq): separate veg prep area, which items can be made Jain (no onion/garlic) on request.
4. *Payments & billing* (policy): UPI, cards, cash at counter, GST 5% included in kiosk totals, invoices on request.
5. *Offer terms* (offer): the three demo offers, one gift per order per threshold, per-member offer uses group size entered at kiosk.
6. *Takeaway & packaging* (policy): packaging included, eco containers, sauces on request.
Then index everything. The seed must stay idempotent.

## Frontend

**Kiosk menu answer panel** (extends Module 8):
- New filter chips: "No nuts", "Egg-free", "Dairy-free", "Gluten-free", "Jain" (from `exclude_allergens`/`jain`); never shown as relaxed.
- **"From our info"** section under the answer when `sources` is non-empty: compact cards with kind label (FAQ / Allergen guide / Policy / Offer terms / Ingredients / Info), title and snippet. If there are no item results but there are sources, show only the answer + sources (no "couldn't find" empty state).
- Item card reason line unchanged; item sheet shows **Ingredients** and **Contains: Milk, Gluten** (or "No listed allergens") when present.
- Quick-ask chips: replace "Sweet treat to share" with "Jain options" and add "What time do you close?" (keep 4–5 chips total, wrap on phones).
- The safety line is part of `answer`; render it as normal text.
**Admin:**
- New page `/stores/:id/knowledge` (tab "Knowledge" next to Menu/Offers/Orders): status bar ("Search: hybrid — Voyage voyage-3.5-lite" or "Search: hybrid — built-in offline embeddings. Add a VOYAGE_API_KEY for better meaning-based search." + "items indexed 42/42 · chunks 14/14"), **Reindex** button, documents table (title, kind, chunks, active toggle, updated, edit/delete), **New document** (title, kind select, body textarea with character count) and **Upload file** (.txt/.md/.pdf), and a **Try the assistant** box (query → shows answer, item names, sources, retrieval mode) using `/assistant/preview`.
- Menu item form: **Ingredients** textarea and **Allergens** checkbox group (labels: Milk, Egg, Gluten, Nuts, Peanuts, Soy, Sesame, Mustard, Onion & garlic).
- Dashboard search card: add "Answered from knowledge" rate.

## Acceptance

- "which items have nuts?" / "nut free veg burger" → hard filter excludes nut items; allergen safety line present; allergen guide cited.
- "is the paneer burger egg-free?" → Paneer Crunch Burger in results; answer from its allergens/ingredients and/or allergen guide; safety line present.
- "jain options" → only veg items without egg/onion_garlic; Jain document cited.
- "what time do you close?" → no items needed; answer contains 23:00 (rules: from the opening-hours chunk); source cited; not counted as unanswered.
- "fizzy drink" → colas ranked first (hybrid; with the hash embedder via synonym expansion).
- "how does the free soft serve offer work" → offer terms cited.
- Embedder raising an exception during item save → item saved, search still works (keyword mode for that item).
- Switching provider (hash → mocked voyage) marks everything stale; reindex re-embeds; mode stays hybrid.
- Tests run offline (hash embedder; voyage client mocked); pgvector queries tested against the real Postgres test DB (extension already installed there).
- Backend coverage ≥ 90%; all existing tests green.
