"""Auth endpoints: register, login, refresh, logout, me, Google OAuth."""

import logging
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Response, status
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.auth import oauth
from app.auth.dependencies import get_current_user
from app.auth.jwt import create_signed_state, decode_token
from app.config import settings
from app.database import get_db
from app.exceptions import AppException
from app.models import User
from app.schemas.auth import RefreshRequest, RegisterRequest, TokenPair, UserOut
from app.services import auth_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(data: RegisterRequest, db: Session = Depends(get_db)) -> User:
    return auth_service.create_user(db, data.email, data.password, data.full_name, role="owner")


@router.post("/login", response_model=TokenPair)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)) -> TokenPair:
    user = auth_service.authenticate(db, form.username, form.password)
    return auth_service.issue_tokens(db, user)


@router.post("/refresh", response_model=TokenPair)
def refresh(data: RefreshRequest, db: Session = Depends(get_db)) -> TokenPair:
    return auth_service.rotate_refresh_token(db, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(data: RefreshRequest, db: Session = Depends(get_db)) -> Response:
    auth_service.revoke_refresh_token(db, data.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.get("/google")
def google_start() -> RedirectResponse:
    if not settings.google_enabled:
        raise AppException("Google sign-in is not configured", "OAUTH_DISABLED", 503)
    state = create_signed_state("oauth_state")
    return RedirectResponse(oauth.google_authorize_url(state), status_code=307)


def _frontend_redirect(fragment: dict[str, str]) -> RedirectResponse:
    url = f"{settings.FRONTEND_URL.rstrip('/')}/oauth#{urlencode(fragment)}"
    return RedirectResponse(url, status_code=307)


@router.get("/google/callback")
async def google_callback(
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
) -> RedirectResponse:
    if not settings.google_enabled:
        raise AppException("Google sign-in is not configured", "OAUTH_DISABLED", 503)
    payload = decode_token(state) if state else None
    if error or not code or not payload or payload.get("type") != "oauth_state":
        return _frontend_redirect({"error": error or "invalid_request"})
    try:
        tokens = await oauth.exchange_code(code)
        info = await oauth.fetch_userinfo(str(tokens.get("access_token", "")))
    except Exception:
        logger.warning("Google OAuth exchange failed")
        return _frontend_redirect({"error": "oauth_failed"})
    google_id = str(info.get("sub") or info.get("id") or "")
    email = str(info.get("email") or "")
    if not google_id or not email or info.get("email_verified") is False:
        return _frontend_redirect({"error": "email_not_verified"})
    try:
        user = auth_service.google_login(db, google_id, email, info.get("name"))
    except AppException as exc:
        return _frontend_redirect({"error": exc.code.lower()})
    pair = auth_service.issue_tokens(db, user)
    return _frontend_redirect(
        {"access_token": pair.access_token, "refresh_token": pair.refresh_token}
    )
