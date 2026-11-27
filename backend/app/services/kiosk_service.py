"""Kiosk flows: config, input resolution, planning and tray choice."""

import logging
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, NotFoundError
from app.guardrails import PLAN_MAX_CHARS, check_input
from app.models import Category, Kiosk, MenuItem, PlanRequest, Store
from app.schemas.kiosk import (
    KioskConfig,
    KioskStoreInfo,
    PlannerInputs,
    PlanRequestIn,
    PlanResponse,
)
from app.schemas.menu import CategoryOut, MenuItemOut
from app.schemas.offer import OfferOut
from app.schemas.search import Guardrails
from app.services import ai_planner
from app.services.planner import build_trays, local_plans, plan_seed
from app.services.pricing import live_offers, load_catalog
from app.services.text_parser import (
    DEFAULT_BUDGET,
    DEFAULT_KCAL_CAP,
    DEFAULT_PEOPLE,
    DEFAULT_VEGETARIANS,
    parse_text,
)

logger = logging.getLogger(__name__)


def kiosk_config(db: Session, store: Store) -> KioskConfig:
    categories = db.scalars(
        select(Category)
        .where(Category.store_id == store.id)
        .order_by(Category.sort_order, Category.id)
    ).all()
    items = db.scalars(
        select(MenuItem)
        .join(Category, Category.id == MenuItem.category_id)
        .where(MenuItem.store_id == store.id, MenuItem.is_available.is_(True))
        .order_by(Category.sort_order, Category.id, MenuItem.id)
    ).all()
    return KioskConfig(
        store=KioskStoreInfo(
            name=store.name,
            slug=store.slug,
            brand_color=store.brand_color,
            logo_url=store.logo_url,
            gst_rate=float(store.gst_rate),
            idle_reset_seconds=store.idle_reset_seconds,
            points_per_rupee=float(store.points_per_rupee),
        ),
        categories=[CategoryOut.model_validate(c) for c in categories],
        items=[MenuItemOut.model_validate(i) for i in items],
        offers=[OfferOut.model_validate(o) for o in live_offers(db, store.id)],
    )


def resolve_inputs(req: PlanRequestIn) -> PlannerInputs:
    """Text (if any) is parsed first; explicitly sent fields always win."""
    if req.text and req.text.strip():
        base = parse_text(req.text)
    else:
        base = PlannerInputs(
            budget=DEFAULT_BUDGET,
            people=DEFAULT_PEOPLE,
            vegetarians=DEFAULT_VEGETARIANS,
            goal="any",
            kcal_cap=None,
            spice=None,
        )
    people = req.people if req.people is not None else base.people
    veg = req.vegetarians if req.vegetarians is not None else base.vegetarians
    goal = req.goal if req.goal is not None else base.goal
    kcal_cap = req.kcal_cap if req.kcal_cap is not None else base.kcal_cap
    kcal_cap = (kcal_cap or DEFAULT_KCAL_CAP) if goal == "calorie" else None
    return PlannerInputs(
        budget=req.budget if req.budget is not None else base.budget,
        people=people,
        vegetarians=min(max(veg, 0), people),
        goal=goal,
        kcal_cap=kcal_cap,
        spice=req.spice if req.spice is not None else base.spice,
    )


async def make_plan(db: Session, store: Store, kiosk: Kiosk, req: PlanRequestIn) -> PlanResponse:
    started = time.perf_counter()
    # Input guards: only the normalised, PII-redacted text is parsed, sent or stored.
    guard = check_input(req.text, PLAN_MAX_CHARS) if req.text else None
    safe_text = guard.text if guard and guard.text else None
    blocked = bool(guard and guard.blocked)
    req = req.model_copy(update={"text": None if blocked else safe_text})
    inputs = resolve_inputs(req)
    catalog = load_catalog(db, store)
    result: ai_planner.AIPlanResult | ai_planner.AIPlanFailure
    if blocked:
        logger.info("Guardrails ignored planner text in store=%s (%s)", store.id, guard.flags)  # type: ignore[union-attr]
        result = ai_planner.AIPlanFailure(guard.reply or "")  # type: ignore[union-attr]
    else:
        result = await ai_planner.plan_with_ai(
            inputs, catalog, store.name, req.text, req.order_type
        )
    if isinstance(result, ai_planner.AIPlanResult):
        source = "ai"
        planned = result.trays
        note: str | None = result.note
    else:
        source = "rules"
        planned = local_plans(inputs, catalog, seed=plan_seed(inputs, req.text))
        note = result.note
    trays, tight = build_trays(planned, catalog, inputs)
    latency_ms = int((time.perf_counter() - started) * 1000)
    row = PlanRequest(
        store_id=store.id,
        kiosk_id=kiosk.id,
        raw_text=safe_text,
        guardrail_flags=list(guard.flags) if guard else [],
        budget=inputs.budget,
        people=inputs.people,
        vegetarians=inputs.vegetarians,
        goal=inputs.goal,
        kcal_cap=inputs.kcal_cap,
        spice=inputs.spice,
        source=source,
        latency_ms=latency_ms,
        trays_json=[t.model_dump(mode="json") for t in trays],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    logger.info(
        "Plan id=%s store=%s source=%s trays=%s latency_ms=%s",
        row.id,
        store.id,
        source,
        len(trays),
        latency_ms,
    )
    return PlanResponse(
        plan_id=row.id,
        source=source,  # type: ignore[arg-type]
        note=note,
        tight_budget=tight,
        inputs=inputs,
        trays=trays,
        guardrails=Guardrails(
            input=list(guard.flags) if guard else [],  # type: ignore[arg-type]
            output=[],
            blocked=blocked,
        ),
    )


def choose_tray(db: Session, kiosk: Kiosk, plan_id: int, tray_index: int) -> None:
    plan = db.get(PlanRequest, plan_id)
    if plan is None or plan.store_id != kiosk.store_id:
        raise NotFoundError("Plan")
    if tray_index >= len(plan.trays_json or []):
        raise BadRequestError("That tray does not exist", "BAD_TRAY_INDEX")
    plan.chosen_tray_index = tray_index
    db.commit()
