"""Incremental embedding index for menu items and knowledge chunks.

Rows are re-embedded only when their text (content_hash) or the embedder (provider +
model) changed. The ``safe_*`` hooks never raise: a failing embedder leaves rows
unindexed and search falls back to keyword ranking for them.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Category, ItemEmbedding, KbChunk, KbDocument, MenuItem, Store
from app.schemas.knowledge import EmbedderInfo, KbDocumentOut, KnowledgeStatus, RelevanceConfig
from app.services.chunker import chunk_text, embedding_text
from app.services.embeddings import Embedder, content_hash, get_embedder
from app.services.menu_search import item_document_text
from app.services.pricing import item_to_catalog

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------- items


def _item_texts(
    db: Session, store_id: int, item_ids: Iterable[int] | None = None
) -> list[tuple[MenuItem, str]]:
    stmt = (
        select(MenuItem, Category.name)
        .join(Category, Category.id == MenuItem.category_id)
        .where(MenuItem.store_id == store_id)
        .order_by(MenuItem.id)
    )
    if item_ids is not None:
        stmt = stmt.where(MenuItem.id.in_(list(item_ids)))
    return [(m, item_document_text(item_to_catalog(m, cat))) for m, cat in db.execute(stmt).all()]


def _is_current(row: ItemEmbedding | KbChunk | None, text_hash: str, emb: Embedder) -> bool:
    return (
        row is not None
        and row.content_hash == text_hash
        and row.embed_provider == emb.provider
        and row.embed_model == emb.model
        and row.embedding is not None
    )


def index_items(
    db: Session,
    store_id: int,
    item_ids: Iterable[int] | None = None,
    embedder: Embedder | None = None,
) -> int:
    """(Re)embed stale items; returns how many were embedded. Raises on embedder errors."""
    emb = embedder or get_embedder()
    rows = _item_texts(db, store_id, item_ids)
    if not rows:
        return 0
    existing = {
        e.item_id: e
        for e in db.scalars(
            select(ItemEmbedding).where(ItemEmbedding.item_id.in_([m.id for m, _ in rows]))
        )
    }
    stale = [
        (m, text, content_hash(text))
        for m, text in rows
        if not _is_current(existing.get(m.id), content_hash(text), emb)
    ]
    if not stale:
        return 0
    vectors = emb.embed_documents([text for _, text, _ in stale])
    for (m, _, text_hash), vector in zip(stale, vectors, strict=True):
        row = existing.get(m.id)
        if row is None:
            row = ItemEmbedding(item_id=m.id, store_id=store_id)
            db.add(row)
        row.embedding = vector
        row.embed_provider = emb.provider
        row.embed_model = emb.model
        row.content_hash = text_hash
    db.commit()
    return len(stale)


def safe_index_items(db: Session, store_id: int, item_ids: Iterable[int] | None = None) -> None:
    try:
        index_items(db, store_id, item_ids)
    except Exception:
        db.rollback()
        logger.warning("Item embedding failed for store=%s; keyword search still works", store_id)


# ---------------------------------------------------------------- knowledge


def rebuild_chunks(db: Session, doc: KbDocument) -> None:
    """Re-chunk a document. Embeddings of unchanged chunk texts are kept."""
    existing = list(db.scalars(select(KbChunk).where(KbChunk.document_id == doc.id)))
    old = {c.content_hash: c for c in existing if c.content_hash and c.embedding is not None}
    for chunk in existing:
        db.delete(chunk)
    db.flush()
    for i, piece in enumerate(chunk_text(doc.body)):
        text_hash = content_hash(embedding_text(doc.title, piece))
        prev = old.get(text_hash)
        db.add(
            KbChunk(
                document_id=doc.id,
                store_id=doc.store_id,
                ord=i,
                title=doc.title,
                text=piece,
                embedding=prev.embedding if prev is not None else None,
                embed_provider=prev.embed_provider if prev is not None else None,
                embed_model=prev.embed_model if prev is not None else None,
                content_hash=text_hash if prev is not None else None,
            )
        )
    db.commit()


def index_chunks(
    db: Session,
    store_id: int,
    document_id: int | None = None,
    embedder: Embedder | None = None,
) -> int:
    """(Re)embed stale chunks; returns how many were embedded. Raises on embedder errors."""
    emb = embedder or get_embedder()
    stmt = select(KbChunk).where(KbChunk.store_id == store_id).order_by(KbChunk.id)
    if document_id is not None:
        stmt = stmt.where(KbChunk.document_id == document_id)
    stale = []
    for chunk in db.scalars(stmt):
        text = embedding_text(chunk.title, chunk.text)
        if not _is_current(chunk, content_hash(text), emb):
            stale.append((chunk, text))
    if not stale:
        return 0
    vectors = emb.embed_documents([text for _, text in stale])
    for (chunk, text), vector in zip(stale, vectors, strict=True):
        chunk.embedding = vector
        chunk.embed_provider = emb.provider
        chunk.embed_model = emb.model
        chunk.content_hash = content_hash(text)
    db.commit()
    return len(stale)


def save_document_index(db: Session, doc: KbDocument) -> None:
    """Chunk always (keyword search needs chunks); embed if the embedder works."""
    rebuild_chunks(db, doc)
    try:
        index_chunks(db, doc.store_id, doc.id)
    except Exception:
        db.rollback()
        logger.warning("Chunk embedding failed for document=%s; keyword search still works", doc.id)


def reindex_store(db: Session, store: Store, embedder: Embedder | None = None) -> tuple[int, int]:
    emb = embedder or get_embedder()
    return index_items(db, store.id, embedder=emb), index_chunks(db, store.id, embedder=emb)


def safe_reindex_store(db: Session, store: Store) -> None:
    try:
        reindex_store(db, store)
    except Exception:
        db.rollback()
        logger.warning("Reindex failed for store=%s; keyword search still works", store.id)


# ---------------------------------------------------------------- status


def document_out(db: Session, doc: KbDocument, emb: Embedder | None = None) -> KbDocumentOut:
    emb = emb or get_embedder()
    chunks = list(db.scalars(select(KbChunk).where(KbChunk.document_id == doc.id)))
    indexed = sum(
        1 for c in chunks if _is_current(c, content_hash(embedding_text(c.title, c.text)), emb)
    )
    return KbDocumentOut(
        id=doc.id,
        store_id=doc.store_id,
        title=doc.title,
        kind=doc.kind,  # type: ignore[arg-type]
        body=doc.body,
        is_active=doc.is_active,
        source_filename=doc.source_filename,
        chunk_count=len(chunks),
        indexed_chunks=indexed,
        updated_at=doc.updated_at,
    )


def knowledge_status(db: Session, store: Store) -> KnowledgeStatus:
    emb = get_embedder()
    items = _item_texts(db, store.id)
    existing = {
        e.item_id: e
        for e in db.scalars(select(ItemEmbedding).where(ItemEmbedding.store_id == store.id))
    }
    items_indexed = sum(
        1 for m, text in items if _is_current(existing.get(m.id), content_hash(text), emb)
    )
    chunks = list(db.scalars(select(KbChunk).where(KbChunk.store_id == store.id)))
    chunks_indexed = sum(
        1 for c in chunks if _is_current(c, content_hash(embedding_text(c.title, c.text)), emb)
    )
    documents = (
        db.scalar(select(func.count(KbDocument.id)).where(KbDocument.store_id == store.id)) or 0
    )
    return KnowledgeStatus(
        embedder=EmbedderInfo(
            provider=emb.provider, model=emb.model, dim=emb.dim, semantic=emb.semantic
        ),
        items_total=len(items),
        items_indexed=items_indexed,
        documents=documents,
        chunks_total=len(chunks),
        chunks_indexed=chunks_indexed,
        relevance=RelevanceConfig(
            provider="jev" if settings.TYPESAFE_API_KEY else "none",
            model=settings.JEV_MODEL if settings.TYPESAFE_API_KEY else None,
            tau=settings.JEV_TAU,
        ),
    )
