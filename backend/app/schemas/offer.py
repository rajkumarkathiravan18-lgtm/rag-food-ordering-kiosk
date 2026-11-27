"""Offer schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class OfferIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    min_total: float = Field(ge=0, le=10_000_000)
    gift_item_id: int | None
    gift_qty: int = Field(default=1, ge=1, le=100)
    per_member: bool = False
    is_active: bool = True
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class OfferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    store_id: int
    title: str
    min_total: float
    gift_item_id: int | None
    gift_qty: int
    per_member: bool
    is_active: bool
    starts_at: datetime | None
    ends_at: datetime | None
