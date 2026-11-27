"""Orders for owners and staff."""

from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.dependencies import get_order_for_user, get_store_for_user
from app.models import User
from app.schemas.common import OrderStatus
from app.schemas.order import OrderOut, OrderStatusIn
from app.services import orders as order_service
from app.services.timeutil import today_local

router = APIRouter(tags=["orders"])


@router.get("/stores/{store_id}/orders", response_model=list[OrderOut])
def list_orders(
    store_id: int,
    status: OrderStatus | None = None,
    date: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[OrderOut]:
    store = get_store_for_user(db, store_id, user, staff_allowed=True)
    rows = order_service.list_orders(db, store.id, date or today_local(), status)
    return [order_service.order_to_out(o) for o in rows]


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> OrderOut:
    return order_service.order_to_out(get_order_for_user(db, order_id, user))


@router.patch("/orders/{order_id}/status", response_model=OrderOut)
def change_status(
    order_id: int,
    data: OrderStatusIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrderOut:
    order = get_order_for_user(db, order_id, user)
    return order_service.order_to_out(order_service.change_status(db, order, data.status))
