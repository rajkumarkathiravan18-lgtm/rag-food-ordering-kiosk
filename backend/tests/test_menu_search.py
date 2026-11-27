import pytest

from app.services.menu_search import (
    BM25,
    item_document,
    item_kinds,
    normalize_query,
    parse_query,
    retrieve,
    rule_answer,
    rule_reason,
    rule_suggestions,
    tokenize,
)
from app.services.pricing import Catalog, CatalogItem
from app.services.seed_data import DEMO_CATEGORIES
from tests.helpers import demo_catalog, demo_id

CAT = demo_catalog()


def run(q, people=None, catalog=CAT):
    parsed = parse_query(q, DEMO_CATEGORIES, people)
    return parsed, [c.item for c in retrieve(parsed, catalog).candidates]


# ---------------------------------------------------------------- acceptance (demo menu)


def test_spicy_veg_under_200():
    p, items = run("spicy veg under ₹200")
    assert items
    for m in items:
        assert m.is_veg and m.price * 1.05 <= 200 and m.spice_level >= 1
    assert rule_answer(p, len(items)) == "Here's 1 spicy veg pick under ₹200."


@pytest.mark.parametrize("q", ["something light", "light meal", "healthy please", "diet food"])
def test_light_caps_kcal(q):
    p, items = run(q)
    assert p.filters.max_kcal == 450 and items
    assert all(m.kcal <= 450 for m in items)


def test_explicit_kcal_cap():
    p, items = run("something light, under 400 calories")
    assert p.filters.max_kcal == 400 and p.filters.max_price is None
    assert all(m.kcal <= 400 for m in items)


def test_high_protein_drink():
    p, items = run("high protein drink")
    assert p.filters.kinds == ["drink"] and p.filters.min_protein == 20
    assert items[0].name == "Protein Lassi"
    assert all("drink" in item_kinds(m) for m in items)
    assert rule_answer(p, 6) == "Here are 6 drinks, highest protein first."


@pytest.mark.parametrize("q", ["kuch meetha", "sweet treat to share", "dessert", "ice cream"])
def test_desserts(q):
    p, items = run(q)
    assert p.filters.kinds == ["dessert"] and items
    assert all(m.desserts > 0 for m in items)


def test_sweet_to_share_prefers_party_pack():
    _, items = run("sweet treat to share")
    assert items[0].name == "Dessert Party · 10 pcs"


@pytest.mark.parametrize("q", ["thanda", "thanda drink", "cold coffee", "beverages"])
def test_drinks(q):
    p, items = run(q)
    assert "drink" in p.filters.kinds and items
    assert all(m.drinks > 0 and m.serves == 0 for m in items)


def test_cold_coffee_first():
    assert run("cold coffee")[1][0].name == "Cold Coffee"


def test_not_spicy_chicken():
    p, items = run("not spicy chicken")
    assert p.filters.is_veg is False and p.filters.spice == "avoid" and items
    assert all(not m.is_veg and m.spice_level == 0 for m in items)


def test_caviar_has_no_results():
    p, items = run("caviar")
    assert items == []
    assert "couldn't find" in rule_answer(p, 0)


def test_kids_meal_not_spicy():
    p, items = run("kids meal, not spicy")
    assert p.filters.spice == "avoid" and p.filters.kinds == ["combo"]
    assert items and all(m.spice_level == 0 and "combo" in item_kinds(m) for m in items)


def test_paneer_ranks_paneer_items_first():
    p, items = run("paneer")
    assert p.filters.is_veg is True
    assert [m.name for m in items[:2]] == ["Paneer Crunch Burger", "Paneer Tikka Protein Bowl"]
    assert all(m.is_veg for m in items)


def test_chicken_wrap():
    _, items = run("chicken wrap")
    assert items[0].name == "Grilled Chicken Lite Wrap"
    assert all(not m.is_veg for m in items)


def test_teekha_veg_burger_is_spicy_veg():
    p, items = run("teekha veg burger")
    assert p.filters.spice == "love" and p.filters.is_veg is True
    assert all(m.is_veg and m.spice_level >= 1 for m in items)


def test_group_under_budget():
    p, items = run("what's good for 3 people under ₹600")
    assert p.people == 3 and p.filters.max_price == 600
    assert all(m.price * 1.05 <= 600 for m in items)
    assert items[0].serves >= 2  # shareable picks first for a group
    assert rule_answer(p, 6) == "Here are 6 picks for 3 people under ₹600."


def test_people_from_request_wins():
    p = parse_query("for 3 people under ₹600", DEMO_CATEGORIES, people=5)
    assert p.people == 5


# ---------------------------------------------------------------- parser details


@pytest.mark.parametrize(
    "q,veg",
    [
        ("veg burger", True),
        ("pure veg please", True),
        ("no meat", True),
        ("vegetarian", True),
        ("non veg", False),
        ("non-veg combo", False),
        ("nonveg", False),
        ("wings", False),
        ("burger", None),
    ],
)
def test_veg_parsing(q, veg):
    assert parse_query(q, DEMO_CATEGORIES).filters.is_veg is veg


@pytest.mark.parametrize(
    "q,price",
    [
        ("under ₹200", 200),
        ("below rs 150", 150),
        ("less than 2,500", 2500),
        ("within inr 300", 300),
        ("upto 99 rs", 99),
        ("up to ₹120", 120),
        ("max 400", 400),
        ("< 250", 250),
        ("under 20", None),  # below the ₹30 floor
        ("under 400 calories", None),
        ("₹500", None),  # no price word
    ],
)
def test_price_parsing(q, price):
    assert parse_query(q, DEMO_CATEGORIES).filters.max_price == price


@pytest.mark.parametrize(
    "q,spice",
    [
        ("spicy", "love"),
        ("hot wings", "love"),
        ("masaledar", "love"),
        ("teekhi cheez", "love"),
        ("not spicy", "avoid"),
        ("no spice", "avoid"),
        ("mild", "avoid"),
        ("for my kid", "avoid"),
        ("children", "avoid"),
        ("burger", None),
    ],
)
def test_spice_parsing(q, spice):
    assert parse_query(q, DEMO_CATEGORIES).filters.spice == spice


@pytest.mark.parametrize(
    "q,kinds",
    [
        ("shake", ["drink"]),
        ("lassi", ["drink"]),
        ("cake", ["dessert"]),
        ("fries", ["side"]),
        ("starter", ["side"]),
        ("family box", ["combo"]),
        ("something to share", ["combo"]),
        ("drink and dessert", ["drink", "dessert"]),
        ("burger", []),
        ("wrap roll bowl bucket", []),
    ],
)
def test_kind_parsing(q, kinds):
    assert parse_query(q, DEMO_CATEGORIES).filters.kinds == kinds


def test_protein_and_categories():
    f = parse_query("post workout gym food", DEMO_CATEGORIES).filters
    assert f.min_protein == 20
    assert parse_query("rice bowls", DEMO_CATEGORIES).filters.categories == ["Rice Bowls"]
    assert parse_query("from the fit menu", DEMO_CATEGORIES).filters.categories == ["Fit Menu"]
    assert parse_query("bucket", DEMO_CATEGORIES).filters.categories == ["Buckets"]
    # single-word names covered by kind/diet filters don't become category filters
    assert parse_query("chicken drinks", DEMO_CATEGORIES).filters.categories == []
    assert parse_query("burgers & wraps", DEMO_CATEGORIES).filters.categories == ["Burgers & Wraps"]


def test_normalization_and_tokens():
    assert normalize_query("  Spicy   VEG\tunder ₹200 ") == "spicy veg under ₹200"
    assert normalize_query("x" * 300) == "x" * 200
    assert tokenize("Non-Veg Burgers, teekha!") == ["nonveg", "burger", "spicy"]
    assert tokenize("Ice cream") == ["ice", "cream", "soft", "serve"]


def test_item_kinds():
    by = CAT.by_id
    assert item_kinds(by[demo_id("duo")]) == {"combo"}
    assert item_kinds(by[demo_id("solo")]) == {"combo"}
    assert item_kinds(by[demo_id("cburger")]) == {"main"}
    assert item_kinds(by[demo_id("lassi")]) == {"drink"}
    assert item_kinds(by[demo_id("friesM")]) == {"side"}
    assert item_kinds(by[demo_id("dessert10")]) == {"dessert"}


def test_item_document_derived_words():
    doc = item_document(CAT.by_id[demo_id("wing16")])
    for w in [
        "nonveg",
        "chicken",
        "spicy",
        "hot",
        "fiery",
        "high",
        "protein",
        "filling",
        "combo",
        "share",
    ]:
        assert w in doc
    doc = item_document(CAT.by_id[demo_id("zero")])
    assert {"veg", "vegetarian", "mild", "light", "drink"} <= set(doc)


def test_bm25_ranking():
    docs = {1: ["paneer", "burger"], 2: ["chicken", "burger"], 3: ["paneer", "paneer", "bowl"]}
    bm = BM25(docs)
    assert bm.score(["paneer"], 3) > bm.score(["paneer"], 1) > bm.score(["paneer"], 2) == 0
    assert bm.score(["burger"], 1) > 0 and bm.score(["unknown"], 1) == 0
    assert BM25({}).score(["x"], 1) == 0


def test_ties_broken_by_price():
    items = [
        CatalogItem(
            id=i,
            name="Cola",
            category="Drinks",
            price=p,
            mrp=None,
            is_veg=True,
            serves=0,
            drinks=1,
            sides=0,
            desserts=0,
            spice_level=0,
            kcal=100,
            protein_g=0,
            tag=None,
        )
        for i, p in [(1, 90), (2, 60), (3, 75)]
    ]
    cat = Catalog(items=items, offers=[], gst_rate=0.05, points_per_rupee=0.1)
    _, found = run("cola", catalog=cat)
    assert [m.id for m in found] == [2, 3, 1]


def test_max_eight_candidates_and_unavailable_excluded():
    cat = demo_catalog(unavailable={"lassi"})
    _, items = run("drink", catalog=cat)
    assert "Protein Lassi" not in [m.name for m in items]
    _, items = run("veg")
    assert len(items) == 8


# ---------------------------------------------------------------- relaxing


def test_relax_kinds_first():
    p, items = run("spicy dessert")
    assert p.filters.relaxed == ["kinds"] and items
    assert all(m.spice_level >= 1 for m in items)
    assert rule_answer(p, len(items)).startswith("No exact match for “spicy dessert”")


def test_relax_kinds_then_spice():
    p, items = run("spicy veg dessert under ₹60")
    assert p.filters.relaxed == ["kinds", "spice"]
    assert [m.name for m in items] == ["Soft Serve"]


def test_relax_price_by_25_percent():
    p, items = run("veg under ₹45")
    assert p.filters.relaxed == ["max_price"] and p.filters.max_price == 56.25
    assert [m.name for m in items] == ["Soft Serve"]
    assert rule_answer(p, 1) == (
        "No exact match for “veg under ₹45”, so here are the closest options under ₹56."
    )


def test_relax_kcal_last():
    p, items = run("non-veg under 300 calories")
    assert p.filters.relaxed == ["max_kcal"] and p.filters.max_kcal == 375
    assert items and all(not m.is_veg and m.kcal <= 375 for m in items)


def test_nothing_after_relaxing():
    p, items = run("veg under ₹30")
    assert items == [] and p.filters.relaxed == ["max_price"]


# ---------------------------------------------------------------- reasons and suggestions


def test_rule_reason():
    assert rule_reason(CAT.by_id[demo_id("pburger")]) == ("Veg · ₹169 · 480 kcal · 16 g protein")
    assert rule_reason(CAT.by_id[demo_id("wing16")]).startswith("Non-veg · Very spicy · Serves 3")
    assert rule_reason(CAT.by_id[demo_id("peri")]).startswith("Veg · Spicy")
    assert all(len(rule_reason(m)) <= 90 for m in CAT.items)


def test_rule_suggestions_differ_from_filters():
    p = parse_query("high protein", DEMO_CATEGORIES)
    assert rule_suggestions(p.filters) == [
        "Something light under 400 kcal",
        "Veg combos to share",
        "Sweet treats under ₹100",
    ]
    p = parse_query("something light dessert", DEMO_CATEGORIES)
    assert rule_suggestions(p.filters) == ["High-protein options", "Veg combos to share"]
    p = parse_query("veg combo", DEMO_CATEGORIES)
    assert "Veg combos to share" not in rule_suggestions(p.filters)
    assert len(rule_suggestions(parse_query("burger", DEMO_CATEGORIES).filters)) == 3


def test_rule_answer_variants():
    p = parse_query("burger", DEMO_CATEGORIES)
    assert rule_answer(p, 3) == "Here are 3 matches for “burger”."
    assert rule_answer(p, 1) == "Here's 1 match for “burger”."
    p = parse_query("cold drinks", DEMO_CATEGORIES)
    assert rule_answer(p, 1) == "Here's 1 drink."
    p = parse_query("rice bowl", DEMO_CATEGORIES)
    assert rule_answer(p, 1) == "Here's 1 pick from Rice Bowls."
    p = parse_query("mild non-veg", DEMO_CATEGORIES)
    assert rule_answer(p, 2) == "Here are 2 mild non-veg picks."
