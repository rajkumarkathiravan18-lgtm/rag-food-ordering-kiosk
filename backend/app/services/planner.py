"""Rule-based tray planner: a faithful port of `localPlans(goalW)` from the prototype.

Differences from the prototype (as specified in the PRP):
- the drink reserve uses the store's cheapest available standalone drink price (not 69);
- the per-member offer's gift item is skipped when the order would reach that offer;
- the variety score's randomness comes from `random.Random(seed)` so results are deterministic.
"""

from __future__ import annotations

import json
import math
import random
import zlib
from collections.abc import Callable
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from app.schemas.kiosk import CartLine, Coverage, PlannerInputs, Tray
from app.services.pricing import Catalog, CatalogItem, compute_quote

DEFAULT_KCAL_CAP = 700
VALUE_DRINK_WORTH = 69  # the prototype's value-score weight for an included drink
COVERAGE_EPS = 0.01


@dataclass
class PlannedTray:
    title: str
    badge: str
    pitch: str
    cart: dict[int, int] = field(default_factory=dict)


@dataclass
class CartStats:
    serves: float = 0.0
    veg_serves: float = 0.0
    drinks: float = 0.0
    sides: float = 0.0
    desserts: float = 0.0
    kcal: float = 0.0
    protein: float = 0.0


def format_inr(amount: float) -> str:
    """'₹' + Math.round(n).toLocaleString('en-IN')."""
    value = int(Decimal(str(amount)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    digits = str(abs(value))
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups: list[str] = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join([*groups, tail])
    return ("-₹" if value < 0 else "₹") + digits


def cart_stats(cart: dict[int, int], by_id: dict[int, CatalogItem]) -> CartStats:
    s = CartStats()
    for item_id, q in cart.items():
        m = by_id[item_id]
        s.serves += m.serves * q
        if m.is_veg:
            s.veg_serves += m.serves * q
        s.drinks += m.drinks * q
        s.sides += m.sides * q
        s.desserts += m.desserts * q
        s.kcal += m.kcal * q
        s.protein += m.protein_g * q
    return s


def plan_seed(inputs: PlannerInputs, text: str | None = None) -> int:
    payload = json.dumps([inputs.model_dump(), text or ""], sort_keys=True)
    return zlib.crc32(payload.encode("utf-8"))


def _allowed(m: CatalogItem, inputs: PlannerInputs) -> bool:
    if inputs.vegetarians >= inputs.people and not m.is_veg:
        return False
    return not (inputs.spice == "avoid" and m.spice_level >= 2)


def _price(m: CatalogItem) -> float:
    return m.price if m.price > 0 else 0.01


def local_plans(
    inputs: PlannerInputs, catalog: Catalog, seed: int = 0, goal_w: float = 1.0
) -> list[PlannedTray]:
    rng = random.Random(seed)
    gst = catalog.gst_rate
    cap = inputs.budget / (1 + gst)
    P = inputs.people
    V = min(inputs.vegetarians, P)
    NV = P - V
    love_spicy = inputs.spice == "love"
    menu = [m for m in catalog.available if _allowed(m, inputs)]
    by_id = catalog.by_id
    standalone_drinks = [m.price for m in catalog.available if m.drinks and not m.serves]
    drink_price = min(standalone_drinks) if standalone_drinks else 0.0
    per_member_offers = [o for o in catalog.offers if o.per_member and o.gift_item_id is not None]

    def value_score(m: CatalogItem) -> float:
        saving = (m.mrp - m.price) if m.mrp else 0
        worth = m.serves * 170 + m.drinks * VALUE_DRINK_WORTH + m.desserts * 60 + saving
        return worth / _price(m) + (0.4 if m.mrp else 0)

    def fill_score(m: CatalogItem) -> float:
        food = m.serves * 1.25 + m.sides * 0.4 + m.desserts * 0.3
        return (
            food / _price(m) * 170 + (0.6 if m.serves >= 1 else 0) + (0.5 if m.serves >= 3 else 0)
        )

    def try_score(m: CatalogItem) -> float:
        food = m.serves + m.sides * 0.5 + m.desserts * 0.3
        return (
            food / _price(m) * 170
            + (0.5 if m.tag else 0)
            + (0.6 if m.spice_level and love_spicy else 0)
            + rng.random() * 0.3
        )

    strategies: list[dict[str, object]] = [
        {
            "key": "value",
            "title": "Best value",
            "badge": "Most savings",
            "t": {"mains": 1.0, "drinks": 1.0, "sides": 0.5, "desserts": 0.5},
            "score": value_score,
            "variety": False,
        },
        {
            "key": "fill",
            "title": "Biggest feast",
            "badge": "Most food",
            "t": {"mains": 1.4, "drinks": 1.0, "sides": 1.0, "desserts": 1.0},
            "score": fill_score,
            "variety": False,
        },
        {
            "key": "try",
            "title": "Try something new",
            "badge": "Chef's mix",
            "t": {"mains": 1.25, "drinks": 1.3, "sides": 1.0, "desserts": 1.0},
            "score": try_score,
            "variety": True,
        },
    ]
    per_item_cap = max(2, math.ceil(P / 3))
    G = inputs.goal
    kcal_cap = inputs.kcal_cap or DEFAULT_KCAL_CAP
    kcal_limit = kcal_cap * P

    def gb(m: CatalogItem) -> float:
        if G == "protein":
            return (
                (m.protein_g * 100 / max(m.kcal, 60)) * 0.35
                + (m.protein_g / _price(m)) * 4
                - (1.5 if m.desserts else 0)
                - (0.6 if m.sides else 0)
            )
        if G == "calorie":
            return (
                (m.serves * 400 / max(m.kcal, 100) if m.serves else 0)
                + ((1 - m.kcal / 300) if (m.drinks and not m.serves) else 0)
                - (m.kcal / 400 if m.sides else 0)
            )
        return 0.0

    seen: set[int] = set()

    def run(st: dict[str, object]) -> PlannedTray:
        cart: dict[int, int] = {}
        spent = 0.0
        kc = 0.0
        T: dict[str, float] = dict(st["t"])  # type: ignore[call-overload]
        if G == "protein":
            T["sides"] = min(T["sides"], 0.4)
            T["desserts"] = min(T["desserts"], 0.3)
        if G == "calorie":
            T["sides"] = min(T["sides"], 0.3)
            T["desserts"] = 0
            T["drinks"] = 1
        score_fn: Callable[[CatalogItem], float] = st["score"]  # type: ignore[assignment]
        variety = bool(st["variety"])
        reserve: Callable[[CatalogItem], float] | None = None

        def stats() -> CartStats:
            return cart_stats(cart, by_id)

        def add(m: CatalogItem) -> None:
            nonlocal spent, kc
            cart[m.id] = cart.get(m.id, 0) + 1
            spent += m.price
            kc += m.kcal

        def pick(flt: Callable[[CatalogItem], bool]) -> CatalogItem | None:
            best: CatalogItem | None = None
            best_sc = -math.inf
            for m in menu:
                if not flt(m):
                    continue
                if spent + m.price + (reserve(m) if reserve else 0) > cap:
                    continue
                if cart.get(m.id, 0) >= per_item_cap:
                    continue
                if G == "calorie" and kc + m.kcal > kcal_limit:
                    continue
                sc = (
                    score_fn(m)
                    + goal_w * gb(m)
                    - (0.8 if variety and cart.get(m.id) else 0)
                    - (0.7 if variety and m.id in seen else 0)
                )
                if sc > best_sc:  # stable: first item wins ties, like Array.sort
                    best, best_sc = m, sc
            return best

        def loop(cond: Callable[[], bool], flt: Callable[[CatalogItem], bool]) -> None:
            g = 0
            while cond() and g < P * 4 + 10:
                g += 1
                m = pick(flt)
                if m is None:
                    break
                add(m)

        def mains(k: float) -> None:
            loop(
                lambda: stats().veg_serves < V * k,
                lambda m: bool(
                    m.is_veg and m.serves and m.serves <= V * k - stats().veg_serves + 1
                ),
            )
            if NV > 0:
                loop(
                    lambda: stats().serves - stats().veg_serves < NV * k,
                    lambda m: bool(
                        not m.is_veg
                        and m.serves
                        and m.serves <= NV * k - (stats().serves - stats().veg_serves) + 1.5
                    ),
                )

        def is_drink(m: CatalogItem) -> bool:
            return bool(m.drinks and not m.serves)

        # A main and a drink for everyone first; keep money aside for each missing drink.
        def drink_reserve(m: CatalogItem) -> float:
            return max(0.0, P - stats().drinks - m.drinks) * drink_price

        reserve = drink_reserve
        mains(1)
        reserve = None
        loop(lambda: stats().drinks < P, is_drink)
        mains(T["mains"])
        loop(lambda: stats().drinks < P * T["drinks"], is_drink)
        loop(lambda: stats().sides < P * T["sides"], lambda m: bool(m.sides))

        # Per-member offers already give a free item each: count those, don't buy more.
        def free_desserts() -> float:
            total = 0.0
            for o in per_member_offers:
                gift = by_id.get(o.gift_item_id) if o.gift_item_id is not None else None
                if gift and gift.desserts and spent * (1 + gst) >= o.min_total:
                    total += P * o.gift_qty * gift.desserts
            return total

        def skip_gift(m: CatalogItem) -> bool:
            return any(
                m.id == o.gift_item_id and (spent + m.price) * (1 + gst) >= o.min_total
                for o in per_member_offers
            )

        loop(
            lambda: stats().desserts + free_desserts() < P * T["desserts"],
            lambda m: bool(
                m.desserts
                and not skip_gift(m)
                and m.desserts <= P * T["desserts"] - stats().desserts - free_desserts() + 2
            ),
        )

        # Don't charge for units the tray already gets free. Drop paid units of every
        # reached offer's gift item (up to the free quantity), then top the tray back up
        # with other desserts/sides so it still reaches the highest offer it had reached.
        # If that can't be done within budget, keep the tray as it was.
        reached = [o for o in catalog.offers if spent * (1 + gst) >= o.min_total]
        gift_ids = {o.gift_item_id for o in reached if o.gift_item_id is not None}
        if reached and any(g in cart for g in gift_ids):
            floor = max(o.min_total for o in reached)
            snapshot = (dict(cart), spent, kc)
            for o in reached:
                gid = o.gift_item_id
                if gid is None:
                    continue
                drop = min(cart.get(gid, 0), o.gift_qty * (P if o.per_member else 1))
                if drop:
                    cart[gid] -= drop
                    spent -= by_id[gid].price * drop
                    kc -= by_id[gid].kcal * drop
                    if cart[gid] == 0:
                        del cart[gid]

            def top_up_item() -> CatalogItem | None:
                # Cheapest single dessert (else side/drink) that closes the gap; if none
                # closes it alone, the priciest one that fits, so the loop converges.
                gap = floor / (1 + gst) - spent
                for kind in (
                    lambda m: m.desserts == 1,  # single portions, not party packs
                    lambda m: bool((m.sides or is_drink(m)) and m.drinks <= 1),
                ):
                    c = [
                        m
                        for m in menu
                        if kind(m)
                        and m.id not in gift_ids
                        and _allowed(m, inputs)
                        and spent + m.price <= cap
                        and cart.get(m.id, 0) < per_item_cap
                        and (G != "calorie" or kc + m.kcal <= kcal_limit)
                    ]
                    if c:
                        closes = [m for m in c if m.price >= gap]
                        if closes:
                            return min(closes, key=lambda m: m.price)
                        return max(c, key=lambda m: m.price)
                return None

            g = 0
            while spent * (1 + gst) < floor and g < P * 4 + 10:
                g += 1
                m = top_up_item()
                if m is None:
                    break
                add(m)
            if spent * (1 + gst) < floor:
                cart.clear()
                cart.update(snapshot[0])
                spent, kc = snapshot[1], snapshot[2]

        saved = sum(
            ((by_id[i].mrp or by_id[i].price) - by_id[i].price) * q for i, q in cart.items()
        )
        key = str(st["key"])
        if G == "protein":
            pitch = {
                "value": "The most protein for your money, from grilled Fit Menu picks "
                "and Protein Lassi.",
                "fill": "Extra protein-rich mains so everyone refuels properly after training.",
                "try": "A mix of grilled chicken, paneer and bowls, so nobody gets bored "
                "of the same protein.",
            }[key]
        elif G == "calorie":
            pitch = {
                "value": "Satisfying mains and zero-sugar drinks, kept light on the wallet too.",
                "fill": "The most food that still fits your calorie limit. Grilled over fried, "
                "no desserts.",
                "try": "Different light picks to share, all inside the limit.",
            }[key]
        else:
            save_txt = f" that save {format_inr(saved)}" if saved > 0 else ""
            pitch = {
                "value": f"Everyone gets a main and a drink, built on combo deals{save_txt}.",
                "fill": f"Extra mains, a side and a dessert for each of the {P}. "
                "Nobody leaves hungry.",
                "try": "More variety on the table, with bestsellers and new items to share "
                "and taste.",
            }[key]
        seen.update(cart.keys())
        n = stats()
        if G == "protein":
            goal_line = f" About {_js_round(n.protein / P)} g protein per person."
        elif G == "calorie":
            goal_line = (
                f" About {_js_round(n.kcal / P)} kcal per person, under your {kcal_cap} kcal limit."
            )
        else:
            goal_line = ""
        return PlannedTray(
            title=str(st["title"]), badge=str(st["badge"]), pitch=pitch + goal_line, cart=cart
        )

    plans = [run(st) for st in strategies]

    # If the goal made the first tray too pricey to feed everyone, use the plain value tray.
    if plans and goal_w > 0:
        first = plans[0]
        n = cart_stats(first.cart, by_id)
        if n.serves < P - COVERAGE_EPS or n.drinks < P:
            alt = local_plans(inputs, catalog, seed, goal_w=0)[0]
            a = cart_stats(alt.cart, by_id)
            if min(a.serves, P) + min(a.drinks, P) > min(n.serves, P) + min(n.drinks, P):
                plans[0] = PlannedTray(
                    title="Everyone covered",
                    badge="Fits a tight budget",
                    pitch=f"Your budget is tight for {P}, so this tray makes sure everyone "
                    "gets a main and a drink.",
                    cart=alt.cart,
                )

    unique: list[PlannedTray] = []
    keys: set[tuple[tuple[int, int], ...]] = set()
    for pl in plans:
        k = tuple(sorted(pl.cart.items()))
        if k in keys:
            continue
        keys.add(k)
        unique.append(pl)
    return unique


def _js_round(x: float) -> int:
    """JavaScript Math.round (half up)."""
    return math.floor(x + 0.5)


def coverage_for(cart: dict[int, int], catalog: Catalog, inputs: PlannerInputs) -> Coverage:
    s = cart_stats(cart, catalog.by_id)
    P = inputs.people
    V = min(inputs.vegetarians, P)
    nonveg = s.serves - s.veg_serves
    return Coverage(
        people=P,
        vegetarians=V,
        veg_mains=round(s.veg_serves, 2),
        nonveg_mains=round(nonveg, 2),
        drinks=s.drinks,
        desserts=s.desserts,
        veg_ok=s.veg_serves >= V - COVERAGE_EPS,
        nonveg_ok=nonveg >= (P - V) - COVERAGE_EPS,
        drinks_ok=s.drinks >= P,
    )


def tray_is_short(cart: dict[int, int], catalog: Catalog, people: int) -> bool:
    """The prototype's coverage failure: not everyone has a main and a drink."""
    s = cart_stats(cart, catalog.by_id)
    return s.serves < people - COVERAGE_EPS or s.drinks < people


def build_trays(
    planned: list[PlannedTray], catalog: Catalog, inputs: PlannerInputs
) -> tuple[list[Tray], bool]:
    """Turn planned carts into API trays with server quotes; returns (trays, tight_budget)."""
    trays: list[Tray] = []
    for i, pl in enumerate(planned):
        cart = {k: v for k, v in pl.cart.items() if v > 0}
        ordered = sorted(
            cart.items(), key=lambda kv: catalog.by_id[kv[0]].price * kv[1], reverse=True
        )
        lines = [CartLine(item_id=k, qty=v) for k, v in ordered]
        trays.append(
            Tray(
                title=pl.title,
                badge=pl.badge,
                pitch=pl.pitch,
                recommended=i == 0,
                lines=lines,
                quote=compute_quote(catalog, dict(ordered), inputs.people, inputs.budget),
                coverage=coverage_for(cart, catalog, inputs),
            )
        )
    tight = bool(trays) and all(
        tray_is_short({ln.item_id: ln.qty for ln in t.lines}, catalog, inputs.people) for t in trays
    )
    if not trays:
        tight = True
    return trays, tight
