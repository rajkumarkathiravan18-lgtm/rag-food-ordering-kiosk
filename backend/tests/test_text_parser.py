import pytest

from app.services.text_parser import parse_fields, parse_text
from tests.helpers import API


def test_team_of_15():
    p = parse_text("We came as a team of 15 members, our team budget is ₹25000, 4 people are veg")
    assert (p.budget, p.people, p.vegetarians, p.goal) == (25000, 15, 4, "any")


def test_protein():
    p = parse_text("₹1000 for 2 of us, high protein please")
    assert (p.budget, p.people, p.goal, p.kcal_cap) == (1000, 2, "protein", None)


def test_calorie_cap():
    p = parse_text("₹1500, 3 people, 1 veg, under 700 calories each")
    assert (p.budget, p.people, p.vegetarians, p.goal, p.kcal_cap) == (1500, 3, 1, "calorie", 700)


def test_all_veg_spicy_with_thousands_separator():
    p = parse_text("₹2,500, 6 friends, all veg, love spicy")
    assert (p.budget, p.people, p.vegetarians, p.spice) == (2500, 6, 6, "love")


def test_just_me():
    p = parse_text("₹500, just me")
    assert (p.budget, p.people, p.vegetarians, p.goal) == (500, 1, 0, "any")


def test_defaults_and_words():
    p = parse_text("we're hungry")
    assert (p.budget, p.people, p.vegetarians, p.goal, p.spice) == (1200, 4, 1, "any", None)
    p = parse_text("₹1200, we are four people, one of us is veg")
    assert (p.budget, p.people, p.vegetarians) == (1200, 4, 1)
    p = parse_text("2.5k budget, family of 5, not spicy please")
    assert (p.budget, p.people, p.spice) == (2500, 5, "avoid")


@pytest.mark.parametrize(
    "text,goal",
    [
        ("light meal for 2", "calorie"),
        ("gym crew of 3 people", "protein"),
        ("diet food", "calorie"),
    ],
)
def test_goal_keywords(text, goal):
    assert parse_text(text).goal == goal


def test_limits():
    p = parse_text("₹900000 for 99 people, under 9999 kcal")
    assert p.budget == 200000 and p.people == 60 and p.kcal_cap == 3000
    assert parse_fields("nothing here").budget is None


def test_parse_endpoint(client, demo):
    r = client.post(
        f"{API}/kiosk/parse",
        json={"text": "₹1500, 3 people, 1 veg, under 700 calories each"},
        headers=demo["kh"],
    )
    assert r.json() == {
        "budget": 1500,
        "people": 3,
        "vegetarians": 1,
        "goal": "calorie",
        "kcal_cap": 700,
        "spice": None,
    }
    assert (
        client.post(f"{API}/kiosk/parse", json={"text": ""}, headers=demo["kh"]).status_code == 400
    )
