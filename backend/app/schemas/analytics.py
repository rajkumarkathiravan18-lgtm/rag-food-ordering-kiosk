"""Analytics schemas."""

from pydantic import BaseModel


class GoalMix(BaseModel):
    any: int
    protein: int
    calorie: int


class TopItem(BaseModel):
    item_id: int
    name: str
    qty: int
    revenue: float


class DailyPoint(BaseModel):
    date: str
    orders: int
    revenue: float


class Analytics(BaseModel):
    orders: int
    revenue: float
    aov: float
    aov_with_planner: float | None
    aov_without_planner: float | None
    planner_use_rate: float
    tray_acceptance_rate: float
    ai_share: float
    avg_planner_latency_ms: float | None
    offer_unlock_rate: float
    veg_share: float
    goal_mix: GoalMix
    top_items: list[TopItem]
    daily: list[DailyPoint]
