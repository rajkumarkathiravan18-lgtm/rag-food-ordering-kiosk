"""AI tray planner using Claude, with validated output.

Any failure (no key, API error, refusal, bad JSON, nothing usable) returns an
`AIPlanFailure` with a friendly note so the caller falls back to the rule-based planner.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import anthropic
from pydantic import BaseModel, ConfigDict, ValidationError

from app.config import settings
from app.schemas.kiosk import PlannerInputs
from app.services.planner import PlannedTray
from app.services.pricing import Catalog

logger = logging.getLogger(__name__)

NOTE_RULES = "Instant picks from our budget planner."
NOTE_UNREACHABLE = (
    "Couldn't reach our assistant, so these are instant picks from our budget planner."
)
NOTE_BUSY = "Our assistant is busy. Here are instant picks; you can try again in a minute."
FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_TRAYS = 3


class AIPlanItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: int
    qty: int


class AIPlan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str
    badge: str
    pitch: str
    items: list[AIPlanItem]


class AIPlanOut(BaseModel):
    model_config = ConfigDict(extra="forbid")
    greeting: str
    tip: str
    plans: list[AIPlan]


AI_PLAN_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["greeting", "tip", "plans"],
    "properties": {
        "greeting": {"type": "string"},
        "tip": {"type": "string"},
        "plans": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["title", "badge", "pitch", "items"],
                "properties": {
                    "title": {"type": "string"},
                    "badge": {"type": "string"},
                    "pitch": {"type": "string"},
                    "items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "additionalProperties": False,
                            "required": ["id", "qty"],
                            "properties": {
                                "id": {"type": "integer"},
                                "qty": {"type": "integer"},
                            },
                        },
                    },
                },
            },
        },
    },
}


@dataclass
class AIPlanResult:
    trays: list[PlannedTray]
    note: str


@dataclass
class AIPlanFailure:
    note: str


_client: anthropic.AsyncAnthropic | None = None
_beta_unsupported_logged = False


def get_client() -> anthropic.AsyncAnthropic:
    global _client
    if _client is None:
        _client = anthropic.AsyncAnthropic(
            api_key=settings.ANTHROPIC_API_KEY,
            timeout=settings.AI_TIMEOUT_SECONDS,
            max_retries=1,
        )
    return _client


def ai_enabled() -> bool:
    return bool(settings.ANTHROPIC_API_KEY)


SYSTEM_PROMPT = (
    "You are the friendly ordering assistant on a fast-food kiosk in India. "
    "Help the customer decide what to buy. Reply only with JSON matching the given schema."
)


def build_prompt(
    inputs: PlannerInputs,
    catalog: Catalog,
    store_name: str,
    raw_text: str | None,
    order_type: str,
) -> str:
    """The prototype's `runPlans` prompt, with the store's live menu and offers."""
    gst = catalog.gst_rate
    gst_pct = round(gst * 100, 2)
    P = inputs.people
    V = min(inputs.vegetarians, P)
    kcal_cap = inputs.kcal_cap or 700
    goal_desc = f", goal: {inputs.goal}"
    if inputs.goal == "calorie":
        goal_desc += f" under {kcal_cap} kcal each"
    said = raw_text or (f"Budget ₹{inputs.budget:g}, {P} people, {V} veg{goal_desc}.")
    prefs = {"love": "Love spicy", "avoid": "Not spicy"}.get(inputs.spice or "", "none")
    menu = [
        {
            "id": m.id,
            "name": m.name,
            "price": m.price,
            "veg": m.is_veg,
            "cat": m.category,
            "kcal": m.kcal,
            "protein_g": m.protein_g,
            "serves": m.serves,
            "drinks": m.drinks,
            "spicy": m.spice_level,
        }
        for m in catalog.available
    ]
    by_id = catalog.by_id
    offer_parts = []
    for o in catalog.offers:
        gift = by_id.get(o.gift_item_id) if o.gift_item_id is not None else None
        who = " for every member" if o.per_member else ""
        what = f"{o.gift_qty} free {gift.name}{who}" if gift else o.title
        offer_parts.append(f"total >= {o.min_total:g} gets {what}")
    offers_txt = "; ".join(offer_parts) or "none"
    if inputs.goal == "protein":
        goal_txt = (
            "HIGH PROTEIN: maximise protein per person (aim for 35 g+ per person), prefer "
            "grilled items and protein drinks, keep fries/desserts/sugary drinks minimal, and "
            "state grams of protein per person in each pitch."
        )
    elif inputs.goal == "calorie":
        goal_txt = (
            f"CALORIE LIMIT: each person's food and drink must total at most {kcal_cap} kcal "
            f"(whole order <= {kcal_cap * P} kcal). Prefer grilled items, zero-sugar drinks, "
            "and skip desserts unless there is room. State kcal per person in each pitch."
        )
    else:
        goal_txt = "none"
    per_person = inputs.budget / P
    generous = ", which is generous" if per_person > 500 else ""
    max_sub = int(inputs.budget / (1 + gst))
    order_txt = "dine in" if order_type == "dine_in" else "takeaway"
    return (
        f'Brand: "{store_name}".\n'
        f'Customer said: """{said}"""\n'
        f"Kiosk settings: budget {inputs.budget:g} rupees INCLUDING {gst_pct:g}% GST (so item "
        f"subtotal must be <= {max_sub}), people {P}, of whom {V} are vegetarian and {P - V} "
        f"eat non-veg, preferences: {prefs}, order type: {order_txt}.\n"
        f"Nutrition goal: {goal_txt}\n"
        f"Today's offers: {offers_txt}.\n"
        f'Menu (prices before GST; "serves" = how many people one unit feeds as a main; '
        f'"drinks" = drinks included): {json.dumps(menu, ensure_ascii=False)}\n'
        f"Rules: only use ids from the menu. Vegetarians need veg:true mains covering at least "
        f"{V} servings; count servings with qty x serves. Every person gets at least one main "
        f"serving and one drink. Prefer combos and team packs when they save money. Never "
        f"exceed the budget.\n"
        f"How much to spend: for a normal budget (under about 400 per person) aim to use "
        f"85-100%. If the budget is generous (about {round(per_person)} per person "
        f"here{generous}), do NOT pad the order to spend it all: plan around 1-1.5 main "
        f"servings, 1-2 drinks, a side and a dessert per person, and tell them how much they "
        f"keep. Make the 3 plans clearly different (e.g. smart value, full feast, premium "
        f"variety). Put the one you recommend first.\n"
        f"If the group is large, say in the pitch how the food splits between veg and non-veg "
        f"members.\n"
        f"Write plain, short, friendly sentences. Return JSON: greeting = one warm sentence "
        f"answering what they can get; plans = exactly 3 distinct plans, each with title (2-4 "
        f"words), badge (2-3 words), pitch (one persuasive sentence on why this tray works for "
        f"them) and items [{{id, qty}}]; tip = one short money-saving or upsell tip."
    )


def validate_plans(out: AIPlanOut, catalog: Catalog, budget: float) -> list[PlannedTray]:
    """Drop unknown/unavailable ids, clamp qty 1..60, trim cheapest-first to budget."""
    cap = budget / (1 + catalog.gst_rate)
    trays: list[PlannedTray] = []
    for pl in out.plans:
        cart: dict[int, int] = {}
        for it in pl.items:
            m = catalog.by_id.get(it.id)
            if m is None or not m.is_available:
                continue
            cart[it.id] = cart.get(it.id, 0) + max(1, min(60, it.qty))
        for item_id in list(cart):
            cart[item_id] = min(cart[item_id], 60)
        subtotal = sum(catalog.by_id[i].price * q for i, q in cart.items())
        for item_id in sorted(cart, key=lambda i: catalog.by_id[i].price):
            price = catalog.by_id[item_id].price
            while subtotal > cap + 1e-9 and cart.get(item_id):
                cart[item_id] -= 1
                subtotal -= price
                if not cart[item_id]:
                    del cart[item_id]
        if not cart:
            continue
        trays.append(
            PlannedTray(
                title=(pl.title.strip() or "Your tray")[:40],
                badge=(pl.badge.strip() or "AI pick")[:24],
                pitch=pl.pitch.strip()[:240],
                cart=cart,
            )
        )
        if len(trays) >= MAX_TRAYS:
            break
    return trays


async def create_message(client: anthropic.AsyncAnthropic, **kwargs: Any) -> Any:
    """Beta call with server-side refusal fallback; plain create if the SDK lacks it."""
    global _beta_unsupported_logged
    try:
        return await client.beta.messages.create(
            betas=[FALLBACK_BETA], fallbacks="default", **kwargs
        )
    except TypeError:
        if not _beta_unsupported_logged:
            logger.warning("Installed anthropic SDK rejects betas/fallbacks; using messages.create")
            _beta_unsupported_logged = True
        return await client.messages.create(**kwargs)


async def plan_with_ai(
    inputs: PlannerInputs,
    catalog: Catalog,
    store_name: str,
    raw_text: str | None,
    order_type: str,
) -> AIPlanResult | AIPlanFailure:
    if not ai_enabled():
        return AIPlanFailure(NOTE_RULES)
    prompt = build_prompt(inputs, catalog, store_name, raw_text, order_type)
    try:
        resp = await create_message(
            get_client(),
            model=settings.AI_MODEL,
            max_tokens=16000,
            output_config={
                "effort": settings.AI_EFFORT,
                "format": {"type": "json_schema", "schema": AI_PLAN_SCHEMA},
            },
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
        )
        stop_reason = getattr(resp, "stop_reason", None)
        if stop_reason in ("refusal", "max_tokens"):
            logger.warning("AI planner stopped with %s; using rules", stop_reason)
            return AIPlanFailure(NOTE_UNREACHABLE)
        text = next(
            (b.text for b in resp.content if getattr(b, "type", None) == "text"),
            None,
        )
        if not text:
            logger.warning("AI planner returned no text block; using rules")
            return AIPlanFailure(NOTE_UNREACHABLE)
        out = AIPlanOut.model_validate(json.loads(text))
    except anthropic.RateLimitError:
        logger.warning("AI planner rate limited; using rules")
        return AIPlanFailure(NOTE_BUSY)
    except anthropic.APITimeoutError:
        logger.warning("AI planner timed out; using rules")
        return AIPlanFailure(NOTE_UNREACHABLE)
    except anthropic.APIConnectionError:
        logger.warning("AI planner connection error; using rules")
        return AIPlanFailure(NOTE_UNREACHABLE)
    except anthropic.APIStatusError as exc:
        logger.warning("AI planner API error status=%s; using rules", exc.status_code)
        return AIPlanFailure(NOTE_UNREACHABLE)
    except (json.JSONDecodeError, ValidationError):
        logger.warning("AI planner returned invalid JSON; using rules")
        return AIPlanFailure(NOTE_UNREACHABLE)
    except Exception:  # never let the AI path break the kiosk
        logger.exception("AI planner failed unexpectedly; using rules")
        return AIPlanFailure(NOTE_UNREACHABLE)
    trays = validate_plans(out, catalog, inputs.budget)
    if not trays:
        logger.warning("AI planner produced no usable trays; using rules")
        return AIPlanFailure(NOTE_UNREACHABLE)
    note = " ".join(s.strip() for s in (out.greeting, out.tip) if s and s.strip()) or None
    return AIPlanResult(trays=trays, note=note or NOTE_RULES)
