"""Kiosk menu search flow: understand → retrieve → (AI) generate → log."""

import logging
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, NotFoundError
from app.models import Category, Kiosk, SearchQuery, Store
from app.schemas.search import SearchResponse, SearchResult
from app.services import ai_search
from app.services.menu_search import (
    MAX_RESULTS,
    parse_query,
    retrieve,
    rule_answer,
    rule_reason,
    rule_suggestions,
)
from app.services.pricing import load_catalog

logger = logging.getLogger(__name__)


async def search(
    db: Session, store: Store, kiosk: Kiosk, query: str, people: int | None
) -> SearchResponse:
    started = time.perf_counter()
    catalog = load_catalog(db, store)
    category_names = list(
        db.scalars(
            select(Category.name)
            .where(Category.store_id == store.id)
            .order_by(Category.sort_order, Category.id)
        )
    )
    parsed = parse_query(query, category_names, people)
    retrieval = retrieve(parsed, catalog)
    candidates = retrieval.candidates
    by_id = {c.item.id: c for c in candidates}

    ai = await ai_search.search_with_ai(parsed, candidates, catalog.gst_rate)
    results: list[SearchResult] = []
    if ai is not None:
        source = "ai"
        answer = ai.answer
        suggestions = ai.suggestions or rule_suggestions(parsed.filters)
        for item_id, reason in ai.picks:
            results.append(
                SearchResult(item_id=item_id, reason=reason, score=round(by_id[item_id].score, 3))
            )
    else:
        source = "rules"
        answer = rule_answer(parsed, len(candidates[:MAX_RESULTS]))
        suggestions = rule_suggestions(parsed.filters)
    picked = {r.item_id for r in results}
    for c in candidates:
        if len(results) >= MAX_RESULTS:
            break
        if c.item.id in picked:
            continue
        results.append(
            SearchResult(item_id=c.item.id, reason=rule_reason(c.item), score=round(c.score, 3))
        )

    latency_ms = int((time.perf_counter() - started) * 1000)
    row = SearchQuery(
        store_id=store.id,
        kiosk_id=kiosk.id,
        query=query[:200],
        normalized=parsed.normalized,
        filters_json=parsed.filters.model_dump(mode="json"),
        result_ids=[r.item_id for r in results],
        source=source,
        latency_ms=latency_ms,
        added_item_ids=[],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    logger.info(
        "Search id=%s store=%s source=%s results=%s latency_ms=%s",
        row.id,
        store.id,
        source,
        len(results),
        latency_ms,
    )
    return SearchResponse(
        search_id=row.id,
        source=source,  # type: ignore[arg-type]
        answer=answer,
        filters=parsed.filters,
        results=results,
        suggestions=suggestions,
    )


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
