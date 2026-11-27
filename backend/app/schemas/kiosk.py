"""Kiosk-facing schemas: config, planner, quote."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import Goal, OrderType, Spice
from app.schemas.menu import CategoryOut, MenuItemOut
from app.schemas.offer import OfferOut
from app.schemas.search import Guardrails


class CartLine(BaseModel):
    item_id: int
    qty: int = Field(ge=1, le=60)


class PlannerInputs(BaseModel):
    budget: float
    people: int
    vegetarians: int
    goal: Goal
    kcal_cap: int | None
    spice: Spice | None


class QuoteLine(BaseModel):
    item_id: int
    name: str
    is_veg: bool
    unit_price: float
    mrp: float | None
    qty: int
    line_total: float
    kcal: int
    protein_g: int


class Gift(BaseModel):
    offer_id: int
    title: str
    item_id: int | None
    qty: int


class NextOffer(BaseModel):
    offer_id: int
    title: str
    min_total: float
    gap: float
    suggested_item_id: int | None


class Quote(BaseModel):
    lines: list[QuoteLine]
    gifts: list[Gift]
    subtotal: float
    gst: float
    total: float
    saved: float
    people: int
    per_person: float
    budget: float | None
    budget_left: float | None
    next_offer: NextOffer | None
    kcal_per_person: float
    protein_per_person: float
    points: int


class Coverage(BaseModel):
    people: int
    vegetarians: int
    veg_mains: float
    nonveg_mains: float
    drinks: float
    desserts: float
    veg_ok: bool
    nonveg_ok: bool
    drinks_ok: bool


class Tray(BaseModel):
    title: str
    badge: str
    pitch: str
    recommended: bool
    lines: list[CartLine]
    quote: Quote
    coverage: Coverage


class PlanResponse(BaseModel):
    plan_id: int
    source: Literal["ai", "rules"]
    note: str | None
    tight_budget: bool
    inputs: PlannerInputs
    trays: list[Tray]
    guardrails: Guardrails = Field(default_factory=Guardrails)


class ParseRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


class PlanRequestIn(BaseModel):
    text: str | None = Field(default=None, max_length=1000)
    budget: float | None = Field(default=None, ge=50, le=200_000)
    people: int | None = Field(default=None, ge=1, le=60)
    vegetarians: int | None = Field(default=None, ge=0, le=60)
    goal: Goal | None = None
    kcal_cap: int | None = Field(default=None, ge=200, le=3000)
    spice: Spice | None = None
    order_type: OrderType = "dine_in"


class ChooseTrayIn(BaseModel):
    tray_index: int = Field(ge=0, le=10)


class QuoteRequest(BaseModel):
    lines: list[CartLine] = Field(max_length=100)
    people: int | None = Field(default=None, ge=1, le=60)
    budget: float | None = Field(default=None, ge=0, le=200_000)


class KioskStoreInfo(BaseModel):
    name: str
    slug: str
    brand_color: str
    logo_url: str | None
    gst_rate: float
    idle_reset_seconds: int
    points_per_rupee: float


class KioskConfig(BaseModel):
    store: KioskStoreInfo
    categories: list[CategoryOut]
    items: list[MenuItemOut]
    offers: list[OfferOut]
