"""Store analytics over a store-local date range (cancelled orders excluded)."""

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.guardrails import INPUT_BLOCK_FLAGS, OUTPUT_FLAGS
from app.models import MenuItem, Order, PlanRequest, SearchQuery
from app.schemas.analytics import (
    Analytics,
    DailyPoint,
    GoalMix,
    TopItem,
    TopSearch,
    UnansweredSearch,
)
from app.services.timeutil import local_date, range_bounds

TOP_ITEMS_LIMIT = 10
TOP_SEARCHES_LIMIT = 10


def _avg(values: list[float]) -> float | None:
    return round(sum(values) / len(values), 2) if values else None


def _rate(part: int, whole: int) -> float:
    return round(part / whole, 4) if whole else 0.0


def store_analytics(db: Session, store_id: int, start_day: date, end_day: date) -> Analytics:
    start, end = range_bounds(start_day, end_day)
    orders = list(
        db.scalars(
            select(Order).where(
                Order.store_id == store_id,
                Order.created_at >= start,
                Order.created_at < end,
                Order.status != "cancelled",
            )
        ).all()
    )
    plans = list(
        db.scalars(
            select(PlanRequest).where(
                PlanRequest.store_id == store_id,
                PlanRequest.created_at >= start,
                PlanRequest.created_at < end,
            )
        ).all()
    )

    totals = [float(o.total) for o in orders]
    revenue = round(sum(totals), 2)
    with_planner = [float(o.total) for o in orders if o.plan_request_id is not None]
    without_planner = [float(o.total) for o in orders if o.plan_request_id is None]

    veg_by_item = {
        item_id: is_veg
        for item_id, is_veg in db.execute(
            select(MenuItem.id, MenuItem.is_veg).where(MenuItem.store_id == store_id)
        ).all()
    }
    qty_total = 0
    qty_veg = 0
    offer_orders = 0
    top: dict[int, dict[str, float | str]] = {}
    for o in orders:
        has_gift = False
        for it in o.items:
            if it.is_free_gift:
                has_gift = True
                continue
            qty_total += it.qty
            if veg_by_item.get(it.menu_item_id):
                qty_veg += it.qty
            entry = top.setdefault(
                it.menu_item_id, {"name": it.name_snapshot, "qty": 0.0, "revenue": 0.0}
            )
            entry["qty"] = float(entry["qty"]) + it.qty
            entry["revenue"] = float(entry["revenue"]) + float(it.unit_price) * it.qty
        if has_gift:
            offer_orders += 1

    top_items = sorted(
        top.items(), key=lambda kv: (-float(kv[1]["qty"]), -float(kv[1]["revenue"]), kv[0])
    )[:TOP_ITEMS_LIMIT]

    daily_orders: dict[date, int] = defaultdict(int)
    daily_revenue: dict[date, float] = defaultdict(float)
    for o in orders:
        d = local_date(o.created_at)
        daily_orders[d] += 1
        daily_revenue[d] += float(o.total)
    daily: list[DailyPoint] = []
    day = start_day
    while day <= end_day:
        daily.append(
            DailyPoint(
                date=day.isoformat(),
                orders=daily_orders.get(day, 0),
                revenue=round(daily_revenue.get(day, 0.0), 2),
            )
        )
        day += timedelta(days=1)

    goal_mix = {"any": 0, "protein": 0, "calorie": 0}
    for p in plans:
        if p.goal in goal_mix:
            goal_mix[p.goal] += 1

    latencies = [float(p.latency_ms) for p in plans]

    searches = list(
        db.scalars(
            select(SearchQuery).where(
                SearchQuery.store_id == store_id,
                SearchQuery.created_at >= start,
                SearchQuery.created_at < end,
            )
        ).all()
    )
    by_query: dict[str, list[int]] = {}  # normalized -> [count, converted]
    unanswered: dict[str, int] = defaultdict(int)
    converted_total = 0
    knowledge_total = 0
    blocked_total = 0
    filtered_total = 0
    guard_blocked = 0
    pii_total = 0
    corrected = 0
    for sq in searches:
        stats = by_query.setdefault(sq.normalized, [0, 0])
        stats[0] += 1
        if sq.added_item_ids:
            stats[1] += 1
            converted_total += 1
        if sq.source_chunk_ids:
            knowledge_total += 1
        if sq.jev_dropped:
            filtered_total += 1
        flags = set(sq.guardrail_flags or [])
        guard_stop = bool(flags & INPUT_BLOCK_FLAGS)
        guard_blocked += guard_stop
        pii_total += "pii_redacted" in flags
        corrected += bool(flags & OUTPUT_FLAGS)
        if sq.blocked:
            blocked_total += 1
        elif not guard_stop and not sq.result_ids and not sq.source_chunk_ids:
            unanswered[sq.normalized] += 1
    top_searches = sorted(by_query.items(), key=lambda kv: (-kv[1][0], -kv[1][1], kv[0]))
    top_unanswered = sorted(unanswered.items(), key=lambda kv: (-kv[1], kv[0]))
    return Analytics(
        orders=len(orders),
        revenue=revenue,
        aov=round(revenue / len(orders), 2) if orders else 0.0,
        aov_with_planner=_avg(with_planner),
        aov_without_planner=_avg(without_planner),
        planner_use_rate=_rate(len(with_planner), len(orders)),
        tray_acceptance_rate=_rate(
            sum(1 for p in plans if p.chosen_tray_index is not None), len(plans)
        ),
        ai_share=_rate(sum(1 for p in plans if p.source == "ai"), len(plans)),
        avg_planner_latency_ms=_avg(latencies),
        offer_unlock_rate=_rate(offer_orders, len(orders)),
        veg_share=_rate(qty_veg, qty_total),
        goal_mix=GoalMix(**goal_mix),
        top_items=[
            TopItem(
                item_id=item_id,
                name=str(v["name"]),
                qty=int(float(v["qty"])),
                revenue=round(float(v["revenue"]), 2),
            )
            for item_id, v in top_items
        ],
        daily=daily,
        search_count=len(searches),
        search_conversion_rate=_rate(converted_total, len(searches)),
        knowledge_answer_rate=_rate(knowledge_total, len(searches)),
        blocked_searches=blocked_total,
        jev_filtered_rate=_rate(filtered_total, len(searches)),
        guardrail_blocked=guard_blocked,
        pii_redacted=pii_total,
        output_corrections=corrected,
        top_searches=[
            TopSearch(query=q, count=c[0], converted=c[1])
            for q, c in top_searches[:TOP_SEARCHES_LIMIT]
        ],
        unanswered_searches=[
            UnansweredSearch(query=q, count=n) for q, n in top_unanswered[:TOP_SEARCHES_LIMIT]
        ],
    )
