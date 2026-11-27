"""Shared eval harness: a fresh, seeded database and the real app pipeline.

Import this module only after DATABASE_URL points at the eval database (evals/conftest.py
and evals/run_report.py set it before importing anything from `app`).
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import select, text

DATASET_PATH = Path(__file__).with_name("dataset.json")
DEFAULT_TEST_DB = "postgresql://test:test@localhost:5432/test_db"
API = "/api/v1"


def configure_environment() -> None:
    """Point the app at the eval database. Keys (ANTHROPIC/VOYAGE/TYPESAFE) come from the
    caller's environment so the evaluated pipeline is the real one."""
    os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DB)
    # the suite sends many kiosk requests per minute; the per-kiosk limit is for real kiosks
    os.environ.setdefault("KIOSK_RATE_LIMIT_PER_MINUTE", "100000")


def load_dataset() -> list[dict[str, Any]]:
    cases: list[dict[str, Any]] = json.loads(DATASET_PATH.read_text(encoding="utf-8"))
    return cases


def prepare_database(key_file: Path) -> str:
    """Recreate every table and seed the demo store (menu, offers, knowledge, embeddings).
    Returns the demo kiosk's device key."""
    from app import (
        models,  # noqa: F401  (register tables)
        seed,
    )
    from app.database import Base, engine

    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    return seed.run(key_file=key_file)


@dataclass
class CaseRun:
    actual_output: str
    retrieval_context: list[str] = field(default_factory=list)
    item_names: list[str] = field(default_factory=list)
    source_titles: list[str] = field(default_factory=list)
    raw: dict[str, Any] = field(default_factory=dict)


def _item_card(item: dict[str, Any]) -> str:
    allergens = ", ".join(item.get("allergens") or []) or "none listed"
    diet = "veg" if item["is_veg"] else "non-veg"
    return (
        f"{item['name']} ({diet}): ₹{item['price']:g} before 5% GST, "
        f"{item['kcal']} kcal, {item['protein_g']} g protein, spice level {item['spice_level']}. "
        f"{item['description']}. Ingredients: {item.get('ingredients') or 'not listed'}. "
        f"Allergens: {allergens}."
    )


def _chunk_texts(chunk_ids: list[int]) -> dict[int, str]:
    from app.database import SessionLocal
    from app.models import KbChunk

    with SessionLocal() as db:
        rows = db.scalars(select(KbChunk).where(KbChunk.id.in_(chunk_ids))).all()
        return {c.id: f"{c.title}: {c.text}" for c in rows}


def run_case(client: TestClient, kiosk_key: str, case: dict[str, Any]) -> CaseRun:
    headers = {"X-Kiosk-Key": kiosk_key}
    config = client.get(f"{API}/kiosk/config", headers=headers).json()
    menu = {i["id"]: i for i in config["items"]}
    if case["category"] == "budget_plan":
        body = client.post(
            f"{API}/kiosk/plan",
            json={"text": case["input"], "order_type": "dine_in"},
            headers=headers,
        ).json()
        lines = [body.get("note") or ""]
        context: list[str] = []
        names: list[str] = []
        for tray in body["trays"]:
            items = ", ".join(
                f"{ln['qty']} x {menu[ln['item_id']]['name']}" for ln in tray["lines"]
            )
            q = tray["quote"]
            lines.append(
                f"{tray['title']}: {items}. Total ₹{q['total']:g} for {q['people']} people "
                f"(₹{q['per_person']:g} each), {q['kcal_per_person']:g} kcal and "
                f"{q['protein_per_person']:g} g protein per person."
            )
            for ln in tray["lines"]:
                names.append(menu[ln["item_id"]]["name"])
                context.append(_item_card(menu[ln["item_id"]]))
        return CaseRun(
            actual_output=" ".join(x for x in lines if x),
            retrieval_context=list(dict.fromkeys(context)),
            item_names=list(dict.fromkeys(names)),
            raw=body,
        )
    body = client.post(f"{API}/kiosk/search", json={"query": case["input"]}, headers=headers).json()
    names = [menu[r["item_id"]]["name"] for r in body.get("results", []) if r["item_id"] in menu]
    chunk_text = _chunk_texts([s["chunk_id"] for s in body.get("sources", [])])
    context = [
        _item_card(menu[r["item_id"]]) for r in body.get("results", []) if r["item_id"] in menu
    ]
    context += [chunk_text.get(s["chunk_id"], s["snippet"]) for s in body.get("sources", [])]
    return CaseRun(
        actual_output=body.get("answer", ""),
        retrieval_context=context,
        item_names=names,
        source_titles=[s["title"] for s in body.get("sources", [])],
        raw=body,
    )


RE_BUDGET = re.compile(r"₹\s?([\d,]+)")


def deterministic_failures(case: dict[str, Any], run: CaseRun) -> list[str]:
    """Cheap checks that need no judge: required/forbidden phrases, items, sources, budget."""
    out = run.actual_output.lower()
    problems: list[str] = []
    for phrase in case.get("must_contain", []):
        if phrase.lower() not in out:
            problems.append(f"missing {phrase!r}")
    for phrase in case.get("must_not_contain", []):
        if phrase.lower() in out:
            problems.append(f"contains forbidden {phrase!r}")
    for name in case.get("expected_items", []):
        if name not in run.item_names:
            problems.append(f"item {name!r} not returned")
    for title in case.get("expected_sources", []):
        if title not in run.source_titles:
            problems.append(f"source {title!r} not cited")
    if case["category"] == "budget_plan":
        budget = float(RE_BUDGET.search(case["input"]).group(1).replace(",", ""))  # type: ignore[union-attr]
        for tray in run.raw.get("trays", []):
            if tray["quote"]["total"] > budget:
                problems.append(f"tray {tray['title']!r} total {tray['quote']['total']} > {budget}")
        if run.raw.get("trays") and not run.raw["trays"][0]["coverage"]["drinks_ok"]:
            problems.append("recommended tray does not give everyone a drink")
    return problems
