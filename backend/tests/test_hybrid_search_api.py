import json
from types import SimpleNamespace

from app.models import ItemEmbedding, KbChunk, MenuItem
from app.services import ai_search, embeddings
from app.services.hybrid_search import NO_INFO, SAFETY_LINE
from tests.helpers import API


def search(client, demo, q):
    r = client.post(f"{API}/kiosk/search", json={"query": q}, headers=demo["kh"])
    assert r.status_code == 200, r.text
    return r.json()


def names(demo, body):
    by_id = {i["id"]: i for i in demo["items"].values()}
    return [by_id[r["item_id"]]["name"] for r in body["results"]]


def full_items(client, demo):
    rows = client.get(f"{API}/stores/{demo['store']['id']}/items", headers=demo["headers"]).json()
    return {i["id"]: i for i in rows}


def test_paneer_burger_egg_free(client, demo):
    body = search(client, demo, "is the paneer burger egg-free?")
    assert "Paneer Crunch Burger" in names(demo, body)
    assert body["answer"].startswith("Paneer Crunch Burger has no egg in its listed ingredients.")
    assert body["answer"].endswith(SAFETY_LINE)
    assert (
        body["sources"][0]["title"] == "Allergen guide" and body["sources"][0]["kind"] == "allergen"
    )
    assert body["filters"]["exclude_allergens"] == ["egg"]
    assert body["retrieval"] == {"mode": "hybrid", "embedder": "hash:v1"}


def test_nuts(client, demo):
    items = full_items(client, demo)
    for q in ["which items have nuts?", "nut free veg burger"]:
        body = search(client, demo, q)
        assert body["results"]
        assert all("nuts" not in items[r["item_id"]]["allergens"] for r in body["results"])
        assert SAFETY_LINE in body["answer"]
        assert "Allergen guide" in [s["title"] for s in body["sources"]]
    body = search(client, demo, "which items have nuts?")
    assert "Choco Sundae" in body["answer"]


def test_jain(client, demo):
    items = full_items(client, demo)
    body = search(client, demo, "jain options")
    assert body["filters"]["jain"] is True and body["results"]
    for r in body["results"]:
        item = items[r["item_id"]]
        assert item["is_veg"] and not {"egg", "onion_garlic"} & set(item["allergens"])
    assert body["sources"][0]["title"] == "Jain & vegetarian options"
    assert SAFETY_LINE in body["answer"]


def test_closing_time_answered_from_knowledge(client, demo):
    body = search(client, demo, "what time do you close?")
    assert body["results"] == [] and "23:00" in body["answer"]
    assert body["answer"].startswith("From our info:")
    assert body["sources"][0]["title"] == "Opening hours & contact"
    assert "Sample information" not in body["sources"][0]["snippet"]
    search(client, demo, "caviar")
    a = client.get(f"{API}/stores/{demo['store']['id']}/analytics", headers=demo["headers"]).json()
    assert a["unanswered_searches"] == [{"query": "caviar", "count": 1}]
    assert a["knowledge_answer_rate"] == 0.5


def test_fizzy_drink_colas_first(client, demo):
    top = names(demo, search(client, demo, "fizzy drink"))[:3]
    assert all("Cola" in n for n in top)


def test_offer_terms(client, demo):
    body = search(client, demo, "how does the free soft serve offer work")
    assert body["sources"][0]["title"] == "Offer terms" and body["sources"][0]["kind"] == "offer"
    assert "Soft Serve" in body["answer"]


def test_no_items_no_knowledge(client, demo):
    body = search(client, demo, "caviar")
    assert body["results"] == [] and body["sources"] == []
    assert "couldn't find" in body["answer"]


def test_embedder_failure_on_item_save(client, demo, db, monkeypatch):
    def boom(self, texts):
        raise RuntimeError("embedder down")

    monkeypatch.setattr(embeddings.HashEmbedder, "embed_documents", boom)
    cat_id = demo["items"]["Cola · Medium"]["category_id"]
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/items",
        json={
            "category_id": cat_id,
            "name": "Mango Fizz",
            "description": "Sparkling mango soda",
            "price": 79,
            "is_veg": True,
            "drinks": 1,
            "kcal": 150,
            "protein_g": 0,
        },
        headers=demo["headers"],
    )
    assert r.status_code == 201
    new_id = r.json()["id"]
    assert db.query(ItemEmbedding).filter_by(item_id=new_id).count() == 0
    body = search(client, demo, "mango")
    assert body["retrieval"]["mode"] == "hybrid"  # others still have vectors
    assert (
        names(demo | {"items": {**demo["items"], "Mango Fizz": r.json()}}, body)[0] == "Mango Fizz"
    )
    # document writes are also failure-safe: chunks saved, unembedded
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/knowledge",
        json={"title": "Wifi", "kind": "faq", "body": "Ask staff for the wifi password."},
        headers=demo["headers"],
    )
    assert r.status_code == 201 and r.json()["chunk_count"] == 1 and r.json()["indexed_chunks"] == 0
    body = search(client, demo, "wifi password?")
    assert body["sources"][0]["title"] == "Wifi"  # full-text still finds it


def test_query_embedding_failure_uses_keyword(client, demo, monkeypatch):
    def boom(self, text):
        raise RuntimeError("down")

    monkeypatch.setattr(embeddings.HashEmbedder, "embed_query", boom)
    body = search(client, demo, "kuch meetha")
    assert body["retrieval"]["mode"] == "keyword" and body["answer"] == "Here are 4 desserts."


def test_item_update_reembeds_only_that_item(client, demo, db):
    item = demo["items"]["Cola · Medium"]
    before = {e.item_id: e.content_hash for e in db.query(ItemEmbedding)}
    client.put(
        f"{API}/items/{item['id']}",
        json={**item, "ingredients": "water, sugar, fizz"},
        headers=demo["headers"],
    )
    db.expire_all()
    after = {e.item_id: e.content_hash for e in db.query(ItemEmbedding)}
    changed = [k for k in after if after[k] != before[k]]
    assert changed == [item["id"]]


def test_category_rename_reembeds(client, demo, db):
    cat_id = demo["items"]["Cola · Medium"]["category_id"]
    before = {e.item_id: e.content_hash for e in db.query(ItemEmbedding)}
    client.put(
        f"{API}/categories/{cat_id}",
        json={"name": "Cold Drinks", "sort_order": 8},
        headers=demo["headers"],
    )
    db.expire_all()
    after = {e.item_id: e.content_hash for e in db.query(ItemEmbedding)}
    assert sum(after[k] != before[k] for k in after) == 4  # the 4 items in that category


def test_csv_ingredients_and_allergens(client, api, owner, db):
    h = owner["headers"]
    sid = api.store(h)["id"]
    csv_text = "\n".join(
        [
            "category,name,description,price,mrp,is_veg,serves,drinks,sides,desserts,spice_level,kcal,protein_g,tag,ingredients,allergens",
            'Burgers,Egg Burger,x,99,,false,1,0,0,0,0,400,20,,"egg, bun",egg; gluten',
            "Burgers,Bad,x,99,,true,1,0,0,0,0,400,20,,,shellfish",
        ]
    )
    r = client.post(
        f"{API}/stores/{sid}/items/import", files={"file": ("m.csv", csv_text.encode())}, headers=h
    ).json()
    assert r["created"] == 1 and r["errors"][0]["row"] == 3
    item = db.query(MenuItem).filter_by(name="Egg Burger").one()
    assert item.allergens == ["egg", "gluten"] and item.ingredients == "egg, bun"
    assert db.query(ItemEmbedding).filter_by(item_id=item.id).count() == 1


def test_allergen_validation_on_item(client, demo):
    item = demo["items"]["Cola · Medium"]
    r = client.put(
        f"{API}/items/{item['id']}",
        json={**item, "allergens": ["milk", "milk", "egg"]},
        headers=demo["headers"],
    )
    assert r.json()["allergens"] == ["milk", "egg"]
    r = client.put(
        f"{API}/items/{item['id']}",
        json={**item, "allergens": ["shellfish"]},
        headers=demo["headers"],
    )
    assert r.status_code == 400


class FakeMessages:
    def __init__(self, payload):
        self.payload, self.calls = payload, []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(
            stop_reason="end_turn",
            content=[SimpleNamespace(type="text", text=json.dumps(self.payload))],
        )


def _ai(monkeypatch, payload):
    from app.config import settings

    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "k")
    msgs = FakeMessages(payload)
    client = SimpleNamespace(beta=SimpleNamespace(messages=msgs), messages=msgs)
    monkeypatch.setattr(ai_search, "get_client", lambda: client)
    return msgs


def test_ai_answer_with_knowledge_sources(client, demo, db, monkeypatch):
    hours = db.query(KbChunk).filter_by(title="Opening hours & contact").first()
    msgs = _ai(
        monkeypatch,
        {
            "answer": "We close at 23:00 every day.",
            "picks": [],
            "suggestions": [],
            "source_ids": [hours.id, 99999],
        },
    )
    body = search(client, demo, "what time do you close?")
    assert body["source"] == "ai" and body["answer"] == "We close at 23:00 every day."
    assert [s["chunk_id"] for s in body["sources"]] == [hours.id]  # unknown id dropped
    prompt = msgs.calls[0]["messages"][0]["content"]
    assert "KNOWLEDGE" in prompt and f'"id": {hours.id}' in prompt
    assert "Sample information" not in prompt
    assert NO_INFO in msgs.calls[0]["system"]


def test_ai_allergen_answer_gets_safety_line_and_named_item(client, demo, monkeypatch):
    paneer = demo["items"]["Paneer Crunch Burger"]["id"]
    msgs = _ai(
        monkeypatch,
        {
            "answer": "Yes, it uses egg-free mint mayo.",
            "picks": [{"id": paneer, "reason": "Egg-free mint mayo"}],
            "suggestions": [],
            "source_ids": [],
        },
    )
    body = search(client, demo, "is the paneer burger egg-free?")
    assert body["answer"] == f"Yes, it uses egg-free mint mayo. {SAFETY_LINE}"
    assert body["results"][0]["item_id"] == paneer
    prompt = msgs.calls[0]["messages"][0]["content"]
    assert (
        "ITEM THE CUSTOMER NAMED" in prompt
        and '"allergens": ["milk", "gluten", "onion_garlic"]' in prompt
    )


def test_seed_backfills_existing_store(client, tmp_path, db):
    from app import seed
    from app.models import KbDocument

    seed.run(key_file=tmp_path / "k")
    # simulate a store seeded before Module 9: clear details and documents
    db.query(MenuItem).update({MenuItem.ingredients: "", MenuItem.allergens: []})
    db.query(KbDocument).delete()
    db.commit()
    seed.run(key_file=tmp_path / "k")
    db.expire_all()
    assert db.query(MenuItem).filter(MenuItem.ingredients == "").count() == 0
    assert db.query(KbDocument).count() == 6
    assert (
        db.query(KbChunk).filter(KbChunk.embedding.is_not(None)).count()
        == db.query(KbChunk).count()
    )
    seed.run(key_file=tmp_path / "k")  # idempotent
    assert db.query(KbDocument).count() == 6


def test_reindex_cli(demo, db, caplog):
    import logging

    from app import reindex

    caplog.set_level(logging.INFO, logger="app.reindex")
    db.query(ItemEmbedding).delete()
    db.commit()
    assert reindex.main(["--store", "demo-store"]) == 0
    assert db.query(ItemEmbedding).count() == 42
    assert any("re-embedded 42 items" in m for m in caplog.messages)
    assert reindex.main(["--store", "nope"]) == 1
    assert reindex.main([]) == 0
