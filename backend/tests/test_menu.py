from tests.helpers import API

CSV_HEADER = (
    "category,name,description,price,mrp,is_veg,serves,drinks,sides,desserts,"
    "spice_level,kcal,protein_g,tag"
)


def _item_body(category_id, **over):
    body = {
        "category_id": category_id,
        "name": "Burger",
        "description": "Tasty",
        "price": 150,
        "mrp": 180,
        "is_veg": False,
        "serves": 1,
        "kcal": 500,
        "protein_g": 25,
    }
    body.update(over)
    return body


def test_category_and_item_crud(api, client, owner):
    h = owner["headers"]
    sid = api.store(h)["id"]
    r = client.post(
        f"{API}/stores/{sid}/categories", json={"name": "Burgers", "sort_order": 2}, headers=h
    )
    assert r.status_code == 201
    cat = r.json()
    assert cat == {"id": cat["id"], "store_id": sid, "name": "Burgers", "sort_order": 2}
    r = client.put(
        f"{API}/categories/{cat['id']}", json={"name": "Buns", "sort_order": 1}, headers=h
    )
    assert r.json()["name"] == "Buns"
    r = client.post(f"{API}/stores/{sid}/items", json=_item_body(cat["id"]), headers=h)
    assert r.status_code == 201
    item = r.json()
    assert item["price"] == 150 and item["mrp"] == 180 and item["drinks"] == 0
    assert item["spice_level"] == 0 and item["is_available"] is True and item["tag"] is None
    expected = {
        "id",
        "store_id",
        "category_id",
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
        "image_url",
        "is_available",
        "ingredients",  # Module 9
        "allergens",  # Module 9
    }
    assert set(item) == expected
    r = client.put(
        f"{API}/items/{item['id']}",
        json=_item_body(cat["id"], price=160.5, spice_level=2),
        headers=h,
    )
    assert r.json()["price"] == 160.5 and r.json()["spice_level"] == 2
    assert client.get(f"{API}/items/{item['id']}", headers=h).json()["price"] == 160.5
    r = client.delete(f"{API}/categories/{cat['id']}", headers=h)
    assert r.status_code == 409 and r.json()["code"] == "CATEGORY_NOT_EMPTY"
    assert client.delete(f"{API}/items/{item['id']}", headers=h).status_code == 204
    assert client.get(f"{API}/items/{item['id']}", headers=h).status_code == 404
    assert client.delete(f"{API}/categories/{cat['id']}", headers=h).status_code == 204


def test_item_validation(api, client, owner):
    h = owner["headers"]
    sid = api.store(h)["id"]
    cat = client.post(f"{API}/stores/{sid}/categories", json={"name": "C"}, headers=h).json()
    assert (
        client.post(
            f"{API}/stores/{sid}/items", json=_item_body(cat["id"], spice_level=3), headers=h
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"{API}/stores/{sid}/items", json=_item_body(cat["id"], price=-1), headers=h
        ).status_code
        == 400
    )
    r = client.post(f"{API}/stores/{sid}/items", json=_item_body(9999), headers=h)
    assert r.status_code == 400 and r.json()["code"] == "CATEGORY_INVALID"


def test_item_filters_and_availability(client, demo):
    h = demo["headers"]
    sid = demo["store"]["id"]
    all_items = client.get(f"{API}/stores/{sid}/items", headers=h).json()
    assert len(all_items) == 42
    veg = client.get(f"{API}/stores/{sid}/items", params={"is_veg": True}, headers=h).json()
    assert veg and all(i["is_veg"] for i in veg)
    q = client.get(f"{API}/stores/{sid}/items", params={"q": "protein lassi"}, headers=h).json()
    assert [i["name"] for i in q] == ["Protein Lassi"]
    cat_id = all_items[0]["category_id"]
    by_cat = client.get(
        f"{API}/stores/{sid}/items", params={"category_id": cat_id}, headers=h
    ).json()
    assert all(i["category_id"] == cat_id for i in by_cat)
    item = demo["items"]["Duo Meal"]
    client.patch(f"{API}/items/{item['id']}/availability", json={"is_available": False}, headers=h)
    off = client.get(f"{API}/stores/{sid}/items", params={"is_available": False}, headers=h).json()
    assert [i["id"] for i in off] == [item["id"]]
    cfg = client.get(f"{API}/kiosk/config", headers=demo["kh"]).json()
    assert item["id"] not in {i["id"] for i in cfg["items"]} and len(cfg["items"]) == 41


def test_seed_demo_counts_and_conflict(api, client, owner):
    h = owner["headers"]
    sid = api.store(h)["id"]
    r = client.post(f"{API}/stores/{sid}/seed-demo", headers=h)
    assert r.json() == {"categories": 10, "items": 42, "offers": 3}
    r = client.post(f"{API}/stores/{sid}/seed-demo", headers=h)
    assert r.status_code == 409 and r.json()["code"] == "MENU_NOT_EMPTY"
    items = {i["name"]: i for i in client.get(f"{API}/stores/{sid}/items", headers=h).json()}
    fam = items["Family Bucket · 8pc"]
    assert fam["serves"] == 3.5 and fam["kcal"] == 2400 and fam["protein_g"] == 180
    assert items["Grilled Chicken · 2pc"]["tag"] == "Not fried"
    assert items["Grilled Chicken Lite Wrap"]["tag"] == "High protein"  # auto tag, as prototype
    assert items["Dessert Party · 10 pcs"]["desserts"] == 10
    assert items["Peri Peri Fries"]["sides"] == 1.5


def test_csv_import(api, client, owner):
    h = owner["headers"]
    sid = api.store(h)["id"]
    client.post(f"{API}/stores/{sid}/categories", json={"name": "Burgers"}, headers=h)
    csv_text = "\n".join(
        [
            CSV_HEADER,
            "Burgers,Crunch Burger,Crispy,179,,false,1,0,0,0,1,500,24,",
            "burgers,Paneer Burger,Paneer,169,199,true,1,0,0,0,0,480,16,New",
            "Drinks,Cola,Chilled,69,,yes,,1,,,,180,0,",
            "Drinks,Bad Price,x,abc,,true,0,1,0,0,0,10,0,",
            "Drinks,Bad Veg,x,10,,maybe,0,1,0,0,0,10,0,",
            ",No Category,x,10,,true,0,1,0,0,0,10,0,",
            "Drinks,Bad Spice,x,10,,true,0,1,0,0,5,10,0,",
        ]
    )
    r = client.post(
        f"{API}/stores/{sid}/items/import",
        files={"file": ("menu.csv", csv_text.encode(), "text/csv")},
        headers=h,
    )
    assert r.status_code == 200
    body = r.json()
    assert body["created"] == 3
    assert [e["row"] for e in body["errors"]] == [5, 6, 7, 8]
    cats = client.get(f"{API}/stores/{sid}/categories", headers=h).json()
    assert sorted(c["name"] for c in cats) == ["Burgers", "Drinks"]
    items = {i["name"]: i for i in client.get(f"{API}/stores/{sid}/items", headers=h).json()}
    assert items["Paneer Burger"]["mrp"] == 199 and items["Paneer Burger"]["tag"] == "New"
    assert items["Cola"]["drinks"] == 1 and items["Cola"]["is_veg"] is True


def test_csv_import_bad_header(api, client, owner):
    h = owner["headers"]
    sid = api.store(h)["id"]
    r = client.post(
        f"{API}/stores/{sid}/items/import",
        files={"file": ("menu.csv", b"name,price\nx,1", "text/csv")},
        headers=h,
    )
    assert r.status_code == 400 and r.json()["code"] == "CSV_INVALID"
    r = client.post(
        f"{API}/stores/{sid}/items/import",
        files={"file": ("menu.csv", b"\xff\xfe\x00bad", "text/csv")},
        headers=h,
    )
    assert r.status_code == 400 and r.json()["code"] == "CSV_INVALID"


def test_delete_item_in_orders_conflicts(client, demo):
    item = demo["items"]["Solo Box"]
    client.post(
        f"{API}/kiosk/orders",
        json={
            "lines": [{"item_id": item["id"], "qty": 1}],
            "order_type": "takeaway",
            "payment_method": "card",
        },
        headers=demo["kh"],
    )
    r = client.delete(f"{API}/items/{item['id']}", headers=demo["headers"])
    assert r.status_code == 409 and r.json()["code"] == "ITEM_IN_USE"
