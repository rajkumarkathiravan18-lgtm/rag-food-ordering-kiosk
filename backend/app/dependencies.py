"""Shared resource-access helpers (ownership and role checks)."""

from sqlalchemy.orm import Session

from app.exceptions import ForbiddenError, NotFoundError
from app.models import Category, Kiosk, MenuItem, Offer, Order, Store, User


def get_store_for_user(
    db: Session, store_id: int, user: User, staff_allowed: bool = False
) -> Store:
    """Owners see only their stores (else 404). Staff: 403 unless allowed, 404 for other stores."""
    if user.role == "staff" and not staff_allowed:
        raise ForbiddenError()
    store = db.get(Store, store_id)
    if store is None:
        raise NotFoundError("Store")
    if user.role == "owner" and store.owner_id == user.id:
        return store
    if user.role == "staff" and user.store_id == store.id:
        return store
    raise NotFoundError("Store")


def get_kiosk_for_user(db: Session, kiosk_id: int, user: User) -> Kiosk:
    kiosk = db.get(Kiosk, kiosk_id)
    if kiosk is None:
        raise NotFoundError("Kiosk")
    get_store_for_user(db, kiosk.store_id, user)
    return kiosk


def get_category_for_user(db: Session, category_id: int, user: User) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category")
    get_store_for_user(db, category.store_id, user)
    return category


def get_item_for_user(
    db: Session, item_id: int, user: User, staff_allowed: bool = False
) -> MenuItem:
    item = db.get(MenuItem, item_id)
    if item is None:
        raise NotFoundError("Item")
    get_store_for_user(db, item.store_id, user, staff_allowed=staff_allowed)
    return item


def get_offer_for_user(db: Session, offer_id: int, user: User) -> Offer:
    offer = db.get(Offer, offer_id)
    if offer is None:
        raise NotFoundError("Offer")
    get_store_for_user(db, offer.store_id, user)
    return offer


def get_order_for_user(db: Session, order_id: int, user: User) -> Order:
    order = db.get(Order, order_id)
    if order is None:
        raise NotFoundError("Order")
    get_store_for_user(db, order.store_id, user, staff_allowed=True)
    return order
