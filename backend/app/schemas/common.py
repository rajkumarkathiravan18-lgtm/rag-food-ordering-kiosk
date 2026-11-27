"""Shared literal types (match the PRP API contract)."""

from typing import Literal

Role = Literal["owner", "staff"]
Goal = Literal["any", "protein", "calorie"]
Spice = Literal["love", "avoid"]
OrderType = Literal["dine_in", "takeaway"]
PaymentMethod = Literal["upi", "card", "counter"]
PaymentStatus = Literal["paid", "pending"]
OrderStatus = Literal["new", "preparing", "ready", "collected", "cancelled"]
Allergen = Literal[
    "milk", "egg", "gluten", "nuts", "peanuts", "soy", "sesame", "mustard", "onion_garlic"
]
ALLERGENS: tuple[str, ...] = (
    "milk",
    "egg",
    "gluten",
    "nuts",
    "peanuts",
    "soy",
    "sesame",
    "mustard",
    "onion_garlic",
)
KbKind = Literal["faq", "policy", "allergen", "ingredients", "offer", "other"]
