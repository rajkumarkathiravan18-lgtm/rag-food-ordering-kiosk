from datetime import UTC, datetime, timedelta

from app.models import SearchQuery
from tests.helpers import API


def _search(client, demo, query, **extra):
    return client.post(f"{API}/kiosk/search", json={"query": query, **extra}, headers=demo["kh"])


def test_search_contract_and_logging(client, demo, db):
    r = _search(client, demo, "  Spicy veg under ₹200 ")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {
        "search_id",
        "source",
        "answer",
        "filters",
        "results",
        "suggestions",
        "sources",
        "retrieval",  # Module 9 additions
        "relevance",  # Module 9b
        "guardrails",
    }
    assert body["guardrails"] == {"input": [], "output": [], "blocked": False}
    assert body["relevance"] == {
        "provider": "none",
        "model": None,
        "tau": 0.5,
        "answerable": None,
        "injection": None,
        "blocked": False,
        "scores": [],
    }
    assert body["source"] == "rules"
    assert body["answer"] == "Here's 1 spicy veg pick under ₹200."
    assert body["filters"] == {
        "is_veg": True,
        "max_price": 200,
        "max_kcal": None,
        "min_protein": None,
        "spice": "love",
        "kinds": [],
        "categories": [],
        "relaxed": [],
        "exclude_allergens": [],  # Module 9
        "jain": False,  # Module 9
    }
    assert [x["item_id"] for x in body["results"]] == [demo["items"]["Peri Peri Fries"]["id"]]
    res = body["results"][0]
    assert set(res) == {"item_id", "reason", "score"} and res["reason"].startswith("Veg · Spicy")
    assert 0 < len(body["suggestions"]) <= 3
    row = db.get(SearchQuery, body["search_id"])
    assert row.query == "Spicy veg under ₹200" and row.normalized == "spicy veg under ₹200"
    assert row.result_ids == [res["item_id"]] and row.source == "rules"
    assert row.added_item_ids == [] and row.latency_ms >= 0
    assert row.filters_json["spice"] == "love" and row.kiosk_id == demo["kiosk"]["id"]


def test_search_acceptance_via_api(client, demo):
    items = {i["id"]: i for i in demo["items"].values()}
    body = _search(client, demo, "high protein drink").json()
    assert items[body["results"][0]["item_id"]]["name"] == "Protein Lassi"
    body = _search(client, demo, "something light").json()
    assert body["results"] and all(items[x["item_id"]]["kcal"] <= 450 for x in body["results"])
    body = _search(client, demo, "not spicy chicken").json()
    assert all(
        not items[x["item_id"]]["is_veg"] and items[x["item_id"]]["spice_level"] == 0
        for x in body["results"]
    )
    body = _search(client, demo, "caviar").json()
    assert body["results"] == [] and body["suggestions"]
    body = _search(client, demo, "for 3 people under ₹600", people=2).json()
    assert "for 2 people" in body["answer"]


def test_sold_out_items_not_returned(client, demo):
    lassi = demo["items"]["Protein Lassi"]
    client.patch(
        f"{API}/items/{lassi['id']}/availability",
        json={"is_available": False},
        headers=demo["headers"],
    )
    ids = [x["item_id"] for x in _search(client, demo, "lassi").json()["results"]]
    assert lassi["id"] not in ids


def test_search_validation_and_auth(client, demo):
    for bad in ["", "   ", "x" * 201]:
        r = _search(client, demo, bad)
        assert r.status_code == 400 and r.json()["code"] == "VALIDATION_ERROR"
    assert _search(client, demo, "ok", people=0).status_code == 400
    r = client.post(f"{API}/kiosk/search", json={"query": "veg"})
    assert r.status_code == 401 and r.json()["code"] == "KIOSK_KEY_INVALID"
    r = client.post(f"{API}/kiosk/search/1/added", json={"item_id": 1})
    assert r.status_code == 401


def test_search_rate_limited(client, demo, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "KIOSK_RATE_LIMIT_PER_MINUTE", 2)
    assert _search(client, demo, "veg").status_code == 200
    assert _search(client, demo, "veg").status_code == 200
    assert _search(client, demo, "veg").status_code == 429


def test_added(client, demo, api, db):
    sid = _search(client, demo, "paneer").json()["search_id"]
    item = demo["items"]["Paneer Crunch Burger"]["id"]
    other_item = demo["items"]["Veg Roll"]["id"]
    for i in (item, item, other_item):
        r = client.post(f"{API}/kiosk/search/{sid}/added", json={"item_id": i}, headers=demo["kh"])
        assert r.status_code == 204
    db.expire_all()
    assert db.get(SearchQuery, sid).added_item_ids == [item, other_item]
    r = client.post(f"{API}/kiosk/search/{sid}/added", json={"item_id": 99999}, headers=demo["kh"])
    assert r.status_code == 400 and r.json()["code"] == "ITEM_UNAVAILABLE"
    r = client.post(f"{API}/kiosk/search/99999/added", json={"item_id": item}, headers=demo["kh"])
    assert r.status_code == 404
    # a search from another store's kiosk is not visible here
    other = api.demo_store(api.owner("b@example.com"), slug="other-store")
    r = client.post(f"{API}/kiosk/search/{sid}/added", json={"item_id": item}, headers=other["kh"])
    assert r.status_code == 404 and r.json()["code"] == "NOT_FOUND"
    assert (
        client.post(f"{API}/kiosk/search/{sid}/added", json={}, headers=demo["kh"]).status_code
        == 400
    )


def test_search_analytics(client, demo, db):
    item = demo["items"]["Protein Lassi"]["id"]
    ids = [
        _search(client, demo, q).json()["search_id"]
        for q in [
            "High protein drink",
            "high  protein drink",
            "high protein drink",
            "caviar",
            "Caviar",
            "truffle",
            "veg",
        ]
    ]
    client.post(f"{API}/kiosk/search/{ids[0]}/added", json={"item_id": item}, headers=demo["kh"])
    client.post(f"{API}/kiosk/search/{ids[6]}/added", json={"item_id": item}, headers=demo["kh"])
    # outside the default 7-day window
    old = _search(client, demo, "old query").json()["search_id"]
    db.get(SearchQuery, old).created_at = datetime.now(UTC) - timedelta(days=30)
    db.commit()

    a = client.get(f"{API}/stores/{demo['store']['id']}/analytics", headers=demo["headers"]).json()
    assert a["search_count"] == 7
    assert a["search_conversion_rate"] == round(2 / 7, 4)
    assert a["top_searches"][:3] == [
        {"query": "high protein drink", "count": 3, "converted": 1},
        {"query": "caviar", "count": 2, "converted": 0},
        {"query": "veg", "count": 1, "converted": 1},
    ]
    assert a["unanswered_searches"] == [
        {"query": "caviar", "count": 2},
        {"query": "truffle", "count": 1},
    ]


def test_search_analytics_empty(client, demo):
    a = client.get(f"{API}/stores/{demo['store']['id']}/analytics", headers=demo["headers"]).json()
    assert a["search_count"] == 0 and a["search_conversion_rate"] == 0
    assert a["top_searches"] == [] and a["unanswered_searches"] == []
