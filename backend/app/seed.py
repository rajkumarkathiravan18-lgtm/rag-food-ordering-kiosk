"""Idempotent demo seed: `python -m app.seed`.

Creates owner demo@crunchbox.dev / demo1234, store "Crunchbox Demo" (slug "demo") with the
prototype menu and offers, and a kiosk "Front counter". The kiosk's device key is only
retrievable at creation, so it is logged once and written to backend/.demo-kiosk-key
(git-ignored). Re-running reuses the existing key file when it still matches; otherwise the
key is rotated and re-written.
"""

import contextlib
import logging
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.jwt import hash_password
from app.auth.kiosk_keys import format_device_key, parse_device_key, secret_matches
from app.config import settings
from app.database import SessionLocal
from app.models import Kiosk, Store, User
from app.services import indexing, menu_service, store_service

logger = logging.getLogger("app.seed")

DEMO_EMAIL = "demo@crunchbox.dev"
DEMO_PASSWORD = "demo1234"  # noqa: S105 - public demo credential, documented in the README
DEMO_STORE_NAME = "Crunchbox Demo"
DEMO_SLUG = "demo"
DEMO_KIOSK_NAME = "Front counter"
KEY_FILE = Path(__file__).resolve().parent.parent / ".demo-kiosk-key"


def _ensure_owner(db: Session) -> User:
    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            hashed_password=hash_password(DEMO_PASSWORD),
            full_name="Demo Owner",
            role="owner",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        logger.info("Created demo owner %s", DEMO_EMAIL)
    else:
        logger.info("Demo owner %s already exists", DEMO_EMAIL)
    return user


def _ensure_store(db: Session, owner: User) -> Store:
    store = db.scalar(select(Store).where(Store.slug == DEMO_SLUG))
    if store is None:
        store = Store(owner_id=owner.id, name=DEMO_STORE_NAME, slug=DEMO_SLUG)
        db.add(store)
        db.commit()
        db.refresh(store)
        logger.info("Created store %r (slug %s)", DEMO_STORE_NAME, DEMO_SLUG)
    else:
        logger.info("Store slug %s already exists", DEMO_SLUG)
    if menu_service.menu_is_empty(db, store.id):
        counts = menu_service.seed_demo_menu(db, store)
        logger.info(
            "Seeded %s categories, %s items, %s offers",
            counts.categories,
            counts.items,
            counts.offers,
        )
    else:
        logger.info("Menu already present; not re-seeding")
    updated, created = menu_service.ensure_demo_knowledge(db, store)
    if updated or created:
        logger.info(
            "Filled ingredients for %s items; created %s knowledge documents", updated, created
        )
    try:
        items, chunks = indexing.reindex_store(db, store)
        logger.info("Indexed %s items and %s knowledge chunks", items, chunks)
    except Exception:
        db.rollback()
        logger.warning("Embedding failed; search will use keywords until `python -m app.reindex`")
    return store


def _existing_key(kiosk: Kiosk, key_file: Path) -> str | None:
    if not key_file.exists():
        return None
    key = key_file.read_text(encoding="utf-8").strip()
    parsed = parse_device_key(key)
    if parsed and parsed[0] == kiosk.id and secret_matches(parsed[1], kiosk.key_hash):
        return key
    return None


def _ensure_kiosk(db: Session, store: Store, key_file: Path) -> str:
    kiosk = db.scalar(
        select(Kiosk).where(Kiosk.store_id == store.id, Kiosk.name == DEMO_KIOSK_NAME)
    )
    if kiosk is None:
        kiosk, secret = store_service.create_kiosk(db, store, DEMO_KIOSK_NAME)
        key = format_device_key(kiosk.id, secret)
    else:
        if not kiosk.is_active:
            kiosk.is_active = True
            db.commit()
        existing = _existing_key(kiosk, key_file)
        if existing:
            logger.info("Kiosk %r already exists; key file still valid", DEMO_KIOSK_NAME)
            return existing
        key = format_device_key(kiosk.id, store_service.rotate_kiosk_key(db, kiosk))
        logger.info("Kiosk %r existed without a usable key file; rotated its key", DEMO_KIOSK_NAME)
    key_file.write_text(key + "\n", encoding="utf-8")
    with contextlib.suppress(OSError):  # e.g. read-only mounts
        key_file.chmod(0o600)
    return key


def run(key_file: Path = KEY_FILE) -> str:
    """Seed everything; returns the demo kiosk device key."""
    with SessionLocal() as db:
        owner = _ensure_owner(db)
        store = _ensure_store(db, owner)
        key = _ensure_kiosk(db, store, key_file)
    kiosk_url = f"{settings.FRONTEND_URL.rstrip('/')}/k/{DEMO_SLUG}?key={key}"
    logger.info("Demo owner login: %s / %s", DEMO_EMAIL, DEMO_PASSWORD)
    logger.info("Demo kiosk device key (also in %s): %s", key_file, key)
    logger.info("Kiosk URL: %s", kiosk_url)
    return key


if __name__ == "__main__":  # pragma: no cover
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    run()
