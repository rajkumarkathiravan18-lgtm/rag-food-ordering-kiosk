import json
from types import SimpleNamespace

import anthropic
import httpx
import pytest

from app.config import settings
from app.schemas.kiosk import PlannerInputs
from app.services import ai_planner
from tests.helpers import API, demo_catalog, demo_id

CAT = demo_catalog()
INPUTS = PlannerInputs(budget=1200, people=4, vegetarians=1, goal="any", kcal_cap=None, spice=None)


def _resp(payload, stop_reason="end_turn"):
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return SimpleNamespace(
        stop_reason=stop_reason,
        content=[
            SimpleNamespace(type="thinking", thinking=""),
            SimpleNamespace(type="text", text=text),
        ],
    )


class FakeMessages:
    def __init__(self, result=None, exc=None, reject_beta=False):
        self.result, self.exc, self.reject_beta, self.calls = result, exc, reject_beta, []

    async def create(self, **kwargs):
        if self.reject_beta and "fallbacks" in kwargs:
            raise TypeError("unexpected keyword argument 'fallbacks'")
        self.calls.append(kwargs)
        if self.exc:
            raise self.exc
        return self.result


class FakeClient:
    def __init__(self, messages, plain=None):
        self.beta = SimpleNamespace(messages=messages)
        self.messages = plain or messages


@pytest.fixture
def ai_on(monkeypatch):
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "test-key")

    def install(messages, plain=None):
        client = FakeClient(messages, plain)
        monkeypatch.setattr(ai_planner, "get_client", lambda: client)
        return client

    return install


GOOD = {
    "greeting": "Here are three trays for your family.",
    "tip": "Add ₹7 more for free Soft Serves.",
    "plans": [
        {
            "title": "Family feast",
            "badge": "Best pick",
            "pitch": "Covers all four.",
            "items": [{"id": demo_id("feast4"), "qty": 1}],
        },
        {
            "title": "Combo mix",
            "badge": "Value",
            "pitch": "Mix and match.",
            "items": [
                {"id": demo_id("duo"), "qty": 1},
                {"id": demo_id("vegduo"), "qty": 1},
                {"id": 99999, "qty": 3},
            ],
        },
        {
            "title": "Too big",
            "badge": "Huge",
            "pitch": "Way over.",
            "items": [{"id": demo_id("teamnv"), "qty": 500}, {"id": demo_id("colaM"), "qty": 2}],
        },
        {
            "title": "Fourth",
            "badge": "Extra",
            "pitch": "Should be dropped.",
            "items": [{"id": demo_id("solo"), "qty": 1}],
        },
    ],
}


async def test_valid_output_used(ai_on):
    msgs = FakeMessages(_resp(GOOD))
    ai_on(msgs)
    res = await ai_planner.plan_with_ai(INPUTS, CAT, "Crunchbox", "₹1200, 4 of us", "dine_in")
    assert isinstance(res, ai_planner.AIPlanResult)
    assert res.note == "Here are three trays for your family. Add ₹7 more for free Soft Serves."
    # 3rd tray trims to empty and is dropped, so the 4th fills the third slot (as the prototype)
    assert [t.title for t in res.trays] == ["Family feast", "Combo mix", "Fourth"]
    assert res.trays[1].cart == {demo_id("duo"): 1, demo_id("vegduo"): 1}  # unknown id dropped
    call = msgs.calls[0]
    assert call["model"] == settings.AI_MODEL and call["max_tokens"] == 16000
    assert call["betas"] == ["server-side-fallback-2026-07-01"] and call["fallbacks"] == "default"
    assert call["output_config"]["effort"] == settings.AI_EFFORT
    fmt = call["output_config"]["format"]
    assert fmt["type"] == "json_schema" and fmt["schema"]["additionalProperties"] is False
    prompt = call["messages"][0]["content"]
    assert "₹1200, 4 of us" in prompt and "subtotal must be <= 1142" in prompt
    assert "total >= 799 gets 2 free Soft Serve" in prompt


def test_validate_trims_cheapest_first_and_clamps():
    out = ai_planner.AIPlanOut.model_validate(
        {
            "greeting": "",
            "tip": "",
            "plans": [
                {
                    "title": " ",
                    "badge": "",
                    "pitch": "p",
                    "items": [
                        {"id": demo_id("feast4"), "qty": 1},
                        {"id": demo_id("colaM"), "qty": 0},
                        {"id": demo_id("serve"), "qty": 3},
                    ],
                },
            ],
        }
    )
    trays = ai_planner.validate_plans(out, CAT, budget=1200)
    # 1099 + 69 + 147 = 1315 > 1142.86: trim soft serves (49) first, then cola (69)
    assert trays[0].cart == {demo_id("feast4"): 1}
    assert trays[0].title == "Your tray" and trays[0].badge == "AI pick"
    out = ai_planner.AIPlanOut.model_validate(
        {
            "greeting": "",
            "tip": "",
            "plans": [
                {
                    "title": "t",
                    "badge": "b",
                    "pitch": "p",
                    "items": [{"id": demo_id("colaM"), "qty": 500}],
                },
            ],
        }
    )
    assert ai_planner.validate_plans(out, CAT, budget=100000)[0].cart == {demo_id("colaM"): 60}
    unavailable = demo_catalog(unavailable={"feast4"})
    out = ai_planner.AIPlanOut.model_validate(
        {
            "greeting": "",
            "tip": "",
            "plans": [
                {
                    "title": "t",
                    "badge": "b",
                    "pitch": "p",
                    "items": [{"id": demo_id("feast4"), "qty": 1}],
                },
            ],
        }
    )
    assert ai_planner.validate_plans(out, unavailable, budget=5000) == []


@pytest.mark.parametrize(
    "response",
    [
        _resp(GOOD, stop_reason="refusal"),
        _resp(GOOD, stop_reason="max_tokens"),
        _resp("not json {"),
        _resp({"greeting": "hi"}),  # schema mismatch
        _resp(
            {
                "greeting": "g",
                "tip": "t",
                "plans": [
                    {"title": "x", "badge": "y", "pitch": "z", "items": [{"id": 99999, "qty": 1}]}
                ],
            }
        ),
        SimpleNamespace(stop_reason="end_turn", content=[]),
    ],
)
async def test_bad_outputs_fall_back(ai_on, response):
    ai_on(FakeMessages(response))
    res = await ai_planner.plan_with_ai(INPUTS, CAT, "Crunchbox", None, "dine_in")
    assert isinstance(res, ai_planner.AIPlanFailure)
    assert res.note == ai_planner.NOTE_UNREACHABLE


def _req():
    return httpx.Request("POST", "https://api.anthropic.com/v1/messages")


@pytest.mark.parametrize(
    "exc,note",
    [
        (
            anthropic.RateLimitError("rl", response=httpx.Response(429, request=_req()), body=None),
            ai_planner.NOTE_BUSY,
        ),
        (
            anthropic.APIStatusError(
                "boom", response=httpx.Response(500, request=_req()), body=None
            ),
            ai_planner.NOTE_UNREACHABLE,
        ),
        (anthropic.APIConnectionError(request=_req()), ai_planner.NOTE_UNREACHABLE),
        (anthropic.APITimeoutError(request=_req()), ai_planner.NOTE_UNREACHABLE),
        (RuntimeError("unexpected"), ai_planner.NOTE_UNREACHABLE),
    ],
)
async def test_sdk_errors_fall_back(ai_on, exc, note):
    ai_on(FakeMessages(exc=exc))
    res = await ai_planner.plan_with_ai(INPUTS, CAT, "Crunchbox", None, "dine_in")
    assert isinstance(res, ai_planner.AIPlanFailure) and res.note == note


async def test_no_key_skips_ai(monkeypatch):
    def boom():
        raise AssertionError("client must not be created without a key")

    monkeypatch.setattr(ai_planner, "get_client", boom)
    res = await ai_planner.plan_with_ai(INPUTS, CAT, "Crunchbox", None, "dine_in")
    assert isinstance(res, ai_planner.AIPlanFailure) and res.note == ai_planner.NOTE_RULES


async def test_sdk_without_beta_support_uses_plain_create(ai_on):
    beta = FakeMessages(_resp(GOOD), reject_beta=True)
    plain = FakeMessages(_resp(GOOD))
    ai_on(beta, plain)
    res = await ai_planner.plan_with_ai(INPUTS, CAT, "Crunchbox", None, "dine_in")
    assert isinstance(res, ai_planner.AIPlanResult)
    assert "fallbacks" not in plain.calls[0] and "output_config" in plain.calls[0]


def test_prompt_goal_variants():
    p = ai_planner.build_prompt(
        PlannerInputs(
            budget=1500, people=3, vegetarians=1, goal="calorie", kcal_cap=650, spice="avoid"
        ),
        CAT,
        "Crunchbox",
        None,
        "takeaway",
    )
    assert "CALORIE LIMIT" in p and "650 kcal" in p and "Not spicy" in p and "takeaway" in p
    assert "Budget ₹1500, 3 people, 1 veg, goal: calorie under 650 kcal each." in p
    p = ai_planner.build_prompt(
        PlannerInputs(
            budget=5000, people=2, vegetarians=0, goal="protein", kcal_cap=None, spice=None
        ),
        CAT,
        "Crunchbox",
        None,
        "dine_in",
    )
    assert "HIGH PROTEIN" in p and "which is generous" in p


def test_get_client_is_cached(monkeypatch):
    monkeypatch.setattr(ai_planner, "_client", None)
    monkeypatch.setattr(settings, "ANTHROPIC_API_KEY", "k")
    c1 = ai_planner.get_client()
    assert c1 is ai_planner.get_client()
    assert isinstance(c1, anthropic.AsyncAnthropic)


def test_plan_endpoint_ai_source(client, demo, ai_on):
    items = demo["items"]
    payload = {
        "greeting": "Hi!",
        "tip": "Tip.",
        "plans": [
            {
                "title": "AI tray",
                "badge": "AI",
                "pitch": "Good.",
                "items": [{"id": items["Feast for 4"]["id"], "qty": 1}],
            }
        ],
    }
    ai_on(FakeMessages(_resp(payload)))
    r = client.post(
        f"{API}/kiosk/plan",
        json={"text": "₹1200, 4 people", "order_type": "dine_in"},
        headers=demo["kh"],
    )
    body = r.json()
    assert body["source"] == "ai" and body["note"] == "Hi! Tip."
    assert body["trays"][0]["title"] == "AI tray" and body["trays"][0]["recommended"] is True
    assert body["trays"][0]["quote"]["total"] == round(1099 * 1.05)


def test_plan_endpoint_ai_failure_uses_rules(client, demo, ai_on):
    ai_on(FakeMessages(_resp("garbage")))
    r = client.post(
        f"{API}/kiosk/plan", json={"budget": 1200, "order_type": "dine_in"}, headers=demo["kh"]
    )
    body = r.json()
    assert body["source"] == "rules" and body["note"] == ai_planner.NOTE_UNREACHABLE
    assert len(body["trays"]) == 3
