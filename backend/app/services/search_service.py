"""Kiosk menu search flow: understand → hybrid retrieve (items + knowledge) → (AI) → log."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.exceptions import BadRequestError, NotFoundError
from app.models import Category, Kiosk, SearchQuery, Store
from app.schemas.search import (
    KnowledgeSource,
    Relevance,
    RelevanceScore,
    RetrievalInfo,
    SearchResponse,
    SearchResult,
)
from app.services import ai_search, jev
from app.services.embeddings import get_embedder, label
from app.services.hybrid_search import (
    KB_TOP,
    KnowledgeHit,
    add_safety_line,
    best_sentences,
    is_question,
    item_allergen_fact,
    item_vector_ranks,
    named_item,
    needs_safety_line,
    search_knowledge,
    snippet,
)
from app.services.menu_search import (
    MAX_CANDIDATES,
    MAX_RESULTS,
    parse_query,
    retrieve,
    rule_answer,
    rule_reason,
    rule_suggestions,
)
from app.services.pricing import load_catalog

logger = logging.getLogger(__name__)

RULE_SOURCES_MAX = 2
SECOND_SOURCE_RATIO = 0.75  # cite a 2nd passage only when it ranks close to the best one


def _rule_sources(chunks: list[KnowledgeHit]) -> list[KnowledgeHit]:
    top = chunks[0]
    rest = [h for h in chunks[1:RULE_SOURCES_MAX] if h.score >= top.score * SECOND_SOURCE_RATIO]
    return [top, *rest]


@dataclass
class SearchOutcome:
    response: SearchResponse
    normalized: str
    source: str
    mode: str
    dropped: int = 0


def _source(hit: KnowledgeHit) -> KnowledgeSource:
    return KnowledgeSource(
        chunk_id=hit.chunk_id,
        document_id=hit.document_id,
        title=hit.title,
        kind=hit.kind,  # type: ignore[arg-type]
        snippet=snippet(hit.text),
    )


async def run_search(db: Session, store: Store, query: str, people: int | None) -> SearchOutcome:
    catalog = load_catalog(db, store)
    category_names = list(
        db.scalars(
            select(Category.name)
            .where(Category.store_id == store.id)
            .order_by(Category.sort_order, Category.id)
        )
    )
    parsed = parse_query(query, category_names, people)
    emb = get_embedder()
    qvec: list[float] | None
    try:
        qvec = emb.embed_query(parsed.normalized)
    except Exception:
        logger.warning("Query embedding failed; using keyword search")
        qvec = None
    vector_ranks = item_vector_ranks(db, store.id, qvec, emb)
    jev_on = jev.jev_enabled()
    retrieval = retrieve(
        parsed, catalog, vector_ranks, limit=jev.JEV_ITEMS if jev_on else MAX_CANDIDATES
    )
    chunks = search_knowledge(
        db, store.id, parsed.normalized, qvec, emb, top_n=jev.JEV_PASSAGES if jev_on else KB_TOP
    )
    retrieval_info = RetrievalInfo(mode=retrieval.mode, embedder=label(emb))  # type: ignore[arg-type]
    tau = settings.JEV_TAU
    scores = (
        await jev.score(query, retrieval.candidates, chunks, catalog.gst_rate) if jev_on else None
    )

    def finish(
        answer: str,
        results: list[SearchResult],
        used: list[KnowledgeHit],
        suggestions: list[str],
        source: str,
        relevance: Relevance,
        dropped: int = 0,
    ) -> SearchOutcome:
        if needs_safety_line(query, parsed):
            answer = add_safety_line(answer)
        response = SearchResponse(
            search_id=0,
            source=source,  # type: ignore[arg-type]
            answer=answer,
            filters=parsed.filters,
            results=results,
            suggestions=suggestions,
            sources=[_source(h) for h in used],
            retrieval=retrieval_info,
            relevance=relevance,
        )
        return SearchOutcome(
            response=response,
            normalized=parsed.normalized,
            source=source,
            mode=retrieval.mode,
            dropped=dropped,
        )

    item_labels: dict[int, str] | None = None
    chunk_labels: dict[int, str] | None = None
    if scores is None:
        # Module 9 behaviour: no relevance filter
        relevance = Relevance(provider="none", model=None, tau=tau)
        candidates = retrieval.candidates[:MAX_CANDIDATES]
        chunks = chunks[:KB_TOP]
        dropped = 0
    else:
        p = scores.p
        kept_item_ids = {i for lbl, i in scores.item_labels.items() if p[lbl] >= tau}
        kept_chunk_ids = {i for lbl, i in scores.chunk_labels.items() if p[lbl] >= tau}
        scored_items = [c for c in retrieval.candidates if c.item.id in scores.item_labels.values()]
        scored_chunks = [h for h in chunks if h.chunk_id in scores.chunk_labels.values()]
        candidates = [c for c in scored_items if c.item.id in kept_item_ids]
        chunks = [h for h in scored_chunks if h.chunk_id in kept_chunk_ids]
        dropped = len(scored_items) + len(scored_chunks) - len(candidates) - len(chunks)
        injection = max(p["injection"], p["query_injection"])
        blocked = injection >= tau
        relevance = Relevance(
            provider="jev",
            model=scores.model,
            tau=tau,
            answerable=round(p["answerable"], 4),
            injection=round(injection, 4),
            blocked=blocked,
            scores=[
                RelevanceScore(kind="item", id=i, label=lbl, p=round(p[lbl], 4), kept=p[lbl] >= tau)
                for lbl, i in scores.item_labels.items()
            ]
            + [
                RelevanceScore(
                    kind="chunk", id=i, label=lbl, p=round(p[lbl], 4), kept=p[lbl] >= tau
                )
                for lbl, i in scores.chunk_labels.items()
            ],
        )
        suggestions = rule_suggestions(parsed.filters)
        if blocked:
            if p["injection"] >= tau:
                flagged = list(scores.chunk_labels.values())
                logger.warning(
                    "Jev flagged a prompt injection in store=%s passages (chunk ids %s); "
                    "the owner should check those documents",
                    store.id,
                    flagged,
                )
            else:
                logger.warning("Jev blocked an instruction-like query in store=%s", store.id)
            return finish(jev.BLOCKED_ANSWER, [], [], suggestions, "rules", relevance, dropped)
        if p["answerable"] < tau or not (candidates or chunks):
            return finish(jev.NOT_FOUND_ANSWER, [], [], suggestions, "rules", relevance, dropped)
        item_labels = {i: lbl for lbl, i in scores.item_labels.items() if i in kept_item_ids}
        chunk_labels = {i: lbl for lbl, i in scores.chunk_labels.items() if i in kept_chunk_ids}

    named = named_item(parsed.normalized, catalog)
    by_id = {c.item.id: c for c in candidates}
    hits_by_id = {h.chunk_id: h for h in chunks}

    ai = await ai_search.search_with_ai(
        parsed, candidates, catalog.gst_rate, chunks, named, item_labels, chunk_labels
    )
    results: list[SearchResult] = []
    used: list[KnowledgeHit] = []
    if ai is not None:
        source = "ai"
        answer = ai.answer
        suggestions = ai.suggestions or rule_suggestions(parsed.filters)
        pick_reasons = dict(ai.picks)
        item_order = list(pick_reasons)
        source_order = list(ai.source_ids)
        if scores is not None:
            answer, cited = jev.extract_citations(answer)
            cited_items = [scores.item_labels[c] for c in cited if c in scores.item_labels]
            cited_chunks = [scores.chunk_labels[c] for c in cited if c in scores.chunk_labels]
            item_order = [i for i in cited_items if i in by_id] + item_order
            # cited passages first, then the model's source_ids, then the other kept passages
            source_order = (
                [i for i in cited_chunks if i in hits_by_id]
                + source_order
                + [h.chunk_id for h in chunks]
            )
        used = [hits_by_id[i] for i in dict.fromkeys(source_order)]
        for item_id in dict.fromkeys(item_order):
            reason = pick_reasons.get(item_id) or rule_reason(by_id[item_id].item)
            results.append(
                SearchResult(item_id=item_id, reason=reason, score=round(by_id[item_id].score, 4))
            )
    else:
        source = "rules"
        shown = len(candidates[:MAX_RESULTS])
        answer = rule_answer(parsed, shown)
        suggestions = rule_suggestions(parsed.filters)
        diet = bool(parsed.filters.exclude_allergens or parsed.filters.jain)
        fact = item_allergen_fact(named, list(parsed.filters.exclude_allergens)) if named else None
        if chunks and (is_question(query) or not candidates):
            used = _rule_sources(chunks)
            info = best_sentences(chunks[0], parsed.normalized, limit=1 if fact else 2)
            answer = " ".join(p for p in [fact, f"From our info: {info}"] if p)
        elif chunks and diet and candidates:
            used = _rule_sources(chunks)
            info = best_sentences(chunks[0], parsed.normalized, limit=1)
            answer = " ".join(p for p in [answer, fact, f"From our info: {info}"] if p)
        elif fact:
            answer = f"{fact} {answer}"

    picked = {r.item_id for r in results}
    for c in candidates:
        if len(results) >= MAX_RESULTS:
            break
        if c.item.id in picked:
            continue
        results.append(
            SearchResult(item_id=c.item.id, reason=rule_reason(c.item), score=round(c.score, 4))
        )
    return finish(answer, results[:MAX_RESULTS], used, suggestions, source, relevance, dropped)


async def search(
    db: Session, store: Store, kiosk: Kiosk, query: str, people: int | None
) -> SearchResponse:
    started = time.perf_counter()
    outcome = await run_search(db, store, query, people)
    resp = outcome.response
    latency_ms = int((time.perf_counter() - started) * 1000)
    row = SearchQuery(
        store_id=store.id,
        kiosk_id=kiosk.id,
        query=query[:200],
        normalized=outcome.normalized,
        filters_json=resp.filters.model_dump(mode="json"),
        result_ids=[r.item_id for r in resp.results],
        source=outcome.source,
        latency_ms=latency_ms,
        added_item_ids=[],
        source_chunk_ids=[s.chunk_id for s in resp.sources],
        retrieval_mode=outcome.mode,
        relevance_provider=resp.relevance.provider,
        jev_answerable=resp.relevance.answerable,
        jev_injection=resp.relevance.injection,
        blocked=resp.relevance.blocked,
        jev_dropped=outcome.dropped,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    logger.info(
        "Search id=%s store=%s source=%s mode=%s results=%s sources=%s latency_ms=%s",
        row.id,
        store.id,
        outcome.source,
        outcome.mode,
        len(resp.results),
        len(resp.sources),
        latency_ms,
    )
    return resp.model_copy(update={"search_id": row.id})


async def preview(db: Session, store: Store, query: str) -> SearchResponse:
    """Owner "Try the assistant": same pipeline, not logged, search_id 0."""
    return (await run_search(db, store, query, None)).response


def record_added(db: Session, kiosk: Kiosk, search_id: int, item_id: int) -> None:
    row = db.get(SearchQuery, search_id)
    if row is None or row.store_id != kiosk.store_id:
        raise NotFoundError("Search")
    store = db.get(Store, kiosk.store_id)
    assert store is not None
    if item_id not in load_catalog(db, store).by_id:
        raise BadRequestError(f"Item {item_id} is not on this menu", "ITEM_UNAVAILABLE")
    added = list(row.added_item_ids or [])
    if item_id not in added:
        row.added_item_ids = [*added, item_id]
        db.commit()
