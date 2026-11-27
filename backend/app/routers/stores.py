"""Stores, staff and kiosk management (owner)."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user, require_owner
from app.database import get_db
from app.dependencies import get_kiosk_for_user, get_store_for_user
from app.models import Kiosk, Store, User
from app.schemas.auth import StaffCreate, UserOut
from app.schemas.store import (
    KioskCreate,
    KioskCreated,
    KioskOut,
    KioskUpdate,
    SeedDemoResult,
    StoreIn,
    StoreOut,
)
from app.services import auth_service, indexing, menu_service, store_service

router = APIRouter(tags=["stores"])


@router.get("/stores", response_model=list[StoreOut])
def list_stores(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[Store]:
    return store_service.list_stores(db, user)


@router.post("/stores", response_model=StoreOut, status_code=status.HTTP_201_CREATED)
def create_store(
    data: StoreIn, user: User = Depends(require_owner), db: Session = Depends(get_db)
) -> Store:
    return store_service.create_store(db, user, data)


@router.get("/stores/{store_id}", response_model=StoreOut)
def get_store(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Store:
    return get_store_for_user(db, store_id, user, staff_allowed=True)


@router.put("/stores/{store_id}", response_model=StoreOut)
def update_store(
    store_id: int,
    data: StoreIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Store:
    store = get_store_for_user(db, store_id, user)
    return store_service.update_store(db, store, data)


@router.delete("/stores/{store_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_store(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    store = get_store_for_user(db, store_id, user)
    db.delete(store)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/stores/{store_id}/seed-demo", response_model=SeedDemoResult)
def seed_demo(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> SeedDemoResult:
    store = get_store_for_user(db, store_id, user)
    result = menu_service.seed_demo_menu(db, store)
    indexing.safe_reindex_store(db, store)
    return result


@router.get("/stores/{store_id}/staff", response_model=list[UserOut])
def list_staff(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[User]:
    store = get_store_for_user(db, store_id, user)
    return list(
        db.scalars(
            select(User).where(User.store_id == store.id, User.role == "staff").order_by(User.id)
        ).all()
    )


@router.post(
    "/stores/{store_id}/staff", response_model=UserOut, status_code=status.HTTP_201_CREATED
)
def create_staff(
    store_id: int,
    data: StaffCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    store = get_store_for_user(db, store_id, user)
    return auth_service.create_user(
        db, data.email, data.password, data.full_name, role="staff", store_id=store.id
    )


@router.get("/stores/{store_id}/kiosks", response_model=list[KioskOut])
def list_kiosks(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[Kiosk]:
    store = get_store_for_user(db, store_id, user)
    return list(db.scalars(select(Kiosk).where(Kiosk.store_id == store.id).order_by(Kiosk.id)))


@router.post(
    "/stores/{store_id}/kiosks", response_model=KioskCreated, status_code=status.HTTP_201_CREATED
)
def create_kiosk(
    store_id: int,
    data: KioskCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> KioskCreated:
    store = get_store_for_user(db, store_id, user)
    kiosk, secret = store_service.create_kiosk(db, store, data.name)
    return store_service.kiosk_created(kiosk, secret)


@router.put("/kiosks/{kiosk_id}", response_model=KioskOut)
def update_kiosk(
    kiosk_id: int,
    data: KioskUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Kiosk:
    kiosk = get_kiosk_for_user(db, kiosk_id, user)
    if data.name is not None:
        kiosk.name = data.name
    if data.is_active is not None:
        kiosk.is_active = data.is_active
    db.commit()
    db.refresh(kiosk)
    return kiosk


@router.post("/kiosks/{kiosk_id}/rotate-key", response_model=KioskCreated)
def rotate_key(
    kiosk_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> KioskCreated:
    kiosk = get_kiosk_for_user(db, kiosk_id, user)
    secret = store_service.rotate_kiosk_key(db, kiosk)
    return store_service.kiosk_created(kiosk, secret)
