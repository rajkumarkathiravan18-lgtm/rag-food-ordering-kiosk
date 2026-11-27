"""Order schemas."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import Goal, OrderStatus, OrderType, PaymentMethod, PaymentStatus
from app.schemas.kiosk import CartLine


class OrderCreate(BaseModel):
    lines: list[CartLine] = Field(min_length=1, max_length=100)
    order_type: OrderType
    payment_method: PaymentMethod
    people: int | None = Field(default=None, ge=1, le=60)
    budget: float | None = Field(default=None, ge=0, le=200_000)
    goal: Goal | None = None
    plan_id: int | None = None


class OrderItemOut(BaseModel):
    menu_item_id: int
    name_snapshot: str
    unit_price: float
    qty: int
    is_free_gift: bool


class OrderOut(BaseModel):
    id: int
    token: str
    status: OrderStatus
    order_type: OrderType
    payment_method: PaymentMethod
    payment_status: PaymentStatus
    people: int | None
    budget: float | None
    goal: Goal | None
    subtotal: float
    gst: float
    total: float
    saved: float
    points_earned: int
    eta_minutes: int
    items: list[OrderItemOut]
    created_at: datetime


class OrderStatusIn(BaseModel):
    status: OrderStatus


class Board(BaseModel):
    preparing: list[str]
    ready: list[str]
