"""Authentication dependencies: JWT users, roles and kiosk device keys."""

import threading
import time
from collections import deque
from datetime import UTC, datetime

from fastapi import Depends, Header
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.auth.jwt import decode_token
from app.auth.kiosk_keys import parse_device_key, secret_matches
from app.config import settings
from app.database import get_db
from app.exceptions import AppException, ForbiddenError, UnauthorizedError
from app.models import Kiosk, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def get_current_user(
    token: str | None = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    if not token:
        raise UnauthorizedError()
    payload = decode_token(token)
    if not payload or payload.get("type") != "access" or not str(payload.get("sub", "")).isdigit():
        raise UnauthorizedError("Invalid or expired token", "INVALID_TOKEN")
    user = db.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        raise UnauthorizedError("Invalid or expired token", "INVALID_TOKEN")
    return user


def require_owner(user: User = Depends(get_current_user)) -> User:
    if user.role != "owner":
        raise ForbiddenError("Only store owners can do this")
    return user


class RateLimiter:
    """Sliding one-minute window per key (in-memory, per process)."""

    def __init__(self) -> None:
        self._hits: dict[int, deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: int, limit: int) -> bool:
        now = time.monotonic()
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and now - q[0] >= 60:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


kiosk_rate_limiter = RateLimiter()


def get_kiosk(
    x_kiosk_key: str | None = Header(default=None, alias="X-Kiosk-Key"),
    db: Session = Depends(get_db),
) -> Kiosk:
    invalid = UnauthorizedError(
        "This kiosk's device key is missing or invalid", "KIOSK_KEY_INVALID"
    )
    parsed = parse_device_key(x_kiosk_key)
    if parsed is None:
        raise invalid
    kiosk_id, secret = parsed
    kiosk = db.get(Kiosk, kiosk_id)
    if kiosk is None or not kiosk.is_active or not secret_matches(secret, kiosk.key_hash):
        raise invalid
    if not kiosk_rate_limiter.hit(kiosk.id, settings.KIOSK_RATE_LIMIT_PER_MINUTE):
        raise AppException("Too many requests, please slow down", "RATE_LIMITED", 429)
    kiosk.last_seen_at = datetime.now(UTC)
    db.commit()
    return kiosk
