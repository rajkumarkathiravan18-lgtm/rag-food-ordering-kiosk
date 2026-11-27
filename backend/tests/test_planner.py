import math

import pytest

from app.schemas.kiosk import PlannerInputs
from app.services.planner import build_trays, cart_stats, format_inr, local_plans, plan_seed
from app.services.text_parser import parse_text
from tests.helpers import API, demo_catalog, demo_id

CAT = demo_catalog()


def plan(inputs: PlannerInputs, catalog=CAT, seed=7):
    return build_trays(local_plans(inputs, catalog, seed=seed), catalog, inputs)


def inp(budget, people, veg, goal="any", kcal_cap=None, spice=None):
    if goal == "calorie" and kcal_cap is None:
        kcal_cap = 700
    return PlannerInputs(
        budget=budget, people=people, vegetarians=veg, goal=goal, kcal_cap=kcal_cap, spice=spice
    )


def test_family_1200_four_people_one_veg():
    trays, tight = plan(parse_text("₹1200, 4 people, 1 veg"))
    assert not tight
    rec = trays[0]
    assert rec.recommended and rec.title == "Best value"
    c = rec.coverage
    assert c.veg_mains >= 1 and c.veg_mains + c.nonveg_mains >= 4 and c.drinks >= 4
    assert c.veg_ok and c.nonveg_ok and c.drinks_ok
    assert rec.quote.total <= 1200
    assert len(trays) == 3 and [t.recommended for t in trays] == [True, False, False]


def test_team_of_15_feeds_everyone_without_spending_it_all():
    trays, tight = plan(parse_text("Team of 15, budget ₹25000, 4 people are veg"))
    rec = trays[0]
    assert not tight
    assert rec.coverage.veg_mains >= 4 and rec.coverage.nonveg_mains >= 11
    assert rec.coverage.drinks >= 15
    assert rec.quote.total < 25000 * 0.5  # generous budget is not padded
    assert rec.quote.budget_left > 12500


@pytest.mark.parametrize("cap", [500, 700, 900])
@pytest.mark.parametrize("people", [1, 3, 6])
def test_calorie_goal_never_exceeds_cap(cap, people):
    i = inp(400 * people + 400, people, min(1, people), goal="calorie", kcal_cap=cap)
    trays, _ = plan(i)
    for t in trays:
        assert t.quote.kcal_per_person <= cap, (t.title, t.quote.kcal_per_person)
        assert t.quote.total <= i.budget


@pytest.mark.parametrize("budget", [200, 350, 600, 1000, 1200, 2500, 5000, 12000, 25000])
@pytest.mark.parametrize("people", [1, 2, 4, 7, 15])
@pytest.mark.parametrize("goal", ["any", "protein", "calorie"])
def test_no_tray_exceeds_budget(budget, people, goal):
    veg = people // 3
    for spice in (None, "avoid"):
        i = inp(budget, people, veg, goal=goal, spice=spice)
        trays, _ = plan(i, seed=plan_seed(i))
        assert trays, "planner must always return at least one tray"
        for t in trays:
            assert t.quote.total <= budget, (t.title, t.quote.total)
            assert all(1 <= ln.qty for ln in t.lines)
            if goal == "calorie":
                assert t.quote.kcal_per_person <= 700


def test_tight_budget_flag_and_fallback_tray():
    trays, tight = plan(inp(300, 4, 1))
    assert tight
    # protein goal at a tight budget: recommended tray swaps to plain value coverage
    i = inp(700, 4, 1, goal="protein")
    planned = local_plans(i, CAT, seed=1)
    assert planned[0].title == "Everyone covered"
    assert planned[0].badge == "Fits a tight budget"
    assert "tight for 4" in planned[0].pitch


def test_all_veg_only_veg_items_and_spice_avoid():
    i = inp(2500, 6, 6, spice="avoid")
    for t in plan(i)[0]:
        for ln in t.lines:
            item = CAT.by_id[ln.item_id]
            assert item.is_veg and item.spice_level < 2


def test_per_item_cap_and_deterministic_seed():
    i = inp(5000, 6, 2)
    a = local_plans(i, CAT, seed=42)
    b = local_plans(i, CAT, seed=42)
    assert [p.cart for p in a] == [p.cart for p in b]
    cap = max(2, math.ceil(6 / 3))
    for p in a:
        assert max(p.cart.values()) <= cap


def test_dedupes_identical_trays():
    # A one-item menu makes every strategy build the same tray.
    from app.services.pricing import Catalog

    only = [m for m in CAT.items if m.name == "Solo Box" or m.name == "Cola · Medium"]
    cat = Catalog(items=only, offers=[], gst_rate=0.05, points_per_rupee=0.1)
    planned = local_plans(inp(270, 1, 0), cat)
    assert len(planned) == 1


def test_drink_reserve_uses_cheapest_store_drink():
    # With colas removed, the cheapest standalone drink is Zero Sugar Cola (69) still;
    # remove it too and the reserve should use Lemon Iced Tea / Lassi prices.
    cat = demo_catalog(unavailable={"colaM", "zero"})
    trays, _ = plan(inp(1200, 4, 1), catalog=cat)
    assert trays[0].coverage.drinks >= 4 and trays[0].quote.total <= 1200


def test_per_member_gift_item_skipped_when_offer_reached():
    trays, _ = plan(parse_text("Team of 15, budget ₹25000, 4 people are veg"))
    serve = demo_id("serve")
    for t in trays:
        if t.quote.total >= 4999:
            gifts = {g.title: g.qty for g in t.quote.gifts}
            assert gifts.get("Free Soft Serve for every member") == 15
        qty = {ln.item_id: ln.qty for ln in t.lines}
        if t.quote.total >= 4999:
            # everyone already gets one free: never charge for soft serves on top
            assert qty.get(serve, 0) == 0, (t.title, qty.get(serve))
        assert qty.get(serve, 0) <= 15


@pytest.mark.parametrize(
    "text",
    [
        "Team of 15, budget ₹25000, 4 people are veg",
        "₹6000, 12 people, 3 veg",
        "₹9000, 20 people, 5 veg",
        "₹8000, 10 people, all veg",
    ],
)
def test_never_pays_for_an_item_everyone_already_gets_free(text):
    per_member = {o.id: o for o in CAT.offers if o.per_member}
    trays, _ = plan(parse_text(text))
    for t in trays:
        qty = {ln.item_id: ln.qty for ln in t.lines}
        for g in t.quote.gifts:
            if g.offer_id in per_member and g.item_id is not None:
                assert qty.get(g.item_id, 0) == 0, (text, t.title)
        assert t.quote.total <= t.quote.budget


def test_gift_swap_keeps_the_offer_and_stays_lean():
    trays, _ = plan(parse_text("Team of 15, budget ₹25000, 4 people are veg"))
    rec = trays[0]
    assert any(g.title == "Free Soft Serve for every member" for g in rec.quote.gifts)
    # topping back up to the ₹4,999 offer must not overshoot it by much
    assert rec.quote.total < 4999 + 300


def test_goal_pitches():
    trays, _ = plan(inp(1000, 2, 1, goal="protein"))
    assert any("g protein per person" in t.pitch for t in trays)
    trays, _ = plan(inp(1500, 3, 1, goal="calorie", kcal_cap=700))
    assert all("under your 700 kcal limit" in t.pitch for t in trays)
    trays, _ = plan(inp(1200, 4, 1))
    assert trays[0].pitch.startswith("Everyone gets a main and a drink")


def test_format_inr():
    assert format_inr(0) == "₹0"
    assert format_inr(999.5) == "₹1,000"
    assert format_inr(123456) == "₹1,23,456"
    assert format_inr(12345678) == "₹1,23,45,678"
    assert format_inr(-50) == "-₹50"


def test_cart_stats():
    s = cart_stats({demo_id("feast4"): 1, demo_id("lava"): 2}, CAT.by_id)
    assert s.serves == 4 and s.drinks == 4 and s.desserts == 2 and s.kcal == 4080 + 640


def test_plan_endpoint_rules(client, demo):
    r = client.post(
        f"{API}/kiosk/plan",
        json={"text": "₹1200, we are 4 people, one of us is veg", "order_type": "dine_in"},
        headers=demo["kh"],
    )
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "rules" and body["note"] == "Instant picks from our budget planner."
    assert body["inputs"] == {
        "budget": 1200,
        "people": 4,
        "vegetarians": 1,
        "goal": "any",
        "kcal_cap": None,
        "spice": None,
    }
    assert body["plan_id"] > 0 and body["tight_budget"] is False
    tray = body["trays"][0]
    assert set(tray) == {"title", "badge", "pitch", "recommended", "lines", "quote", "coverage"}
    assert set(tray["coverage"]) == {
        "people",
        "vegetarians",
        "veg_mains",
        "nonveg_mains",
        "drinks",
        "desserts",
        "veg_ok",
        "nonveg_ok",
        "drinks_ok",
    }
    assert tray["quote"]["total"] <= 1200
    # explicit fields override text
    r = client.post(
        f"{API}/kiosk/plan",
        json={
            "text": "₹1200 for 4 people",
            "people": 2,
            "goal": "calorie",
            "order_type": "takeaway",
        },
        headers=demo["kh"],
    )
    assert r.json()["inputs"]["people"] == 2 and r.json()["inputs"]["kcal_cap"] == 700
    # structured only
    r = client.post(
        f"{API}/kiosk/plan",
        json={
            "budget": 800,
            "people": 2,
            "vegetarians": 5,
            "goal": "any",
            "kcal_cap": 600,
            "order_type": "dine_in",
        },
        headers=demo["kh"],
    )
    assert r.json()["inputs"]["vegetarians"] == 2 and r.json()["inputs"]["kcal_cap"] is None


def test_choose_tray(client, demo, db):
    from app.models import PlanRequest

    plan_id = client.post(
        f"{API}/kiosk/plan", json={"budget": 1200, "order_type": "dine_in"}, headers=demo["kh"]
    ).json()["plan_id"]
    assert (
        client.post(
            f"{API}/kiosk/plan/{plan_id}/choose", json={"tray_index": 1}, headers=demo["kh"]
        ).status_code
        == 204
    )
    assert db.get(PlanRequest, plan_id).chosen_tray_index == 1
    r = client.post(
        f"{API}/kiosk/plan/{plan_id}/choose", json={"tray_index": 9}, headers=demo["kh"]
    )
    assert r.status_code == 400 and r.json()["code"] == "BAD_TRAY_INDEX"
    r = client.post(f"{API}/kiosk/plan/99999/choose", json={"tray_index": 0}, headers=demo["kh"])
    assert r.status_code == 404
