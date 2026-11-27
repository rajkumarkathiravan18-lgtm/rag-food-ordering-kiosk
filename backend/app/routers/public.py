"""Public endpoints (no auth): the counter TV board."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.exceptions import NotFoundError
from app.models import Store
from app.schemas.order import Board
from app.services import orders

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/stores/{slug}/board", response_model=Board)
def store_board(slug: str, db: Session = Depends(get_db)) -> Board:
    store = db.scalar(select(Store).where(Store.slug == slug.lower()))
    if store is None:
        raise NotFoundError("Store")
    return orders.board(db, store)
