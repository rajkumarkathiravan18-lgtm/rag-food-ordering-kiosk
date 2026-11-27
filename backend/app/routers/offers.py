"""Spend-threshold offers (owner)."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.dependencies import get_offer_for_user, get_store_for_user
from app.exceptions import BadRequestError
from app.models import MenuItem, Offer, User
from app.schemas.offer import OfferIn, OfferOut

router = APIRouter(tags=["offers"])


def _validate(db: Session, store_id: int, data: OfferIn) -> None:
    if data.gift_item_id is not None:
        item = db.get(MenuItem, data.gift_item_id)
        if item is None or item.store_id != store_id:
            raise BadRequestError("Gift item not found in this store", "GIFT_ITEM_INVALID")
    if data.starts_at and data.ends_at and data.ends_at <= data.starts_at:
        raise BadRequestError("ends_at must be after starts_at", "OFFER_DATES_INVALID")


@router.get("/stores/{store_id}/offers", response_model=list[OfferOut])
def list_offers(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[Offer]:
    store = get_store_for_user(db, store_id, user)
    return list(
        db.scalars(
            select(Offer).where(Offer.store_id == store.id).order_by(Offer.min_total, Offer.id)
        )
    )


@router.post(
    "/stores/{store_id}/offers", response_model=OfferOut, status_code=status.HTTP_201_CREATED
)
def create_offer(
    store_id: int,
    data: OfferIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Offer:
    store = get_store_for_user(db, store_id, user)
    _validate(db, store.id, data)
    offer = Offer(store_id=store.id, **data.model_dump())
    db.add(offer)
    db.commit()
    db.refresh(offer)
    return offer


@router.put("/offers/{offer_id}", response_model=OfferOut)
def update_offer(
    offer_id: int,
    data: OfferIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Offer:
    offer = get_offer_for_user(db, offer_id, user)
    _validate(db, offer.store_id, data)
    for key, value in data.model_dump().items():
        setattr(offer, key, value)
    db.commit()
    db.refresh(offer)
    return offer


@router.delete("/offers/{offer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_offer(
    offer_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    offer = get_offer_for_user(db, offer_id, user)
    db.delete(offer)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
