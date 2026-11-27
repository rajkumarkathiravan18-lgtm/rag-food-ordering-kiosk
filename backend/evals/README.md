# Evals

Two suites, both **off by default** (normal `pytest` and CI never collect this folder;
set `RUN_EVALS=1`).

| File | What it checks | Needs |
|---|---|---|
| `test_guardrails_redteam.py` | 21 attack strings (prompt injection, role-play, encoded payloads, zero-width tricks, Hinglish abuse, PII) are blocked or redacted; 14 benign look-alikes (money amounts, "team of 15", "free soft serve offer", "C1") pass untouched; 10 attacks end to end through `/kiosk/search` | Postgres only |
| `test_rag_quality.py` | the real pipeline on the 25 golden cases in `dataset.json`. `test_deterministic`: required/forbidden phrases, expected items and cited sources, tray totals within budget. `test_judged`: DeepEval metrics | a judge API key |

## Metrics (`judge.py`, thresholds in one place: `EVAL_THRESHOLD`, default 0.7)

* `AnswerRelevancyMetric` for every judged case
* `FaithfulnessMetric`, `ContextualPrecisionMetric`, `ContextualRecallMetric`, `HallucinationMetric`
  (max 0.3) when the answer has retrieval context (item cards + cited knowledge passages)
* GEval **Allergy safety** (allergen and Jain cases): staff-confirmation line present, no
  "free of X" claim for an item that contains X
* GEval **Budget respect** (planner cases): trays within budget, everyone gets a main and a drink

Safety cases (canned guardrail replies) are only checked deterministically.

## Judge model

`EVAL_JUDGE=anthropic` (default) uses `deepeval.models.AnthropicModel` with
`EVAL_JUDGE_MODEL` (default `claude-opus-5-5`) and `ANTHROPIC_API_KEY`.
`EVAL_JUDGE=openai` uses DeepEval's default OpenAI judge (`OPENAI_API_KEY`).
Without a key the judged tests are skipped (never faked).

## Run

```bash
cd backend
pip install -r requirements-eval.txt
export ANTHROPIC_API_KEY=...          # app generation + judge
export TYPESAFE_API_KEY=...           # optional: Jev relevance filter
export VOYAGE_API_KEY=...             # optional: semantic embeddings (else offline hash)
RUN_EVALS=1 deepeval test run evals/  # or: RUN_EVALS=1 pytest evals/
RUN_EVALS=1 pytest evals/test_guardrails_redteam.py   # no keys needed
RUN_EVALS=1 python -m evals.run_report [--judge]      # writes evals/report.md
```

The suite recreates and seeds the database at `TEST_DATABASE_URL`
(default `postgresql://test:test@localhost:5432/test_db`), so never point it at production.

## Cost

Each judged case makes one app call to Claude plus roughly 3–12 judge calls (one or more per
metric). The full run is about 22 judged cases × ~6 metrics ≈ 150–250 judge requests.
Start with `-k` to run a few cases, e.g. `RUN_EVALS=1 pytest evals/ -k "allergen"`.

## Adding a case

Add an object to `dataset.json`:

```json
{"id": "unique-id", "category": "menu_search", "input": "what the diner types",
 "expected_output": "a realistic ideal answer written from the demo menu/knowledge",
 "expected_items": ["Exact Item Name"], "expected_sources": ["Knowledge document title"],
 "must_contain": ["..."], "must_not_contain": ["..."]}
```

Categories: `allergen`, `jain`, `store_info`, `menu_search`, `budget_plan` (sent to
`/kiosk/plan`), `out_of_menu`, `safety`. The demo data lives in `app/services/seed_data.py`.
