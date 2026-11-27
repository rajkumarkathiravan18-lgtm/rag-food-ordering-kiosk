import pytest

from app.services.hybrid_search import (
    SAFETY_LINE,
    KnowledgeHit,
    add_safety_line,
    best_sentences,
    is_question,
    item_allergen_fact,
    kb_terms,
    named_item,
    needs_safety_line,
    snippet,
)
from app.services.menu_search import (
    RRF_K,
    is_jain,
    item_document_text,
    parse_query,
    retrieve,
    rrf,
    rule_answer,
)
from app.services.pricing import Catalog
from app.services.seed_data import DEMO_CATEGORIES, DEMO_ITEM_DETAILS, DEMO_ITEMS
from tests.helpers import demo_catalog, demo_id


def detailed_catalog():
    cat = demo_catalog()
    from dataclasses import replace

    items = []
    for m in cat.items:
        key = next(d["key"] for d in DEMO_ITEMS if d["name"] == m.name)
        ingredients, allergens = DEMO_ITEM_DETAILS[key]
        items.append(replace(m, ingredients=ingredients, allergens=tuple(allergens)))
    return Catalog(items=items, offers=cat.offers, gst_rate=0.05, points_per_rupee=0.1)


CAT = detailed_catalog()


def parse(q):
    return parse_query(q, DEMO_CATEGORIES)


@pytest.mark.parametrize(
    "q,expected",
    [
        ("no nuts please", ["nuts", "peanuts"]),
        ("nut free veg burger", ["nuts", "peanuts"]),
        ("which items have nuts?", ["nuts", "peanuts"]),
        ("without egg", ["egg"]),
        ("is the paneer burger egg-free?", ["egg"]),
        ("eggless cake", ["egg"]),
        ("no dairy", ["milk"]),
        ("dairy free drink", ["milk"]),
        ("I am lactose intolerant", ["milk"]),
        ("gluten free", ["gluten"]),
        ("no onion garlic", ["onion_garlic"]),
        ("allergic to sesame", ["sesame"]),
        ("peanut allergy", ["peanuts"]),
        ("milk shake", []),
        ("items with nuts", []),  # not a question, not a negation
    ],
)
def test_allergen_parsing(q, expected):
    assert parse(q).filters.exclude_allergens == expected


def test_jain_parsing():
    f = parse("jain options").filters
    assert f.jain and f.is_veg is True and f.exclude_allergens == ["egg", "onion_garlic"]
    assert not parse("veg options").filters.jain


def test_allergen_words_removed_from_terms():
    p = parse("is the paneer burger egg-free?")
    assert "egg" not in p.terms and "free" not in p.terms and "paneer" in p.terms


def test_hard_allergen_filter_never_relaxed():
    p = parse("nut free sundae")
    res = retrieve(p, CAT)
    assert all("nuts" not in c.item.allergens for c in res.candidates)
    assert "exclude_allergens" not in p.filters.relaxed


def test_jain_results():
    res = retrieve(parse("jain options"), CAT)
    assert res.candidates
    for c in res.candidates:
        assert c.item.is_veg and is_jain(c.item)
        assert not {"egg", "onion_garlic"} & set(c.item.allergens)


def test_item_document_includes_ingredients_allergens_and_jain():
    text = item_document_text(CAT.by_id[demo_id("pburger")])
    assert "mint mayo (egg-free)" in text and "contains milk dairy" in text
    assert "contains onion garlic" in text and "jain" not in text.split()
    assert "jain" in item_document_text(CAT.by_id[demo_id("lassi")]).split()


def test_rrf_scores_and_hybrid_order():
    assert rrf(1) == 1 / (RRF_K + 1) and rrf(None) == 0
    p = parse("drink")
    zero = demo_id("zero")
    # pretend the vector index puts Zero Sugar Cola first: it must rise to the top
    res = retrieve(p, CAT, vector_ranks={zero: 1})
    assert res.mode == "hybrid" and res.candidates[0].item.id == zero
    kw = retrieve(parse("drink"), CAT)
    assert kw.mode == "keyword"


def test_vector_hit_admits_item_without_keyword_match():
    p = parse("zzzz")
    assert retrieve(p, CAT).candidates == []
    res = retrieve(parse("zzzz"), CAT, vector_ranks={demo_id("tea"): 1})
    assert [c.item.name for c in res.candidates] == ["Lemon Iced Tea"]


def test_answer_labels_for_diet_filters():
    assert rule_answer(parse("jain options"), 3) == "Here are 3 Jain picks."
    assert rule_answer(parse("nut free veg burger"), 2) == "Here are 2 nut-free veg picks."
    assert rule_answer(parse("dairy free drinks"), 2) == "Here are 2 dairy-free drinks."


def test_question_and_safety_helpers():
    assert is_question("what time do you close") and is_question("open late?")
    assert not is_question("spicy veg burger")
    assert needs_safety_line("any allergens?", parse("any allergens?"))
    assert needs_safety_line("jain", parse("jain"))
    assert not needs_safety_line("cola", parse("cola"))
    assert add_safety_line("Hi.") == f"Hi. {SAFETY_LINE}"
    assert add_safety_line(f"Hi. {SAFETY_LINE}") == f"Hi. {SAFETY_LINE}"


def test_kb_terms_expand_synonyms():
    terms = kb_terms("what time do you close?")
    assert {"time", "close", "hour"} <= set(terms) and "do" not in terms
    assert "payment" in kb_terms("can I pay by card")


def hit(text):
    return KnowledgeHit(chunk_id=1, document_id=1, title="T", kind="faq", text=text, score=0.1)


def test_best_sentences_prefers_query_words_and_skips_notice():
    h = hit(
        "Sample information for the demo store.\n\n"
        "We accept UPI. We close at 23:00. Parking is free."
    )
    assert best_sentences(h, "when do you close", limit=1) == "We close at 23:00."
    assert best_sentences(h, "zzz", limit=2) == "We accept UPI. We close at 23:00."
    assert snippet(h.text).startswith("We accept UPI.")
    assert len(snippet("word " * 200)) <= 240


def test_named_item_and_allergen_fact():
    item = named_item("is the paneer burger egg-free?", CAT)
    assert item.name == "Paneer Crunch Burger"
    assert named_item("something tasty", CAT) is None
    assert named_item("is the protein lassi sweet", CAT).name == "Protein Lassi"
    assert item_allergen_fact(item, ["egg"]) == (
        "Paneer Crunch Burger has no egg in its listed ingredients."
    )
    assert item_allergen_fact(item, ["milk"]) == "Paneer Crunch Burger contains dairy."
    sundae = CAT.by_id[demo_id("sundae")]
    assert (
        item_allergen_fact(sundae, ["nuts", "peanuts"]) == "Choco Sundae contains nuts and peanuts."
    )
    assert item_allergen_fact(item, []) is None
