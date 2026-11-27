from datetime import UTC, datetime, timedelta

from app.models import Order, PlanRequest
from app.services.timeutil import today_local
from tests.helpers import API


def _order(client, demo, lines, **extra):
    r = client.post(
        f"{API}/kiosk/orders",
        json={"lines": lines, "order_type": "dine_in", "payment_method": "upi", **extra},
        headers=demo["kh"],
    )
    assert r.status_code == 201, r.text
    return r.json()


def test_public_board(client, demo):
    sid = demo["items"]["Solo Box"]["id"]
    o1, o2, o3, o4 = (_order(client, demo, [{"item_id": sid, "qty": 1}]) for _ in range(4))
    h = demo["headers"]
    client.patch(f"{API}/orders/{o2['id']}/status", json={"status": "preparing"}, headers=h)
    for s in ["preparing", "ready"]:
        client.patch(f"{API}/orders/{o3['id']}/status", json={"status": s}, headers=h)
    client.patch(f"{API}/orders/{o4['id']}/status", json={"status": "cancelled"}, headers=h)
    r = client.get(f"{API}/public/stores/demo-store/board")
    assert r.status_code == 200
    assert r.json() == {"preparing": ["D-01", "D-02"], "ready": ["D-03"]}
    assert client.get(f"{API}/public/stores/nope/board").status_code == 404


def test_analytics_numbers(client, demo, db):
    items = demo["items"]
    feast, solo, vsolo = (
        items["Feast for 4"]["id"],
        items["Solo Box"]["id"],
        items["Veg Solo Box"]["id"],
    )
    plan = client.post(
        f"{API}/kiosk/plan",
        json={"budget": 1200, "goal": "protein", "order_type": "dine_in"},
        headers=demo["kh"],
    ).json()
    client.post(
        f"{API}/kiosk/plan", json={"budget": 600, "order_type": "dine_in"}, headers=demo["kh"]
    )
    client.post(
        f"{API}/kiosk/plan/{plan['plan_id']}/choose", json={"tray_index": 0}, headers=demo["kh"]
    )
    # with planner: Feast for 4 -> total 1154 (unlocks 2 free Soft Serves)
    _order(client, demo, [{"item_id": feast, "qty": 1}], plan_id=plan["plan_id"])
    # without planner: Solo Box x1 (261) and Veg Solo Box x1 (230)
    _order(client, demo, [{"item_id": solo, "qty": 1}])
    _order(client, demo, [{"item_id": vsolo, "qty": 1}])
    cancelled = _order(client, demo, [{"item_id": solo, "qty": 5}])
    client.patch(
        f"{API}/orders/{cancelled['id']}/status",
        json={"status": "cancelled"},
        headers=demo["headers"],
    )
    # an order 30 days ago is outside the default window
    old = _order(client, demo, [{"item_id": solo, "qty": 1}])
    db.get(Order, old["id"]).created_at = datetime.now(UTC) - timedelta(days=30)
    db.commit()

    r = client.get(f"{API}/stores/{demo['store']['id']}/analytics", headers=demo["headers"])
    assert r.status_code == 200
    a = r.json()
    assert a["orders"] == 3
    assert a["revenue"] == 1154 + 261 + 230
    assert a["aov"] == round((1154 + 261 + 230) / 3, 2)
    assert a["aov_with_planner"] == 1154 and a["aov_without_planner"] == 245.5
    assert a["planner_use_rate"] == round(1 / 3, 4)
    assert a["tray_acceptance_rate"] == 0.5 and a["ai_share"] == 0.0
    assert a["avg_planner_latency_ms"] is not None
    assert a["offer_unlock_rate"] == round(1 / 3, 4)
    assert a["veg_share"] == round(1 / 3, 4)
    assert a["goal_mix"] == {"any": 1, "protein": 1, "calorie": 0}
    assert a["top_items"][0] == {"item_id": feast, "name": "Feast for 4", "qty": 1, "revenue": 1099}
    assert len(a["top_items"]) == 3
    assert len(a["daily"]) == 7 and a["daily"][-1]["date"] == today_local().isoformat()
    assert a["daily"][-1]["orders"] == 3 and sum(d["orders"] for d in a["daily"]) == 3

    old_day = (today_local() - timedelta(days=30)).isoformat()
    r = client.get(
        f"{API}/stores/{demo['store']['id']}/analytics",
        params={"from": old_day, "to": old_day},
        headers=demo["headers"],
    ).json()
    assert (
        r["orders"] == 1 and r["aov_with_planner"] is None and r["avg_planner_latency_ms"] is None
    )


def test_analytics_empty_and_bad_range(client, demo, db):
    sid = demo["store"]["id"]
    a = client.get(f"{API}/stores/{sid}/analytics", headers=demo["headers"]).json()
    assert a["orders"] == 0 and a["aov"] == 0 and a["planner_use_rate"] == 0 and a["veg_share"] == 0
    r = client.get(
        f"{API}/stores/{sid}/analytics",
        params={"from": "2026-02-01", "to": "2026-01-01"},
        headers=demo["headers"],
    )
    assert r.status_code == 400 and r.json()["code"] == "BAD_DATE_RANGE"
    r = client.get(
        f"{API}/stores/{sid}/analytics",
        params={"from": "2020-01-01", "to": "2026-01-01"},
        headers=demo["headers"],
    )
    assert r.status_code == 400
    assert db.query(PlanRequest).count() == 0
