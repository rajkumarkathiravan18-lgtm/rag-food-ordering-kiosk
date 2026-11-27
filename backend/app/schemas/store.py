"""Store and kiosk schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

SLUG_PATTERN = r"^[a-z0-9-]{3,40}$"
COLOR_PATTERN = r"^#[0-9A-Fa-f]{6}$"


class StoreIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(pattern=SLUG_PATTERN)
    gst_rate: float = Field(default=0.05, ge=0, le=0.5)
    brand_color: str = Field(default="#F2A007", pattern=COLOR_PATTERN)
    logo_url: str | None = Field(default=None, max_length=500)
    points_per_rupee: float = Field(default=0.1, ge=0, le=10)
    idle_reset_seconds: int = Field(default=150, ge=30, le=3600)


class StoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    gst_rate: float
    brand_color: str
    logo_url: str | None
    points_per_rupee: float
    idle_reset_seconds: int
    created_at: datetime


class KioskCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class KioskUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    is_active: bool | None = None


class KioskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    store_id: int
    name: str
    is_active: bool
    last_seen_at: datetime | None
    created_at: datetime


class KioskCreated(KioskOut):
    device_key: str


class SeedDemoResult(BaseModel):
    categories: int
    items: int
    offers: int
