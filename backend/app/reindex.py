"""Re-embed stale menu items and knowledge chunks: `python -m app.reindex [--store <slug>]`."""

import argparse
import logging
import sys

from sqlalchemy import select

from app.database import SessionLocal
from app.models import Store
from app.services.embeddings import get_embedder, label
from app.services.indexing import reindex_store

logger = logging.getLogger("app.reindex")


def run(slug: str | None = None) -> int:
    """Reindex one store (by slug) or all stores. Returns a process exit code."""
    emb = get_embedder()
    with SessionLocal() as db:
        stmt = select(Store).order_by(Store.id)
        if slug:
            stmt = stmt.where(Store.slug == slug)
        stores = list(db.scalars(stmt))
        if slug and not stores:
            logger.error("No store with slug %r", slug)
            return 1
        for store in stores:
            items, chunks = reindex_store(db, store, emb)
            logger.info(
                "Store %s: re-embedded %s items and %s chunks with %s",
                store.slug,
                items,
                chunks,
                label(emb),
            )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Re-embed stale items and knowledge chunks.")
    parser.add_argument("--store", help="store slug (default: all stores)")
    args = parser.parse_args(argv)
    return run(args.store)


if __name__ == "__main__":  # pragma: no cover
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    sys.exit(main())
