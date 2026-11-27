"""Server-side pricing: quotes, GST, savings, offers, nutrition and points.

The server is the only source of prices; client-sent prices are never read.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError
from app.models import Category, MenuItem, Offer, Store
from app.schemas.kiosk import Gift, NextOffer, Quote, QuoteLine
from app.services.timeutil import now_utc

SUGGESTION_MAX_GAP = 300


@dataclass(frozen=True)
class CatalogItem:
    id: int
    name: str
    category: str
    price: float
    mrp: float | None
    is_veg: bool
    serves: float
    drinks: int
    sides: float
    desserts: int
    spice_level: int
    kcal: int
    protein_g: int
    tag: str | None
    is_available: bool = True
    description: str = ""
    ingredients: str = ""
    allergens: tuple[str, ...] = ()


@dataclass(frozen=True)
class CatalogOffer:
    id: int
    title: str
    min_total: float
    gift_item_id: int | None
    gift_qty: int
    per_member: bool


@dataclass
class Catalog:
    items: list[CatalogItem]
    offers: list[CatalogOffer]
    gst_rate: float
    points_per_rupee: float
    by_id: dict[int, CatalogItem] = field(init=False)

    def __post_init__(self) -> None:
        self.by_id = {m.id: m for m in self.items}

    @property
    def available(self) -> list[CatalogItem]:
        return [m for m in self.items if m.is_available]


def to_decimal(value: float | int | Decimal) -> Decimal:
    return value if isinstance(value, Decimal) else Decimal(str(value))


def round_money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def round_whole(value: Decimal) -> Decimal:
    return value.quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def offer_is_live(offer: Offer, now: datetime) -> bool:
    if not offer.is_active:
        return False
    if offer.starts_at is not None and offer.starts_at > now:
        return False
    return not (offer.ends_at is not None and offer.ends_at < now)


def live_offers(db: Session, store_id: int) -> list[Offer]:
    now = now_utc()
    rows = db.scalars(
        select(Offer).where(Offer.store_id == store_id).order_by(Offer.min_total, Offer.id)
    ).all()
    return [o for o in rows if offer_is_live(o, now)]


def item_to_catalog(m: MenuItem, category_name: str = "") -> CatalogItem:
    return CatalogItem(
        id=m.id,
        name=m.name,
        category=category_name,
        price=float(m.price),
        mrp=float(m.mrp) if m.mrp is not None else None,
        is_veg=m.is_veg,
        serves=float(m.serves or 0),
        drinks=int(m.drinks or 0),
        sides=float(m.sides or 0),
        desserts=int(m.desserts or 0),
        spice_level=int(m.spice_level or 0),
        kcal=int(m.kcal or 0),
        protein_g=int(m.protein_g or 0),
        tag=m.tag,
        is_available=m.is_available,
        description=m.description or "",
        ingredients=m.ingredients or "",
        allergens=tuple(m.allergens or ()),
    )


def load_catalog(db: Session, store: Store) -> Catalog:
    """All of a store's items (menu order) plus its live offers sorted by min_total."""
    rows = db.execute(
        select(MenuItem, Category.name)
        .join(Category, Category.id == MenuItem.category_id)
        .where(MenuItem.store_id == store.id)
        .order_by(Category.sort_order, Category.id, MenuItem.id)
    ).all()
    items = [item_to_catalog(m, cat) for m, cat in rows]
    offers = [
        CatalogOffer(
            id=o.id,
            title=o.title,
            min_total=float(o.min_total),
            gift_item_id=o.gift_item_id,
            gift_qty=o.gift_qty,
            per_member=o.per_member,
        )
        for o in live_offers(db, store.id)
    ]
    return Catalog(
        items=items,
        offers=offers,
        gst_rate=float(store.gst_rate),
        points_per_rupee=float(store.points_per_rupee),
    )


def merge_lines(lines: Iterable[tuple[int, int]]) -> dict[int, int]:
    cart: dict[int, int] = {}
    for item_id, qty in lines:
        cart[item_id] = cart.get(item_id, 0) + qty
    return cart


def validate_cart(catalog: Catalog, cart: dict[int, int]) -> None:
    for item_id in cart:
        item = catalog.by_id.get(item_id)
        if item is None or not item.is_available:
            raise BadRequestError(f"Item {item_id} is unavailable", "ITEM_UNAVAILABLE")


def gifts_for(catalog: Catalog, total: Decimal, people: int) -> list[Gift]:
    gifts: list[Gift] = []
    for o in catalog.offers:
        if total >= to_decimal(o.min_total):
            qty = o.gift_qty * (people if o.per_member else 1)
            gifts.append(Gift(offer_id=o.id, title=o.title, item_id=o.gift_item_id, qty=qty))
    return gifts


def next_offer_for(catalog: Catalog, total: Decimal) -> NextOffer | None:
    upcoming = [o for o in catalog.offers if to_decimal(o.min_total) > total]
    if not upcoming:
        return None
    o = min(upcoming, key=lambda x: x.min_total)
    gap = to_decimal(o.min_total) - total
    suggested: int | None = None
    if gap <= SUGGESTION_MAX_GAP:
        factor = 1 + to_decimal(catalog.gst_rate)
        fits = [m for m in catalog.available if to_decimal(m.price) * factor >= gap]
        if fits:
            suggested = min(fits, key=lambda m: m.price).id
    return NextOffer(
        offer_id=o.id,
        title=o.title,
        min_total=float(o.min_total),
        gap=float(round_money(gap)),
        suggested_item_id=suggested,
    )


def compute_quote(
    catalog: Catalog,
    cart: dict[int, int],
    people: int | None = None,
    budget: float | None = None,
) -> Quote:
    validate_cart(catalog, cart)
    n_people = people if people and people > 0 else 1
    gst_rate = to_decimal(catalog.gst_rate)
    lines: list[QuoteLine] = []
    subtotal = Decimal("0")
    saved = Decimal("0")
    kcal = 0
    protein = 0
    for item_id, qty in cart.items():
        m = catalog.by_id[item_id]
        price = to_decimal(m.price)
        line_total = price * qty
        subtotal += line_total
        if m.mrp is not None:
            saved += (to_decimal(m.mrp) - price) * qty
        kcal += m.kcal * qty
        protein += m.protein_g * qty
        lines.append(
            QuoteLine(
                item_id=m.id,
                name=m.name,
                is_veg=m.is_veg,
                unit_price=float(price),
                mrp=m.mrp,
                qty=qty,
                line_total=float(round_money(line_total)),
                kcal=m.kcal,
                protein_g=m.protein_g,
            )
        )
    subtotal = round_money(subtotal)
    gst = round_money(subtotal * gst_rate)
    total = round_whole(subtotal + gst)
    budget_left = float(round_money(to_decimal(budget) - total)) if budget is not None else None
    points = math.floor(total * to_decimal(catalog.points_per_rupee))
    return Quote(
        lines=lines,
        gifts=gifts_for(catalog, total, n_people),
        subtotal=float(subtotal),
        gst=float(gst),
        total=float(total),
        saved=float(round_money(saved)),
        people=n_people,
        per_person=float(round_money(total / n_people)),
        budget=budget,
        budget_left=budget_left,
        next_offer=next_offer_for(catalog, total),
        kcal_per_person=round(kcal / n_people, 1),
        protein_per_person=round(protein / n_people, 1),
        points=points,
    )
