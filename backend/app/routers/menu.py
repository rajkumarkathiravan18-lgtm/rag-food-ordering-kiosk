"""Categories and menu items (owner; staff may read and toggle availability)."""

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.dependencies import get_category_for_user, get_item_for_user, get_store_for_user
from app.exceptions import BadRequestError, ConflictError
from app.models import Category, MenuItem, OrderItem, User
from app.schemas.menu import (
    AvailabilityIn,
    CategoryIn,
    CategoryOut,
    ImportResult,
    MenuItemIn,
    MenuItemOut,
)
from app.services import indexing, menu_service

router = APIRouter(tags=["menu"])
MAX_CSV_BYTES = 2 * 1024 * 1024


def _check_category(db: Session, store_id: int, category_id: int) -> None:
    cat = db.get(Category, category_id)
    if cat is None or cat.store_id != store_id:
        raise BadRequestError("Category not found in this store", "CATEGORY_INVALID")


@router.get("/stores/{store_id}/categories", response_model=list[CategoryOut])
def list_categories(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[Category]:
    store = get_store_for_user(db, store_id, user, staff_allowed=True)
    return list(
        db.scalars(
            select(Category)
            .where(Category.store_id == store.id)
            .order_by(Category.sort_order, Category.id)
        )
    )


@router.post(
    "/stores/{store_id}/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED
)
def create_category(
    store_id: int,
    data: CategoryIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Category:
    store = get_store_for_user(db, store_id, user)
    cat = Category(store_id=store.id, **data.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    data: CategoryIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Category:
    cat = get_category_for_user(db, category_id, user)
    renamed = cat.name != data.name
    cat.name = data.name
    cat.sort_order = data.sort_order
    db.commit()
    db.refresh(cat)
    if renamed:
        indexing.safe_index_items(db, cat.store_id)
    return cat


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    cat = get_category_for_user(db, category_id, user)
    count = db.scalar(select(func.count(MenuItem.id)).where(MenuItem.category_id == cat.id)) or 0
    if count:
        raise ConflictError("Move or delete this category's items first", "CATEGORY_NOT_EMPTY")
    db.delete(cat)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/stores/{store_id}/items", response_model=list[MenuItemOut])
def list_items(
    store_id: int,
    category_id: int | None = None,
    is_veg: bool | None = None,
    is_available: bool | None = None,
    q: str | None = Query(default=None, max_length=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MenuItem]:
    store = get_store_for_user(db, store_id, user, staff_allowed=True)
    stmt = (
        select(MenuItem)
        .join(Category, Category.id == MenuItem.category_id)
        .where(MenuItem.store_id == store.id)
    )
    if category_id is not None:
        stmt = stmt.where(MenuItem.category_id == category_id)
    if is_veg is not None:
        stmt = stmt.where(MenuItem.is_veg.is_(is_veg))
    if is_available is not None:
        stmt = stmt.where(MenuItem.is_available.is_(is_available))
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(MenuItem.name.ilike(like) | MenuItem.description.ilike(like))
    return list(db.scalars(stmt.order_by(Category.sort_order, Category.id, MenuItem.id)))


@router.post(
    "/stores/{store_id}/items", response_model=MenuItemOut, status_code=status.HTTP_201_CREATED
)
def create_item(
    store_id: int,
    data: MenuItemIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MenuItem:
    store = get_store_for_user(db, store_id, user)
    _check_category(db, store.id, data.category_id)
    item = MenuItem(store_id=store.id, **data.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    indexing.safe_index_items(db, store.id, [item.id])
    return item


@router.post("/stores/{store_id}/items/import", response_model=ImportResult)
async def import_items(
    store_id: int,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ImportResult:
    store = get_store_for_user(db, store_id, user)
    content = await file.read(MAX_CSV_BYTES + 1)
    if len(content) > MAX_CSV_BYTES:
        raise BadRequestError("CSV file is too large (max 2 MB)", "CSV_INVALID")
    result = menu_service.import_csv(db, store, content)
    indexing.safe_index_items(db, store.id)
    return result


@router.get("/items/{item_id}", response_model=MenuItemOut)
def get_item(
    item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> MenuItem:
    return get_item_for_user(db, item_id, user, staff_allowed=True)


@router.put("/items/{item_id}", response_model=MenuItemOut)
def update_item(
    item_id: int,
    data: MenuItemIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MenuItem:
    item = get_item_for_user(db, item_id, user)
    _check_category(db, item.store_id, data.category_id)
    for key, value in data.model_dump().items():
        setattr(item, key, value)
    db.commit()
    db.refresh(item)
    indexing.safe_index_items(db, item.store_id, [item.id])
    return item


@router.patch("/items/{item_id}/availability", response_model=MenuItemOut)
def set_availability(
    item_id: int,
    data: AvailabilityIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MenuItem:
    item = get_item_for_user(db, item_id, user, staff_allowed=True)
    item.is_available = data.is_available
    db.commit()
    db.refresh(item)
    return item


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(
    item_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    item = get_item_for_user(db, item_id, user)
    used = db.scalar(select(func.count(OrderItem.id)).where(OrderItem.menu_item_id == item.id))
    if used:
        raise ConflictError(
            "This item appears in past orders; mark it unavailable instead", "ITEM_IN_USE"
        )
    db.delete(item)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
