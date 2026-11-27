"""User registration, login and refresh-token rotation."""

import logging
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.jwt import (
    create_access_token,
    hash_password,
    new_refresh_token,
    sha256_hex,
    verify_password,
)
from app.exceptions import ConflictError, UnauthorizedError
from app.models import RefreshToken, User
from app.schemas.auth import TokenPair

logger = logging.getLogger(__name__)


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.lower()))


def create_user(
    db: Session,
    email: str,
    password: str | None,
    full_name: str | None,
    role: str = "owner",
    store_id: int | None = None,
    google_id: str | None = None,
) -> User:
    if get_user_by_email(db, email):
        raise ConflictError("An account with this email already exists", "EMAIL_TAKEN")
    user = User(
        email=email.lower(),
        hashed_password=hash_password(password) if password else None,
        full_name=full_name,
        role=role,
        store_id=store_id,
        google_id=google_id,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("Created %s user id=%s", role, user.id)
    return user


def authenticate(db: Session, email: str, password: str) -> User:
    user = get_user_by_email(db, email)
    if not user or not user.is_active or not verify_password(password, user.hashed_password):
        raise UnauthorizedError("Incorrect email or password", "INVALID_CREDENTIALS")
    return user


def issue_tokens(db: Session, user: User) -> TokenPair:
    raw, token_hash, expires = new_refresh_token()
    db.add(RefreshToken(user_id=user.id, token_hash=token_hash, expires_at=expires, revoked=False))
    db.commit()
    return TokenPair(access_token=create_access_token(user.id), refresh_token=raw)


def rotate_refresh_token(db: Session, raw: str) -> TokenPair:
    invalid = UnauthorizedError("Refresh token is invalid or expired", "INVALID_REFRESH_TOKEN")
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256_hex(raw)))
    if row is None or row.revoked or row.expires_at <= datetime.now(UTC):
        raise invalid
    user = db.get(User, row.user_id)
    if user is None or not user.is_active:
        raise invalid
    row.revoked = True
    db.commit()
    return issue_tokens(db, user)


def revoke_refresh_token(db: Session, raw: str) -> None:
    row = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == sha256_hex(raw)))
    if row is not None and not row.revoked:
        row.revoked = True
        db.commit()


def google_login(db: Session, google_id: str, email: str, full_name: str | None) -> User:
    user = db.scalar(select(User).where(User.google_id == google_id))
    if user is None:
        user = get_user_by_email(db, email)
        if user is not None:
            user.google_id = google_id
            db.commit()
        else:
            user = create_user(db, email, None, full_name, role="owner", google_id=google_id)
    if not user.is_active:
        raise UnauthorizedError("This account is disabled", "ACCOUNT_DISABLED")
    return user
