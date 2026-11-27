"""Kiosk device keys: "<kiosk_id>.<secret>", stored as sha256 hex of the secret."""

import hmac
import secrets

from app.auth.jwt import sha256_hex


def generate_secret() -> tuple[str, str]:
    """Return (secret, sha256 hex hash)."""
    secret = secrets.token_urlsafe(24)
    return secret, sha256_hex(secret)


def format_device_key(kiosk_id: int, secret: str) -> str:
    return f"{kiosk_id}.{secret}"


def parse_device_key(header: str | None) -> tuple[int, str] | None:
    if not header or "." not in header:
        return None
    kiosk_part, _, secret = header.strip().partition(".")
    if not kiosk_part.isdigit() or not secret:
        return None
    return int(kiosk_part), secret


def secret_matches(secret: str, key_hash: str) -> bool:
    return hmac.compare_digest(sha256_hex(secret), key_hash)
