from tests.helpers import API


def test_store_crud(api, client, owner):
    h = owner["headers"]
    store = api.store(h, slug="cafe-one")
    assert store["gst_rate"] == 0.05 and store["brand_color"] == "#F2A007"
    assert store["points_per_rupee"] == 0.1 and store["idle_reset_seconds"] == 150
    assert store["logo_url"] is None
    assert set(store) == {
        "id",
        "name",
        "slug",
        "gst_rate",
        "brand_color",
        "logo_url",
        "points_per_rupee",
        "idle_reset_seconds",
        "created_at",
    }
    assert [s["id"] for s in client.get(f"{API}/stores", headers=h).json()] == [store["id"]]
    r = client.put(
        f"{API}/stores/{store['id']}",
        json={"name": "Cafe 1", "slug": "cafe-one", "gst_rate": 0.18, "idle_reset_seconds": 90},
        headers=h,
    )
    assert r.status_code == 200 and r.json()["gst_rate"] == 0.18 and r.json()["name"] == "Cafe 1"
    assert client.get(f"{API}/stores/{store['id']}", headers=h).json()["idle_reset_seconds"] == 90
    assert client.delete(f"{API}/stores/{store['id']}", headers=h).status_code == 204
    assert client.get(f"{API}/stores/{store['id']}", headers=h).status_code == 404


def test_slug_rules(api, client, owner):
    h = owner["headers"]
    api.store(h, slug="taken")
    r = client.post(f"{API}/stores", json={"name": "X", "slug": "taken"}, headers=h)
    assert r.status_code == 409 and r.json()["code"] == "SLUG_TAKEN"
    for bad in ["AB", "Has Space", "UPPER", "x" * 41]:
        r = client.post(f"{API}/stores", json={"name": "X", "slug": bad}, headers=h)
        assert r.status_code == 400, bad
    other = api.store(h, slug="other")
    r = client.put(f"{API}/stores/{other['id']}", json={"name": "X", "slug": "taken"}, headers=h)
    assert r.status_code == 409


def test_owner_isolation(api, client, owner):
    store = api.store(owner["headers"], slug="mine")
    kiosk = api.kiosk(owner["headers"], store["id"])
    b = api.owner("b@example.com")
    hb = b["headers"]
    assert client.get(f"{API}/stores", headers=hb).json() == []
    for path in [
        f"/stores/{store['id']}",
        f"/stores/{store['id']}/kiosks",
        f"/stores/{store['id']}/items",
        f"/stores/{store['id']}/orders",
        f"/stores/{store['id']}/analytics",
    ]:
        assert client.get(API + path, headers=hb).status_code == 404, path
    assert (
        client.put(f"{API}/kiosks/{kiosk['id']}", json={"name": "x"}, headers=hb).status_code == 404
    )
    assert client.delete(f"{API}/stores/{store['id']}", headers=hb).status_code == 404
    assert client.get(f"{API}/stores/99999", headers=owner["headers"]).status_code == 404


def test_kiosks(api, client, owner):
    h = owner["headers"]
    store = api.store(h)
    k = api.kiosk(h, store["id"], name="Front")
    kid, secret = k["device_key"].split(".", 1)
    assert int(kid) == k["id"] and len(secret) >= 24 and k["last_seen_at"] is None
    listed = client.get(f"{API}/stores/{store['id']}/kiosks", headers=h).json()
    assert len(listed) == 1 and "device_key" not in listed[0]
    r = client.put(f"{API}/kiosks/{k['id']}", json={"name": "Back", "is_active": False}, headers=h)
    assert r.json()["name"] == "Back" and r.json()["is_active"] is False
    r = client.post(f"{API}/kiosks/{k['id']}/rotate-key", headers=h)
    assert r.status_code == 200 and r.json()["device_key"] != k["device_key"]
    assert client.post(f"{API}/kiosks/999/rotate-key", headers=h).status_code == 404


def test_staff_permissions(api, client, demo):
    h = demo["headers"]
    sid = demo["store"]["id"]
    r = client.post(
        f"{API}/stores/{sid}/staff",
        json={"email": "staff@example.com", "password": "password123", "full_name": "S"},
        headers=h,
    )
    assert r.status_code == 201 and r.json()["role"] == "staff" and r.json()["store_id"] == sid
    assert len(client.get(f"{API}/stores/{sid}/staff", headers=h).json()) == 1
    sh = api.login("staff@example.com")
    # allowed
    assert [s["id"] for s in client.get(f"{API}/stores", headers=sh).json()] == [sid]
    assert client.get(f"{API}/stores/{sid}", headers=sh).status_code == 200
    assert client.get(f"{API}/stores/{sid}/items", headers=sh).status_code == 200
    assert client.get(f"{API}/stores/{sid}/categories", headers=sh).status_code == 200
    item = next(iter(demo["items"].values()))
    assert client.get(f"{API}/items/{item['id']}", headers=sh).status_code == 200
    r = client.patch(
        f"{API}/items/{item['id']}/availability", json={"is_available": False}, headers=sh
    )
    assert r.status_code == 200 and r.json()["is_available"] is False
    assert client.get(f"{API}/stores/{sid}/orders", headers=sh).status_code == 200
    # forbidden
    forbidden = [
        ("post", "/stores", {"name": "x", "slug": "staff-store"}),
        ("put", f"/stores/{sid}", {"name": "x", "slug": "demo-store"}),
        ("delete", f"/stores/{sid}", None),
        ("get", f"/stores/{sid}/kiosks", None),
        ("post", f"/stores/{sid}/kiosks", {"name": "k"}),
        ("get", f"/stores/{sid}/staff", None),
        ("post", f"/stores/{sid}/categories", {"name": "c"}),
        ("put", f"/items/{item['id']}", {**item}),
        ("delete", f"/items/{item['id']}", None),
        ("get", f"/stores/{sid}/offers", None),
        ("get", f"/stores/{sid}/analytics", None),
        ("put", f"/kiosks/{demo['kiosk']['id']}", {"name": "x"}),
        ("post", f"/stores/{sid}/seed-demo", None),
    ]
    for method, path, body in forbidden:
        kwargs = {"headers": sh}
        if body is not None:
            kwargs["json"] = body
        r = getattr(client, method)(API + path, **kwargs)
        assert r.status_code == 403, (method, path, r.status_code)
        assert r.json()["code"] == "FORBIDDEN"
    # staff of this store can't see another owner's store
    other = api.owner("b@example.com")
    other_store = api.store(other["headers"], slug="b-store")
    assert client.get(f"{API}/stores/{other_store['id']}", headers=sh).status_code == 404


def test_store_delete_cascades_orders(api, client, demo):
    items = demo["items"]
    r = client.post(
        f"{API}/kiosk/orders",
        json={
            "lines": [{"item_id": items["Duo Meal"]["id"], "qty": 1}],
            "order_type": "dine_in",
            "payment_method": "upi",
        },
        headers=demo["kh"],
    )
    assert r.status_code == 201
    assert (
        client.delete(f"{API}/stores/{demo['store']['id']}", headers=demo["headers"]).status_code
        == 204
    )
