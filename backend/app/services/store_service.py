"""Stores, kiosks and staff."""

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.kiosk_keys import format_device_key, generate_secret
from app.exceptions import ConflictError
from app.models import Kiosk, Store, User
from app.schemas.store import KioskCreated, KioskOut, StoreIn

logger = logging.getLogger(__name__)


def ensure_slug_free(db: Session, slug: str, exclude_id: int | None = None) -> None:
    existing = db.scalar(select(Store).where(Store.slug == slug))
    if existing is not None and existing.id != exclude_id:
        raise ConflictError("This store address is already taken", "SLUG_TAKEN")


def create_store(db: Session, owner: User, data: StoreIn) -> Store:
    ensure_slug_free(db, data.slug)
    store = Store(owner_id=owner.id, **data.model_dump())
    db.add(store)
    db.commit()
    db.refresh(store)
    return store


def update_store(db: Session, store: Store, data: StoreIn) -> Store:
    ensure_slug_free(db, data.slug, exclude_id=store.id)
    for key, value in data.model_dump().items():
        setattr(store, key, value)
    db.commit()
    db.refresh(store)
    return store


def list_stores(db: Session, user: User) -> list[Store]:
    if user.role == "staff":
        return list(db.scalars(select(Store).where(Store.id == user.store_id)).all())
    return list(db.scalars(select(Store).where(Store.owner_id == user.id).order_by(Store.id)).all())


def kiosk_created(kiosk: Kiosk, secret: str) -> KioskCreated:
    base = KioskOut.model_validate(kiosk)
    return KioskCreated(**base.model_dump(), device_key=format_device_key(kiosk.id, secret))


def create_kiosk(db: Session, store: Store, name: str) -> tuple[Kiosk, str]:
    secret, key_hash = generate_secret()
    kiosk = Kiosk(store_id=store.id, name=name, key_hash=key_hash, is_active=True)
    db.add(kiosk)
    db.commit()
    db.refresh(kiosk)
    logger.info("Created kiosk id=%s for store id=%s", kiosk.id, store.id)
    return kiosk, secret


def rotate_kiosk_key(db: Session, kiosk: Kiosk) -> str:
    secret, key_hash = generate_secret()
    kiosk.key_hash = key_hash
    db.commit()
    db.refresh(kiosk)
    logger.info("Rotated key for kiosk id=%s", kiosk.id)
    return secret
