"""Store analytics (owner)."""

from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.dependencies import get_store_for_user
from app.exceptions import BadRequestError
from app.models import User
from app.schemas.analytics import Analytics
from app.services.analytics import store_analytics
from app.services.timeutil import today_local

router = APIRouter(tags=["analytics"])
MAX_RANGE_DAYS = 366


@router.get("/stores/{store_id}/analytics", response_model=Analytics)
def analytics(
    store_id: int,
    from_: date | None = Query(default=None, alias="from"),
    to: date | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Analytics:
    store = get_store_for_user(db, store_id, user)
    end = to or today_local()
    start = from_ or (end - timedelta(days=6))
    if start > end:
        raise BadRequestError("'from' must be on or before 'to'", "BAD_DATE_RANGE")
    if (end - start).days >= MAX_RANGE_DAYS:
        raise BadRequestError("Date range is too long (max 1 year)", "BAD_DATE_RANGE")
    return store_analytics(db, store.id, start, end)
