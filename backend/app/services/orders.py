"""Orders: placement with daily tokens, status transitions, listing and the public board."""

import logging
import math
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions import BadRequestError, ConflictError, NotFoundError
from app.models import Kiosk, Order, OrderItem, PlanRequest, Store
from app.schemas.order import Board, OrderCreate, OrderItemOut, OrderOut
from app.services.pricing import compute_quote, load_catalog, merge_lines
from app.services.timeutil import day_bounds, today_local

logger = logging.getLogger(__name__)

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "new": {"preparing", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"collected", "cancelled"},
    "collected": set(),
    "cancelled": set(),
}


def eta_minutes(order: Order) -> int:
    qty = sum(i.qty for i in order.items if not i.is_free_gift)
    return min(25, 8 + math.ceil(qty / 4))


def order_to_out(order: Order) -> OrderOut:
    return OrderOut(
        id=order.id,
        token=order.token,
        status=order.status,  # type: ignore[arg-type]
        order_type=order.order_type,  # type: ignore[arg-type]
        payment_method=order.payment_method,  # type: ignore[arg-type]
        payment_status=order.payment_status,  # type: ignore[arg-type]
        people=order.people,
        budget=float(order.budget) if order.budget is not None else None,
        goal=order.goal,  # type: ignore[arg-type]
        subtotal=float(order.subtotal),
        gst=float(order.gst),
        total=float(order.total),
        saved=float(order.saved),
        points_earned=order.points_earned,
        eta_minutes=eta_minutes(order),
        items=[
            OrderItemOut(
                menu_item_id=i.menu_item_id,
                name_snapshot=i.name_snapshot,
                unit_price=float(i.unit_price),
                qty=i.qty,
                is_free_gift=i.is_free_gift,
            )
            for i in order.items
        ],
        created_at=order.created_at,
    )


def next_token(db: Session, store_id: int, order_type: str) -> str:
    """Per-store, per-day counter. Row lock keeps concurrent kiosks from sharing a token."""
    store = db.scalar(
        select(Store)
        .where(Store.id == store_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if store is None:  # pragma: no cover - kiosk auth guarantees the store exists
        raise NotFoundError("Store")
    today = today_local()
    if store.token_counter_date != today:
        store.token_counter_date = today
        store.token_counter = 0
    store.token_counter += 1
    prefix = "D" if order_type == "dine_in" else "T"
    return f"{prefix}-{store.token_counter:02d}"


def place_order(db: Session, store: Store, kiosk: Kiosk, data: OrderCreate) -> Order:
    catalog = load_catalog(db, store)
    cart = merge_lines((ln.item_id, ln.qty) for ln in data.lines)
    quote = compute_quote(catalog, cart, data.people, data.budget)

    plan_id: int | None = None
    if data.plan_id is not None:
        plan = db.get(PlanRequest, data.plan_id)
        if plan is None or plan.store_id != store.id:
            raise BadRequestError("Unknown plan", "PLAN_INVALID")
        plan_id = plan.id

    token = next_token(db, store.id, data.order_type)
    order = Order(
        store_id=store.id,
        kiosk_id=kiosk.id,
        plan_request_id=plan_id,
        token=token,
        order_type=data.order_type,
        payment_method=data.payment_method,
        payment_status="pending" if data.payment_method == "counter" else "paid",
        status="new",
        people=data.people,
        budget=Decimal(str(data.budget)) if data.budget is not None else None,
        goal=data.goal,
        subtotal=Decimal(str(quote.subtotal)),
        gst=Decimal(str(quote.gst)),
        total=Decimal(str(quote.total)),
        saved=Decimal(str(quote.saved)),
        points_earned=quote.points,
    )
    for line in quote.lines:
        order.items.append(
            OrderItem(
                menu_item_id=line.item_id,
                name_snapshot=line.name,
                unit_price=Decimal(str(line.unit_price)),
                qty=line.qty,
                is_free_gift=False,
            )
        )
    for gift in quote.gifts:
        item = catalog.by_id.get(gift.item_id) if gift.item_id is not None else None
        if item is None:
            continue
        order.items.append(
            OrderItem(
                menu_item_id=item.id,
                name_snapshot=item.name,
                unit_price=Decimal("0"),
                qty=gift.qty,
                is_free_gift=True,
            )
        )
    db.add(order)
    db.commit()
    db.refresh(order)
    logger.info("Order id=%s token=%s store=%s total=%s", order.id, token, store.id, order.total)
    return order


def change_status(db: Session, order: Order, new_status: str) -> Order:
    if new_status not in ALLOWED_TRANSITIONS.get(order.status, set()):
        raise ConflictError(
            f"Cannot move an order from {order.status} to {new_status}", "BAD_TRANSITION"
        )
    order.status = new_status
    db.commit()
    db.refresh(order)
    return order


def list_orders(db: Session, store_id: int, day: date, status: str | None) -> list[Order]:
    start, end = day_bounds(day)
    stmt = select(Order).where(
        Order.store_id == store_id, Order.created_at >= start, Order.created_at < end
    )
    if status:
        stmt = stmt.where(Order.status == status)
    return list(db.scalars(stmt.order_by(Order.created_at.desc(), Order.id.desc())).all())


def get_today_order_by_token(db: Session, store_id: int, token: str) -> Order:
    start, end = day_bounds(today_local())
    order = db.scalar(
        select(Order)
        .where(
            Order.store_id == store_id,
            Order.token == token.upper(),
            Order.created_at >= start,
            Order.created_at < end,
        )
        .order_by(Order.id.desc())
    )
    if order is None:
        raise NotFoundError("Order")
    return order


def board(db: Session, store: Store) -> Board:
    start, end = day_bounds(today_local())
    rows = db.execute(
        select(Order.token, Order.status)
        .where(
            Order.store_id == store.id,
            Order.created_at >= start,
            Order.created_at < end,
            Order.status.in_(["new", "preparing", "ready"]),
        )
        .order_by(Order.created_at, Order.id)
    ).all()
    return Board(
        preparing=[t for t, s in rows if s in ("new", "preparing")],
        ready=[t for t, s in rows if s == "ready"],
    )
