"""Planner request log (analytics)."""

from decimal import Decimal
from typing import Any

from sqlalchemy import ForeignKey, Index, Integer, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.models.base import IdMixin, TimestampMixin


class PlanRequest(IdMixin, TimestampMixin, Base):
    __tablename__ = "plan_requests"
    __table_args__ = (Index("ix_plan_requests_store_created", "store_id", "created_at"),)

    store_id: Mapped[int] = mapped_column(
        ForeignKey("stores.id", ondelete="CASCADE"), index=True, nullable=False
    )
    kiosk_id: Mapped[int] = mapped_column(
        ForeignKey("kiosks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    raw_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    budget: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    people: Mapped[int] = mapped_column(Integer, nullable=False)
    vegetarians: Mapped[int] = mapped_column(Integer, nullable=False)
    goal: Mapped[str] = mapped_column(String(16), nullable=False)
    kcal_cap: Mapped[int | None] = mapped_column(Integer, nullable=True)
    spice: Mapped[str | None] = mapped_column(String(8), nullable=True)
    source: Mapped[str] = mapped_column(String(8), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    trays_json: Mapped[Any] = mapped_column(JSONB, nullable=False)
    chosen_tray_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    guardrail_flags: Mapped[Any] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
