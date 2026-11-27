"""Kiosk device API (header X-Kiosk-Key)."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_kiosk
from app.database import get_db
from app.guardrails import PLAN_MAX_CHARS, check_input
from app.models import Kiosk, Store
from app.schemas.kiosk import (
    ChooseTrayIn,
    KioskConfig,
    ParseRequest,
    PlannerInputs,
    PlanRequestIn,
    PlanResponse,
    Quote,
    QuoteRequest,
)
from app.schemas.order import OrderCreate, OrderOut
from app.schemas.search import SearchAddedIn, SearchRequest, SearchResponse
from app.services import kiosk_service, orders, search_service
from app.services.pricing import compute_quote, load_catalog, merge_lines
from app.services.text_parser import parse_text

router = APIRouter(prefix="/kiosk", tags=["kiosk"])


def _store(db: Session, kiosk: Kiosk) -> Store:
    store = db.get(Store, kiosk.store_id)
    assert store is not None  # FK guarantees it
    return store


@router.get("/config", response_model=KioskConfig)
def config(kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)) -> KioskConfig:
    return kiosk_service.kiosk_config(db, _store(db, kiosk))


@router.post("/parse", response_model=PlannerInputs)
def parse(data: ParseRequest, kiosk: Kiosk = Depends(get_kiosk)) -> PlannerInputs:
    # PII is redacted before parsing; injection text is harmless to the regex parser.
    return parse_text(check_input(data.text, PLAN_MAX_CHARS).text)


@router.post("/plan", response_model=PlanResponse)
async def plan(
    data: PlanRequestIn, kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)
) -> PlanResponse:
    return await kiosk_service.make_plan(db, _store(db, kiosk), kiosk, data)


@router.post("/plan/{plan_id}/choose", status_code=status.HTTP_204_NO_CONTENT)
def choose(
    plan_id: int,
    data: ChooseTrayIn,
    kiosk: Kiosk = Depends(get_kiosk),
    db: Session = Depends(get_db),
) -> Response:
    kiosk_service.choose_tray(db, kiosk, plan_id, data.tray_index)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/quote", response_model=Quote)
def quote(
    data: QuoteRequest, kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)
) -> Quote:
    catalog = load_catalog(db, _store(db, kiosk))
    cart = merge_lines((ln.item_id, ln.qty) for ln in data.lines)
    return compute_quote(catalog, cart, data.people, data.budget)


@router.post("/orders", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def place_order(
    data: OrderCreate, kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)
) -> OrderOut:
    order = orders.place_order(db, _store(db, kiosk), kiosk, data)
    return orders.order_to_out(order)


@router.get("/orders/{token}", response_model=OrderOut)
def get_order(
    token: str, kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)
) -> OrderOut:
    return orders.order_to_out(orders.get_today_order_by_token(db, kiosk.store_id, token))


@router.post("/search", response_model=SearchResponse)
async def search(
    data: SearchRequest, kiosk: Kiosk = Depends(get_kiosk), db: Session = Depends(get_db)
) -> SearchResponse:
    return await search_service.search(db, _store(db, kiosk), kiosk, data.query, data.people)


@router.post("/search/{search_id}/added", status_code=status.HTTP_204_NO_CONTENT)
def search_added(
    search_id: int,
    data: SearchAddedIn,
    kiosk: Kiosk = Depends(get_kiosk),
    db: Session = Depends(get_db),
) -> Response:
    search_service.record_added(db, kiosk, search_id, data.item_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
