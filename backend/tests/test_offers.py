from tests.helpers import API


def test_offer_crud_and_validation(client, demo):
    h = demo["headers"]
    sid = demo["store"]["id"]
    offers = client.get(f"{API}/stores/{sid}/offers", headers=h).json()
    assert [o["min_total"] for o in offers] == [799, 1199, 4999]
    assert offers[2]["per_member"] is True and offers[0]["gift_qty"] == 2
    assert set(offers[0]) == {
        "id",
        "store_id",
        "title",
        "min_total",
        "gift_item_id",
        "gift_qty",
        "per_member",
        "is_active",
        "starts_at",
        "ends_at",
    }
    cola = demo["items"]["Cola · Medium"]
    body = {"title": "Free Cola", "min_total": 500, "gift_item_id": cola["id"]}
    r = client.post(f"{API}/stores/{sid}/offers", json=body, headers=h)
    assert r.status_code == 201
    offer = r.json()
    assert offer["gift_qty"] == 1 and offer["per_member"] is False and offer["is_active"] is True
    r = client.put(
        f"{API}/offers/{offer['id']}",
        json={**body, "min_total": 550, "is_active": False},
        headers=h,
    )
    assert r.json()["min_total"] == 550 and r.json()["is_active"] is False
    r = client.post(f"{API}/stores/{sid}/offers", json={**body, "gift_item_id": 99999}, headers=h)
    assert r.status_code == 400 and r.json()["code"] == "GIFT_ITEM_INVALID"
    r = client.post(
        f"{API}/stores/{sid}/offers",
        json={**body, "starts_at": "2026-02-01T00:00:00Z", "ends_at": "2026-01-01T00:00:00Z"},
        headers=h,
    )
    assert r.status_code == 400
    assert client.delete(f"{API}/offers/{offer['id']}", headers=h).status_code == 204
    assert client.delete(f"{API}/offers/{offer['id']}", headers=h).status_code == 404


def test_kiosk_config_offers_window(client, demo):
    h = demo["headers"]
    sid = demo["store"]["id"]
    base = {"title": "Future", "min_total": 100, "gift_item_id": None}
    client.post(
        f"{API}/stores/{sid}/offers", json={**base, "starts_at": "2999-01-01T00:00:00Z"}, headers=h
    )
    client.post(
        f"{API}/stores/{sid}/offers",
        json={**base, "title": "Past", "ends_at": "2000-01-01T00:00:00Z"},
        headers=h,
    )
    client.post(
        f"{API}/stores/{sid}/offers", json={**base, "title": "Off", "is_active": False}, headers=h
    )
    client.post(
        f"{API}/stores/{sid}/offers", json={**base, "title": "Live", "min_total": 300}, headers=h
    )
    cfg = client.get(f"{API}/kiosk/config", headers=demo["kh"]).json()
    assert [o["title"] for o in cfg["offers"]] == [
        "Live",
        "2 free Soft Serves",
        "Free Large Cola",
        "Free Soft Serve for every member",
    ]
