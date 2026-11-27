"""Store and kiosk models."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import IdMixin, TimestampMixin

if TYPE_CHECKING:
    from app.models.user import User


class Store(IdMixin, TimestampMixin, Base):
    __tablename__ = "stores"

    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    gst_rate: Mapped[Decimal] = mapped_column(
        Numeric(4, 3), nullable=False, default=Decimal("0.05")
    )
    brand_color: Mapped[str] = mapped_column(String(16), nullable=False, default="#F2A007")
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    points_per_rupee: Mapped[Decimal] = mapped_column(
        Numeric(5, 3), nullable=False, default=Decimal("0.1")
    )
    idle_reset_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=150)
    token_counter_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    token_counter: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    owner: Mapped[User] = relationship("User", back_populates="stores", foreign_keys=[owner_id])


class Kiosk(IdMixin, TimestampMixin, Base):
    __tablename__ = "kiosks"

    store_id: Mapped[int] = mapped_column(
        ForeignKey("stores.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
