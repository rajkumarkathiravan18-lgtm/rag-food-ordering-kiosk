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


class TopSearch(BaseModel):
    query: str
    count: int
    converted: int


class UnansweredSearch(BaseModel):
    query: str
    count: int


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
    search_count: int
    search_conversion_rate: float
    top_searches: list[TopSearch]
    unanswered_searches: list[UnansweredSearch]
    knowledge_answer_rate: float
    blocked_searches: int
    jev_filtered_rate: float
    guardrail_blocked: int
    pii_redacted: int
    output_corrections: int
