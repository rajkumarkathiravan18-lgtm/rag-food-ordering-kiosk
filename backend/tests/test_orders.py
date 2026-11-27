import re
from datetime import timedelta

import pytest

from app.models import Order, Store
from app.services.timeutil import today_local
from tests.helpers import API


def _order(client, demo, lines, order_type="dine_in", payment="upi", **extra):
    return client.post(
        f"{API}/kiosk/orders",
        json={"lines": lines, "order_type": order_type, "payment_method": payment, **extra},
        headers=demo["kh"],
    )


def test_place_order_server_prices_gifts_and_points(client, demo):
    items = demo["items"]
    feast = items["Feast for 4"]
    r = _order(
        client,
        demo,
        [
            {"item_id": feast["id"], "qty": 1, "unit_price": 1},
            {"item_id": items["Cola · Medium"]["id"], "qty": 2},
        ],
        people=4,
        budget=1500,
        goal="any",
    )
    assert r.status_code == 201
    o = r.json()
    assert o["token"] == "D-01" and o["status"] == "new" and o["payment_status"] == "paid"
    assert o["subtotal"] == 1099 + 138 and o["gst"] == 61.85 and o["total"] == 1299
    assert o["saved"] == 134 and o["points_earned"] == 129
    assert o["people"] == 4 and o["budget"] == 1500 and o["goal"] == "any"
    assert o["eta_minutes"] == 8 + 1  # 3 paid items
    paid = [i for i in o["items"] if not i["is_free_gift"]]
    gifts = [i for i in o["items"] if i["is_free_gift"]]
    assert [(i["name_snapshot"], i["unit_price"], i["qty"]) for i in paid] == [
        ("Feast for 4", 1099, 1),
        ("Cola · Medium", 69, 2),
    ]
    assert sorted((g["name_snapshot"], g["qty"], g["unit_price"]) for g in gifts) == [
        ("Cola · Large", 1, 0),
        ("Soft Serve", 2, 0),
    ]
    assert set(o) == {
        "id",
        "token",
        "status",
        "order_type",
        "payment_method",
        "payment_status",
        "people",
        "budget",
        "goal",
        "subtotal",
        "gst",
        "total",
        "saved",
        "points_earned",
        "eta_minutes",
        "items",
        "created_at",
    }


def test_tokens_daily_counter_and_types(client, demo, db):
    sid = demo["items"]["Solo Box"]["id"]
    tokens = [
        _order(client, demo, [{"item_id": sid, "qty": 1}], order_type=t, payment=p).json()
        for t, p in [("dine_in", "upi"), ("takeaway", "counter"), ("dine_in", "card")]
    ]
    assert [t["token"] for t in tokens] == ["D-01", "T-02", "D-03"]
    assert tokens[1]["payment_status"] == "pending"
    assert all(re.fullmatch(r"[DT]-\d{2,}", t["token"]) for t in tokens)
    # simulate yesterday's counter: the next order restarts at 01
    store = db.get(Store, demo["store"]["id"])
    store.token_counter_date = today_local() - timedelta(days=1)
    store.token_counter = 57
    db.commit()
    assert (
        _order(client, demo, [{"item_id": sid, "qty": 1}], order_type="takeaway").json()["token"]
        == "T-01"
    )


def test_order_validation(client, demo):
    item = demo["items"]["Solo Box"]
    client.patch(
        f"{API}/items/{item['id']}/availability",
        json={"is_available": False},
        headers=demo["headers"],
    )
    r = _order(client, demo, [{"item_id": item["id"], "qty": 1}])
    assert r.status_code == 400 and r.json()["code"] == "ITEM_UNAVAILABLE"
    assert _order(client, demo, []).status_code == 400
    ok = demo["items"]["Duo Meal"]["id"]
    r = _order(client, demo, [{"item_id": ok, "qty": 1}], payment="cash")
    assert r.status_code == 400
    r = _order(client, demo, [{"item_id": ok, "qty": 1}], plan_id=99999)
    assert r.status_code == 400 and r.json()["code"] == "PLAN_INVALID"


def test_order_with_plan_and_eta_cap(client, demo):
    plan_id = client.post(
        f"{API}/kiosk/plan", json={"budget": 1200, "order_type": "dine_in"}, headers=demo["kh"]
    ).json()["plan_id"]
    cola = demo["items"]["Cola · Medium"]["id"]
    r = _order(client, demo, [{"item_id": cola, "qty": 60}], plan_id=plan_id)
    assert r.status_code == 201 and r.json()["eta_minutes"] == 8 + 15
    tea = demo["items"]["Lemon Iced Tea"]["id"]
    r = _order(client, demo, [{"item_id": cola, "qty": 60}, {"item_id": tea, "qty": 60}])
    assert r.json()["eta_minutes"] == 25


def test_kiosk_order_lookup(client, demo, api):
    sid = demo["items"]["Solo Box"]["id"]
    o = _order(client, demo, [{"item_id": sid, "qty": 1}]).json()
    r = client.get(f"{API}/kiosk/orders/{o['token']}", headers=demo["kh"])
    assert r.status_code == 200 and r.json()["id"] == o["id"]
    assert client.get(f"{API}/kiosk/orders/d-01", headers=demo["kh"]).json()["id"] == o["id"]
    assert client.get(f"{API}/kiosk/orders/D-99", headers=demo["kh"]).status_code == 404
    # another store's kiosk can't see this order
    other = api.demo_store(api.owner("b@example.com"), slug="other-store")
    assert client.get(f"{API}/kiosk/orders/{o['token']}", headers=other["kh"]).status_code == 404


def test_status_transitions(client, demo):
    h = demo["headers"]
    sid = demo["items"]["Solo Box"]["id"]
    oid = _order(client, demo, [{"item_id": sid, "qty": 1}]).json()["id"]

    def move(s):
        return client.patch(f"{API}/orders/{oid}/status", json={"status": s}, headers=h)

    r = move("ready")
    assert r.status_code == 409 and r.json()["code"] == "BAD_TRANSITION"
    for s in ["preparing", "ready", "collected"]:
        assert move(s).json()["status"] == s
    assert move("cancelled").status_code == 409
    oid2 = _order(client, demo, [{"item_id": sid, "qty": 1}]).json()["id"]
    r = client.patch(f"{API}/orders/{oid2}/status", json={"status": "cancelled"}, headers=h)
    assert r.json()["status"] == "cancelled"
    r = client.patch(f"{API}/orders/{oid2}/status", json={"status": "new"}, headers=h)
    assert r.status_code == 409
    assert move("bogus").status_code == 400


@pytest.mark.parametrize("start", ["new", "preparing", "ready"])
def test_cancel_from_any_open_state(client, demo, db, start):
    sid = demo["items"]["Solo Box"]["id"]
    oid = _order(client, demo, [{"item_id": sid, "qty": 1}]).json()["id"]
    order = db.get(Order, oid)
    order.status = start
    db.commit()
    r = client.patch(
        f"{API}/orders/{oid}/status", json={"status": "cancelled"}, headers=demo["headers"]
    )
    assert r.status_code == 200


def test_list_and_get_orders(client, demo, api):
    h = demo["headers"]
    store_id = demo["store"]["id"]
    sid = demo["items"]["Solo Box"]["id"]
    ids = [_order(client, demo, [{"item_id": sid, "qty": 1}]).json()["id"] for _ in range(3)]
    client.patch(f"{API}/orders/{ids[0]}/status", json={"status": "preparing"}, headers=h)
    listed = client.get(f"{API}/stores/{store_id}/orders", headers=h).json()
    assert [o["id"] for o in listed] == list(reversed(ids))
    prep = client.get(
        f"{API}/stores/{store_id}/orders", params={"status": "preparing"}, headers=h
    ).json()
    assert [o["id"] for o in prep] == [ids[0]]
    past = client.get(
        f"{API}/stores/{store_id}/orders", params={"date": "2020-01-01"}, headers=h
    ).json()
    assert past == []
    assert client.get(f"{API}/orders/{ids[1]}", headers=h).json()["id"] == ids[1]
    assert client.get(f"{API}/orders/99999", headers=h).status_code == 404
    # staff can change status; other owners cannot see the order
    client.post(
        f"{API}/stores/{store_id}/staff",
        json={"email": "s@example.com", "password": "password123"},
        headers=h,
    )
    sh = api.login("s@example.com")
    assert (
        client.patch(
            f"{API}/orders/{ids[1]}/status", json={"status": "preparing"}, headers=sh
        ).status_code
        == 200
    )
    bh = api.owner("b@example.com")["headers"]
    assert client.get(f"{API}/orders/{ids[1]}", headers=bh).status_code == 404
