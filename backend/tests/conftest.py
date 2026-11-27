"""Test fixtures: Postgres test DB, isolated per test via TRUNCATE."""

import os

os.environ["DATABASE_URL"] = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://test:test@localhost:5432/test_db"
)
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["SECRET_KEY"] = "test-secret-key"
os.environ["GOOGLE_CLIENT_ID"] = ""
os.environ["GOOGLE_CLIENT_SECRET"] = ""
os.environ["EMBEDDINGS_PROVIDER"] = "hash"
os.environ["VOYAGE_API_KEY"] = ""

import logging  # noqa: E402
from collections.abc import Generator, Iterator  # noqa: E402
from typing import Any  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app import models  # noqa: E402,F401
from app.auth.dependencies import kiosk_rate_limiter  # noqa: E402
from app.config import settings  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services import embeddings  # noqa: E402
from tests.helpers import Api  # noqa: E402

for _name in ("httpx", "httpx2"):
    logging.getLogger(_name).setLevel(logging.WARNING)


@pytest.fixture(scope="session", autouse=True)
def _schema() -> Iterator[None]:
    # pgvector must exist before the vector columns are created (works on any fresh database).
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "")
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "hash")
    monkeypatch.setattr(settings, "VOYAGE_API_KEY", "")
    embeddings.reset_cache()
    kiosk_rate_limiter.reset()
    yield
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture
def db() -> Generator[Session, None, None]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c


@pytest.fixture
def api(client: TestClient) -> Api:
    return Api(client)


@pytest.fixture
def owner(api: Api) -> dict[str, Any]:
    return api.owner("owner@example.com")


@pytest.fixture
def demo(api: Api, owner: dict[str, Any]) -> dict[str, Any]:
    """Owner + store 'demo-store' seeded with the prototype menu + one kiosk."""
    return api.demo_store(owner, slug="demo-store")
