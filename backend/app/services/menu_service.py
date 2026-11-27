"""Menu helpers: demo seeding and CSV import."""

import csv
import io
import logging
from decimal import Decimal
from typing import Any

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, ConflictError
from app.models import Category, KbChunk, KbDocument, MenuItem, Offer, Store
from app.schemas.menu import ImportError_, ImportResult, MenuItemIn
from app.schemas.store import SeedDemoResult
from app.services.indexing import rebuild_chunks
from app.services.seed_data import (
    DEMO_CATEGORIES,
    DEMO_DOCUMENTS,
    DEMO_ITEM_DETAILS,
    DEMO_ITEMS,
    DEMO_OFFERS,
)

logger = logging.getLogger(__name__)

CSV_COLUMNS = [
    "category",
    "name",
    "description",
    "price",
    "mrp",
    "is_veg",
    "serves",
    "drinks",
    "sides",
    "desserts",
    "spice_level",
    "kcal",
    "protein_g",
    "tag",
]
TRUE_WORDS = {"true", "1", "yes", "y", "veg", "t"}
FALSE_WORDS = {"false", "0", "no", "n", "non-veg", "nonveg", "f", ""}


def menu_is_empty(db: Session, store_id: int) -> bool:
    items = db.scalar(select(func.count(MenuItem.id)).where(MenuItem.store_id == store_id)) or 0
    cats = db.scalar(select(func.count(Category.id)).where(Category.store_id == store_id)) or 0
    return items == 0 and cats == 0


def seed_demo_menu(db: Session, store: Store) -> SeedDemoResult:
    if not menu_is_empty(db, store.id):
        raise ConflictError("This store already has a menu", "MENU_NOT_EMPTY")
    cats: dict[str, Category] = {}
    for i, name in enumerate(DEMO_CATEGORIES):
        cat = Category(store_id=store.id, name=name, sort_order=i)
        db.add(cat)
        cats[name] = cat
    db.flush()
    by_key: dict[str, MenuItem] = {}
    for raw in DEMO_ITEMS:
        item = MenuItem(
            store_id=store.id,
            category_id=cats[raw["category"]].id,
            name=raw["name"],
            description=raw["description"],
            price=Decimal(str(raw["price"])),
            mrp=Decimal(str(raw["mrp"])) if raw["mrp"] is not None else None,
            is_veg=raw["is_veg"],
            serves=Decimal(str(raw["serves"])),
            drinks=raw["drinks"],
            sides=Decimal(str(raw["sides"])),
            desserts=raw["desserts"],
            spice_level=raw["spice_level"],
            kcal=raw["kcal"],
            protein_g=raw["protein_g"],
            tag=raw["tag"],
            is_available=True,
            ingredients=DEMO_ITEM_DETAILS[raw["key"]][0],
            allergens=list(DEMO_ITEM_DETAILS[raw["key"]][1]),
        )
        db.add(item)
        by_key[raw["key"]] = item
    db.flush()
    for o in DEMO_OFFERS:
        db.add(
            Offer(
                store_id=store.id,
                title=o["title"],
                min_total=Decimal(str(o["min_total"])),
                gift_item_id=by_key[o["gift_key"]].id,
                gift_qty=o["gift_qty"],
                per_member=o["per_member"],
                is_active=True,
            )
        )
    db.commit()
    ensure_demo_knowledge(db, store)
    logger.info("Seeded demo menu for store id=%s", store.id)
    return SeedDemoResult(
        categories=len(DEMO_CATEGORIES), items=len(DEMO_ITEMS), offers=len(DEMO_OFFERS)
    )


def ensure_demo_knowledge(db: Session, store: Store) -> tuple[int, int]:
    """Idempotently fill demo item ingredients/allergens (only where both are empty) and
    create the sample knowledge documents that are missing (by title).
    Returns (items updated, documents created). Indexing is the caller's job."""
    by_name = {raw["name"]: raw["key"] for raw in DEMO_ITEMS}
    updated = 0
    for item in db.scalars(select(MenuItem).where(MenuItem.store_id == store.id)):
        key = by_name.get(item.name)
        if key is None or item.ingredients or item.allergens:
            continue
        item.ingredients, allergens = DEMO_ITEM_DETAILS[key]
        item.allergens = list(allergens)
        updated += 1
    titles = set(db.scalars(select(KbDocument.title).where(KbDocument.store_id == store.id)))
    created = 0
    for doc in DEMO_DOCUMENTS:
        if doc["title"] in titles:
            continue
        db.add(
            KbDocument(store_id=store.id, title=doc["title"], kind=doc["kind"], body=doc["body"])
        )
        created += 1
    db.commit()
    if created:
        docs = db.scalars(
            select(KbDocument).where(KbDocument.store_id == store.id).order_by(KbDocument.id)
        ).all()
        for doc_row in docs:
            chunk_count = db.scalar(
                select(func.count(KbChunk.id)).where(KbChunk.document_id == doc_row.id)
            )
            if not chunk_count:
                rebuild_chunks(db, doc_row)
    return updated, created


def _parse_bool(value: str) -> bool:
    v = value.strip().lower()
    if v in TRUE_WORDS:
        return True
    if v in FALSE_WORDS:
        return False
    raise ValueError(f"is_veg must be true or false, got '{value}'")


def _row_payload(row: dict[str, str], category_id: int) -> dict[str, Any]:
    def opt(key: str) -> str | None:
        v = (row.get(key) or "").strip()
        return v or None

    payload: dict[str, Any] = {
        "category_id": category_id,
        "name": (row.get("name") or "").strip(),
        "description": (row.get("description") or "").strip(),
        "price": opt("price"),
        "mrp": opt("mrp"),
        "is_veg": _parse_bool(row.get("is_veg") or ""),
        "kcal": opt("kcal"),
        "protein_g": opt("protein_g"),
        "tag": opt("tag"),
        "ingredients": opt("ingredients") or "",
        "allergens": [
            a.strip().lower().replace(" ", "_")
            for a in (row.get("allergens") or "").split(";")
            if a.strip()
        ],
    }
    for key in ("serves", "drinks", "sides", "desserts", "spice_level"):
        value = opt(key)
        if value is not None:
            payload[key] = int(value) if key == "spice_level" and value.isdigit() else value
    return payload


def import_csv(db: Session, store: Store, content: bytes) -> ImportResult:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise BadRequestError("CSV must be UTF-8 encoded", "CSV_INVALID") from exc
    reader = csv.DictReader(io.StringIO(text))
    header = [h.strip().lower() for h in (reader.fieldnames or [])]
    missing = [c for c in CSV_COLUMNS if c not in header]
    if missing:
        raise BadRequestError(f"CSV is missing columns: {', '.join(missing)}", "CSV_INVALID")
    reader.fieldnames = header

    cats = {
        c.name.strip().lower(): c
        for c in db.scalars(select(Category).where(Category.store_id == store.id)).all()
    }
    next_sort = max((c.sort_order for c in cats.values()), default=-1) + 1
    created = 0
    errors: list[ImportError_] = []
    for row_no, row in enumerate(reader, start=2):
        cat_name = (row.get("category") or "").strip()
        if not cat_name:
            errors.append(ImportError_(row=row_no, message="category is required"))
            continue
        try:
            cat = cats.get(cat_name.lower())
            payload = _row_payload(row, cat.id if cat else 0)
            data = MenuItemIn.model_validate(payload)
        except ValidationError as exc:
            first = exc.errors()[0]
            field = ".".join(str(p) for p in first.get("loc", ()))
            errors.append(ImportError_(row=row_no, message=f"{field}: {first.get('msg')}"))
            continue
        except ValueError as exc:
            errors.append(ImportError_(row=row_no, message=str(exc)))
            continue
        if cat is None:
            cat = Category(store_id=store.id, name=cat_name, sort_order=next_sort)
            next_sort += 1
            db.add(cat)
            db.flush()
            cats[cat_name.lower()] = cat
        values = data.model_dump()
        values["category_id"] = cat.id
        db.add(MenuItem(store_id=store.id, **values))
        created += 1
    db.commit()
    return ImportResult(created=created, errors=errors)
