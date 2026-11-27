"""Kiosk menu search log (Module 8)."""

from typing import Any

from sqlalchemy import Boolean, Float, ForeignKey, Index, Integer, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.base import IdMixin, TimestampMixin


class SearchQuery(IdMixin, TimestampMixin, Base):
    __tablename__ = "search_queries"
    __table_args__ = (
        Index("ix_search_queries_store_normalized", "store_id", "normalized"),
        Index("ix_search_queries_store_created", "store_id", "created_at"),
    )

    store_id: Mapped[int] = mapped_column(
        ForeignKey("stores.id", ondelete="CASCADE"), index=True, nullable=False
    )
    kiosk_id: Mapped[int] = mapped_column(
        ForeignKey("kiosks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    query: Mapped[str] = mapped_column(String(200), nullable=False)
    normalized: Mapped[str] = mapped_column(String(200), nullable=False)
    filters_json: Mapped[Any] = mapped_column(JSONB, nullable=False)
    result_ids: Mapped[Any] = mapped_column(JSONB, nullable=False)
    source: Mapped[str] = mapped_column(String(8), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    added_item_ids: Mapped[Any] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    source_chunk_ids: Mapped[Any] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    retrieval_mode: Mapped[str] = mapped_column(
        String(8), nullable=False, default="keyword", server_default=text("'keyword'")
    )
    relevance_provider: Mapped[str] = mapped_column(
        String(8), nullable=False, default="none", server_default=text("'none'")
    )
    jev_answerable: Mapped[float | None] = mapped_column(Float, nullable=True)
    jev_injection: Mapped[float | None] = mapped_column(Float, nullable=True)
    blocked: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    # how many retrieved candidates Jev dropped (for the "filtered by Jev" rate)
    jev_dropped: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    guardrail_flags: Mapped[Any] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
