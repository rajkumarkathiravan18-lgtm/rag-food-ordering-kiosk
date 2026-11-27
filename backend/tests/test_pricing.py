import pytest

from app.exceptions import BadRequestError
from app.services.pricing import Catalog, CatalogItem, CatalogOffer, compute_quote
from tests.helpers import API, demo_catalog, demo_id


def _item(id_, price, mrp=None, **kw):
    base = dict(
        id=id_,
        name=f"I{id_}",
        category="C",
        price=price,
        mrp=mrp,
        is_veg=True,
        serves=0,
        drinks=0,
        sides=0,
        desserts=0,
        spice_level=0,
        kcal=100,
        protein_g=10,
        tag=None,
    )
    base.update(kw)
    return CatalogItem(**base)


def _catalog(offers=(), gst=0.05):
    items = [
        _item(1, 499, 595, kcal=1540, protein_g=52),
        _item(2, 69, kcal=180, protein_g=0),
        _item(3, 49),
        _item(4, 333.33),
        _item(5, 10, is_available=False),
    ]
    return Catalog(items=items, offers=list(offers), gst_rate=gst, points_per_rupee=0.1)


def test_quote_math():
    q = compute_quote(_catalog(), {1: 2, 2: 1}, people=3, budget=1200)
    assert q.subtotal == 1067.0
    assert q.gst == 53.35
    assert q.total == 1120.0  # round(1120.35)
    assert q.saved == 192.0  # (595-499)*2
    assert q.per_person == 373.33
    assert q.budget_left == 80.0
    assert q.kcal_per_person == round((1540 * 2 + 180) / 3, 1)
    assert q.protein_per_person == round(104 / 3, 1)
    assert q.points == 112
    assert [ln.line_total for ln in q.lines] == [998.0, 69.0]
    assert q.lines[0].mrp == 595 and q.lines[1].mrp is None


def test_quote_rounding_half_up_and_no_budget():
    # 10 * 1.05 = 10.5 -> rounds up to 11 (JS Math.round), not banker's 10
    cat = Catalog(items=[_item(1, 10)], offers=[], gst_rate=0.05, points_per_rupee=0.1)
    q = compute_quote(cat, {1: 1})
    assert q.total == 11 and q.people == 1 and q.budget is None and q.budget_left is None
    q = compute_quote(_catalog(), {4: 3})
    assert q.subtotal == 999.99 and q.gst == 50.0 and q.total == 1050


def test_gifts_and_next_offer():
    offers = [
        CatalogOffer(
            id=1, title="2 free", min_total=799, gift_item_id=3, gift_qty=2, per_member=False
        ),
        CatalogOffer(
            id=2, title="Cola", min_total=1199, gift_item_id=2, gift_qty=1, per_member=False
        ),
        CatalogOffer(
            id=3, title="Each", min_total=4999, gift_item_id=3, gift_qty=1, per_member=True
        ),
    ]
    cat = _catalog(offers)
    q = compute_quote(cat, {1: 2}, people=4)  # total 1048
    assert [(g.offer_id, g.qty) for g in q.gifts] == [(1, 2)]
    assert q.next_offer.offer_id == 2 and q.next_offer.gap == 151.0
    # cheapest available item with price*1.05 >= 151 -> 333.33 item (499 more expensive)
    assert q.next_offer.suggested_item_id == 4
    q = compute_quote(cat, {1: 10}, people=4)  # total 5240
    assert [(g.offer_id, g.qty) for g in q.gifts] == [(1, 2), (2, 1), (3, 4)]
    assert q.next_offer is None
    q = compute_quote(cat, {2: 1}, people=2)  # total 72 -> gap 727 > 300: no suggestion
    assert (
        q.next_offer.offer_id == 1
        and q.next_offer.gap == 727
        and q.next_offer.suggested_item_id is None
    )


def test_exact_threshold_unlocks():
    offers = [
        CatalogOffer(id=1, title="x", min_total=72, gift_item_id=3, gift_qty=1, per_member=False)
    ]
    q = compute_quote(_catalog(offers), {2: 1})
    assert q.total == 72 and len(q.gifts) == 1 and q.next_offer is None


def test_unavailable_and_unknown_items():
    with pytest.raises(BadRequestError) as e:
        compute_quote(_catalog(), {5: 1})
    assert e.value.code == "ITEM_UNAVAILABLE" and "5" in e.value.message
    with pytest.raises(BadRequestError):
        compute_quote(_catalog(), {404: 1})


def test_quote_endpoint(client, demo):
    items = demo["items"]
    duo, cola = items["Duo Meal"]["id"], items["Cola · Medium"]["id"]
    r = client.post(
        f"{API}/kiosk/quote",
        json={
            "lines": [
                {"item_id": duo, "qty": 1, "unit_price": 1},
                {"item_id": cola, "qty": 2},
                {"item_id": duo, "qty": 1},
            ],
            "people": 2,
            "budget": 1200,
        },
        headers=demo["kh"],
    )
    assert r.status_code == 200
    q = r.json()
    assert q["subtotal"] == 499 * 2 + 69 * 2  # server price, client price ignored, lines merged
    assert q["total"] == round((499 * 2 + 69 * 2) * 1.05)
    assert [g["title"] for g in q["gifts"]] == ["2 free Soft Serves"]
    assert q["next_offer"]["title"] == "Free Large Cola"
    assert set(q) == {
        "lines",
        "gifts",
        "subtotal",
        "gst",
        "total",
        "saved",
        "people",
        "per_person",
        "budget",
        "budget_left",
        "next_offer",
        "kcal_per_person",
        "protein_per_person",
        "points",
    }
    r = client.post(
        f"{API}/kiosk/quote", json={"lines": [{"item_id": 99999, "qty": 1}]}, headers=demo["kh"]
    )
    assert r.status_code == 400 and r.json()["code"] == "ITEM_UNAVAILABLE"
    r = client.post(
        f"{API}/kiosk/quote", json={"lines": [{"item_id": duo, "qty": 61}]}, headers=demo["kh"]
    )
    assert r.status_code == 400
    r = client.post(f"{API}/kiosk/quote", json={"lines": []}, headers=demo["kh"])
    assert r.status_code == 200 and r.json()["total"] == 0


def test_per_member_gift_in_demo_catalog():
    cat = demo_catalog()
    q = compute_quote(cat, {demo_id("teamnv"): 2}, people=15)
    assert q.total == round(2799 * 2 * 1.05)
    per_member = [g for g in q.gifts if g.title == "Free Soft Serve for every member"]
    assert per_member[0].qty == 15
