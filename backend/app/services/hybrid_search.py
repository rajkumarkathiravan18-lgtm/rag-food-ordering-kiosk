"""Hybrid retrieval (Module 9): BM25 + pgvector items, full-text + pgvector knowledge, RRF.

Item hard filters and relaxing are Module 8's (`menu_search.retrieve`); this module adds
the vector ranking and the knowledge-base retrieval, and the rule-based knowledge answer.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.guardrails.output_guards import SAFETY_LINE as SAFETY_LINE  # re-exported
from app.guardrails.output_guards import ensure_safety_line
from app.models import ItemEmbedding, KbChunk, KbDocument, MenuItem
from app.services.chunker import SAMPLE_NOTICE, sentences
from app.services.embeddings import Embedder
from app.services.menu_search import (
    RE_ALLERGY_WORD,
    RE_QUESTION,
    STOPWORDS,
    ParsedQuery,
    rrf,
    tokenize,
)
from app.services.pricing import Catalog, CatalogItem

logger = logging.getLogger(__name__)

ITEM_VECTOR_LIMIT = 30
KB_LIMIT = 20
KB_TOP = 4
KB_FLOOR = 1.0 / (60 + KB_LIMIT)
SNIPPET_MAX = 240
NO_INFO = "I don't have that information — please ask at the counter."

# Expansions that help a question find the right knowledge passage.
KB_SYNONYMS: dict[str, list[str]] = {
    "close": ["hour", "open", "closing"],
    "closing": ["hour", "close"],
    "closed": ["hour", "close"],
    "open": ["hour", "opening"],
    "opening": ["hour"],
    "time": ["hour", "timing"],
    "timing": ["hour"],
    "pay": ["payment"],
    "card": ["payment", "card"],
    "upi": ["payment", "upi"],
    "cash": ["payment", "cash"],
    "bill": ["billing", "invoice"],
    "gst": ["gst", "billing"],
    "allergy": ["allergen"],
    "allergie": ["allergen"],
    "allergic": ["allergen"],
    "nut": ["nut", "allergen"],
    "peanut": ["peanut", "allergen"],
    "egg": ["egg", "allergen"],
    "eggless": ["egg", "allergen"],
    "gluten": ["gluten", "allergen"],
    "milk": ["milk", "allergen"],
    "dairy": ["milk", "allergen"],
    "jain": ["jain", "onion", "garlic"],
    "parcel": ["takeaway", "packaging"],
    "packing": ["packaging"],
    "takeaway": ["takeaway", "packaging"],
    "gift": ["offer"],
    "free": ["offer", "free"],
}
KB_STOP = STOPWORDS | {"do", "does", "how", "when", "where", "there", "work", "item", "option"}


@dataclass
class KnowledgeHit:
    chunk_id: int
    document_id: int
    title: str
    kind: str
    text: str
    score: float


# ---------------------------------------------------------------- items


def item_vector_ranks(
    db: Session, store_id: int, qvec: list[float] | None, emb: Embedder
) -> dict[int, int] | None:
    """1-based ranks of the nearest available items (current embedder only).

    None when the store has no vectors for this embedder (keyword mode)."""
    indexed = db.scalar(
        select(func.count(ItemEmbedding.id)).where(
            ItemEmbedding.store_id == store_id,
            ItemEmbedding.embed_provider == emb.provider,
            ItemEmbedding.embed_model == emb.model,
        )
    )
    if not indexed or qvec is None:
        return None
    if not any(qvec):
        return {}
    distance = ItemEmbedding.embedding.cosine_distance(qvec).label("distance")
    rows = db.execute(
        select(ItemEmbedding.item_id, distance)
        .join(MenuItem, MenuItem.id == ItemEmbedding.item_id)
        .where(
            ItemEmbedding.store_id == store_id,
            ItemEmbedding.embed_provider == emb.provider,
            ItemEmbedding.embed_model == emb.model,
            MenuItem.is_available.is_(True),
        )
        .order_by(distance, ItemEmbedding.item_id)
        .limit(ITEM_VECTOR_LIMIT)
    ).all()
    ranks: dict[int, int] = {}
    for item_id, dist in rows:
        if 1 - float(dist) >= emb.min_similarity:
            ranks[item_id] = len(ranks) + 1
    return ranks


# ---------------------------------------------------------------- knowledge


def kb_terms(query: str) -> list[str]:
    terms: dict[str, None] = {}
    for tok in tokenize(query):
        if tok in KB_STOP or len(tok) < 2 or tok.isdigit():
            continue
        terms.setdefault(tok, None)
        for extra in KB_SYNONYMS.get(tok, []):
            terms.setdefault(extra, None)
    return list(terms)[:16]


def search_knowledge(
    db: Session,
    store_id: int,
    query: str,
    qvec: list[float] | None,
    emb: Embedder,
    top_n: int = KB_TOP,
) -> list[KnowledgeHit]:
    """Full-text (prefix tsquery) + vector chunk retrieval over active documents, RRF-fused."""
    base = (
        select(KbChunk.id)
        .join(KbDocument, KbDocument.id == KbChunk.document_id)
        .where(KbChunk.store_id == store_id, KbDocument.is_active.is_(True))
    )
    keyword_ids: list[int] = []
    terms = kb_terms(query)
    if terms:
        # terms are [a-z0-9]+ tokens, so this tsquery string is safe to build
        tsq = func.to_tsquery("simple", " | ".join(f"{t}:*" for t in terms))
        ts_rank = func.ts_rank_cd(KbChunk.tsv, tsq)
        keyword_ids = list(
            db.scalars(
                base.where(KbChunk.tsv.op("@@")(tsq))
                .order_by(ts_rank.desc(), KbChunk.id)
                .limit(KB_LIMIT)
            )
        )
    vector_ids: list[int] = []
    if qvec is not None and any(qvec):
        distance = KbChunk.embedding.cosine_distance(qvec).label("distance")
        rows = db.execute(
            base.add_columns(distance)
            .where(
                KbChunk.embedding.is_not(None),
                KbChunk.embed_provider == emb.provider,
                KbChunk.embed_model == emb.model,
            )
            .order_by(distance, KbChunk.id)
            .limit(KB_LIMIT)
        ).all()
        vector_ids = [cid for cid, dist in rows if 1 - float(dist) >= emb.min_similarity]

    scores: dict[int, float] = {}
    for ranking in (keyword_ids, vector_ids):
        for rank, cid in enumerate(ranking, start=1):
            scores[cid] = scores.get(cid, 0.0) + rrf(rank)
    top = sorted(
        (cid for cid, s in scores.items() if s >= KB_FLOOR - 1e-12),
        key=lambda cid: (-scores[cid], cid),
    )[:top_n]
    if not top:
        return []
    rows = db.execute(
        select(KbChunk, KbDocument.kind)
        .join(KbDocument, KbDocument.id == KbChunk.document_id)
        .where(KbChunk.id.in_(top))
    ).all()
    by_id = {c.id: (c, kind) for c, kind in rows}
    return [
        KnowledgeHit(
            chunk_id=cid,
            document_id=by_id[cid][0].document_id,
            title=by_id[cid][0].title,
            kind=by_id[cid][1],
            text=by_id[cid][0].text,
            score=round(scores[cid], 5),
        )
        for cid in top
    ]


def clean_text(text: str) -> str:
    """Chunk text without the demo sample notice, on one line."""
    return " ".join(text.replace(SAMPLE_NOTICE, " ").split())


def snippet(text: str) -> str:
    out = clean_text(text)
    return out if len(out) <= SNIPPET_MAX else out[: SNIPPET_MAX - 1].rstrip() + "…"


# ---------------------------------------------------------------- rule answers


def is_question(query: str) -> bool:
    return bool(RE_QUESTION.search(query.lower()))


def needs_safety_line(query: str, parsed: ParsedQuery) -> bool:
    f = parsed.filters
    return bool(RE_ALLERGY_WORD.search(query.lower()) or f.exclude_allergens or f.jain)


def add_safety_line(answer: str) -> str:
    """The staff-confirmation line, exactly once (logic lives in the guardrails layer)."""
    return ensure_safety_line(answer, True)


def best_sentences(hit: KnowledgeHit, query: str, limit: int = 2) -> str:
    """Up to `limit` sentences of a passage, preferring ones that share words with the
    query (kept in passage order); falls back to the first sentences."""
    terms = kb_terms(query)
    candidates = [s for s in sentences(clean_text(hit.text)) if not s.endswith(":") and len(s) > 3]
    if not candidates:
        return clean_text(hit.text)[:SNIPPET_MAX]

    def overlap(sentence: str) -> int:
        toks = tokenize(sentence)
        return sum(1 for t in terms if any(tok.startswith(t) for tok in toks))

    scored = [(overlap(s), i) for i, s in enumerate(candidates)]
    chosen = sorted(i for _, i in sorted(scored, key=lambda x: (-x[0], x[1]))[:limit])
    if all(scored[i][0] == 0 for i in chosen):
        chosen = list(range(min(limit, len(candidates))))
    return " ".join(candidates[i] for i in chosen)


RE_NAME_JUNK = re.compile(r"\d+\s*(?:pc|pcs)\b|\bserves\s+\d+")


def named_item(query: str, catalog: Catalog) -> CatalogItem | None:
    """An available item the query names (e.g. "paneer burger" → Paneer Crunch Burger)."""
    q = set(tokenize(query))
    best: tuple[float, int, int, CatalogItem] | None = None
    for m in catalog.available:
        name = [
            t
            for t in tokenize(RE_NAME_JUNK.sub(" ", m.name.lower()))
            if t not in STOPWORDS and not t.isdigit() and len(t) > 1
        ]
        if not name:
            continue
        hits = sum(1 for t in name if t in q)
        if hits < 2 and not (len(name) == 1 and hits == 1):
            continue
        key = (hits / len(name), hits, -len(m.name), m)
        if best is None or key[:3] > best[:3]:
            best = key
    return best[3] if best else None


ALLERGEN_LABELS = {
    "milk": "dairy",
    "egg": "egg",
    "gluten": "gluten",
    "nuts": "nuts",
    "peanuts": "peanuts",
    "soy": "soy",
    "sesame": "sesame",
    "mustard": "mustard",
    "onion_garlic": "onion or garlic",
}


def item_allergen_fact(item: CatalogItem, excluded: list[str]) -> str | None:
    """'X contains egg.' / 'X has no egg in its listed ingredients.'"""
    if not excluded:
        return None
    wanted = [a for a in excluded if not (a == "peanuts" and "nuts" in excluded)]
    contained = [a for a in excluded if a in item.allergens]
    if contained:
        return f"{item.name} contains {' and '.join(ALLERGEN_LABELS[a] for a in contained)}."
    return (
        f"{item.name} has no {' or '.join(ALLERGEN_LABELS[a] for a in wanted)} "
        "in its listed ingredients."
    )
