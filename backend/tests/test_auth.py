from app.config import settings
from tests.helpers import API


def test_register_login_me(api, client):
    r = client.post(
        f"{API}/auth/register",
        json={"email": "A@Example.com", "password": "password123", "full_name": "A"},
    )
    assert r.status_code == 201
    body = r.json()
    assert body["role"] == "owner" and body["store_id"] is None and body["email"] == "a@example.com"
    assert set(body) == {"id", "email", "full_name", "role", "store_id", "is_active", "created_at"}
    headers = api.login("a@example.com")
    me = client.get(f"{API}/auth/me", headers=headers)
    assert me.status_code == 200 and me.json()["email"] == "a@example.com"


def test_register_duplicate_and_validation(client, owner):
    r = client.post(
        f"{API}/auth/register", json={"email": "owner@example.com", "password": "password123"}
    )
    assert r.status_code == 409 and r.json()["code"] == "EMAIL_TAKEN"
    r = client.post(f"{API}/auth/register", json={"email": "x@example.com", "password": "short"})
    assert r.status_code == 400 and r.json()["code"] == "VALIDATION_ERROR"
    r = client.post(f"{API}/auth/register", json={"email": "nope", "password": "password123"})
    assert r.status_code == 400


def test_login_wrong_password(client, owner):
    r = client.post(f"{API}/auth/login", data={"username": "owner@example.com", "password": "bad"})
    assert r.status_code == 401
    assert r.json() == {"detail": "Incorrect email or password", "code": "INVALID_CREDENTIALS"}


def test_me_requires_token(client):
    r = client.get(f"{API}/auth/me")
    assert r.status_code == 401 and r.json()["code"] == "UNAUTHORIZED"
    r = client.get(f"{API}/auth/me", headers={"Authorization": "Bearer garbage"})
    assert r.status_code == 401 and r.json()["code"] == "INVALID_TOKEN"


def test_refresh_rotates_and_logout_revokes(client, owner):
    r = client.post(
        f"{API}/auth/login", data={"username": "owner@example.com", "password": "password123"}
    )
    pair = r.json()
    assert pair["token_type"] == "bearer"
    r2 = client.post(f"{API}/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert r2.status_code == 200
    new = r2.json()
    assert new["refresh_token"] != pair["refresh_token"]
    # old token was revoked by rotation
    r3 = client.post(f"{API}/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert r3.status_code == 401 and r3.json()["code"] == "INVALID_REFRESH_TOKEN"
    assert (
        client.post(f"{API}/auth/logout", json={"refresh_token": new["refresh_token"]}).status_code
        == 204
    )
    r4 = client.post(f"{API}/auth/refresh", json={"refresh_token": new["refresh_token"]})
    assert r4.status_code == 401
    # logout with an unknown token is still 204
    assert client.post(f"{API}/auth/logout", json={"refresh_token": "nope"}).status_code == 204


def test_refresh_token_cannot_be_used_as_access(client, owner):
    pair = client.post(
        f"{API}/auth/login", data={"username": "owner@example.com", "password": "password123"}
    ).json()
    r = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {pair['refresh_token']}"})
    assert r.status_code == 401


def test_inactive_user_rejected(client, owner, db):
    from app.models import User

    user = db.get(User, owner["id"])
    user.is_active = False
    db.commit()
    assert client.get(f"{API}/auth/me", headers=owner["headers"]).status_code == 401
    r = client.post(
        f"{API}/auth/login", data={"username": "owner@example.com", "password": "password123"}
    )
    assert r.status_code == 401


def test_google_disabled(client):
    r = client.get(f"{API}/auth/google", follow_redirects=False)
    assert r.status_code == 503 and r.json()["code"] == "OAUTH_DISABLED"
    r = client.get(f"{API}/auth/google/callback?code=x&state=y", follow_redirects=False)
    assert r.status_code == 503


def test_google_flow(client, monkeypatch, db):
    from app.auth import oauth
    from app.models import User

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cid")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "secret")
    r = client.get(f"{API}/auth/google", follow_redirects=False)
    assert r.status_code == 307
    loc = r.headers["location"]
    assert loc.startswith("https://accounts.google.com/") and "client_id=cid" in loc
    state = loc.split("state=")[1].split("&")[0]

    async def fake_exchange(code):
        return {"access_token": "g-token"}

    async def fake_userinfo(token):
        return {"sub": "g-123", "email": "g@example.com", "email_verified": True, "name": "G"}

    monkeypatch.setattr(oauth, "exchange_code", fake_exchange)
    monkeypatch.setattr(oauth, "fetch_userinfo", fake_userinfo)
    r = client.get(
        f"{API}/auth/google/callback",
        params={"code": "abc", "state": state},
        follow_redirects=False,
    )
    assert r.status_code == 307
    loc = r.headers["location"]
    assert (
        loc.startswith(f"{settings.FRONTEND_URL}/oauth#access_token=") and "refresh_token=" in loc
    )
    user = db.query(User).filter_by(email="g@example.com").one()
    assert user.google_id == "g-123" and user.role == "owner" and user.hashed_password is None
    # second login links to the same user
    r = client.get(
        f"{API}/auth/google/callback",
        params={"code": "abc", "state": state},
        follow_redirects=False,
    )
    assert "access_token=" in r.headers["location"]
    assert db.query(User).filter_by(email="g@example.com").count() == 1


def test_google_callback_errors(client, monkeypatch):
    from app.auth import oauth

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cid")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "secret")
    r = client.get(f"{API}/auth/google/callback?code=abc&state=bad", follow_redirects=False)
    assert r.status_code == 307 and "error=invalid_request" in r.headers["location"]

    state = (
        client.get(f"{API}/auth/google", follow_redirects=False)
        .headers["location"]
        .split("state=")[1]
        .split("&")[0]
    )

    async def boom(code):
        raise RuntimeError("network")

    monkeypatch.setattr(oauth, "exchange_code", boom)
    r = client.get(
        f"{API}/auth/google/callback",
        params={"code": "abc", "state": state},
        follow_redirects=False,
    )
    assert "error=oauth_failed" in r.headers["location"]

    async def ok(code):
        return {"access_token": "t"}

    async def unverified(token):
        return {"sub": "1", "email": "u@example.com", "email_verified": False}

    monkeypatch.setattr(oauth, "exchange_code", ok)
    monkeypatch.setattr(oauth, "fetch_userinfo", unverified)
    r = client.get(
        f"{API}/auth/google/callback",
        params={"code": "abc", "state": state},
        follow_redirects=False,
    )
    assert "error=email_not_verified" in r.headers["location"]


def test_google_links_existing_email(client, monkeypatch, owner, db):
    from app.auth import oauth
    from app.models import User

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cid")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "secret")
    state = (
        client.get(f"{API}/auth/google", follow_redirects=False)
        .headers["location"]
        .split("state=")[1]
        .split("&")[0]
    )

    async def ok(code):
        return {"access_token": "t"}

    async def info(token):
        return {"sub": "g-9", "email": "owner@example.com", "email_verified": True}

    monkeypatch.setattr(oauth, "exchange_code", ok)
    monkeypatch.setattr(oauth, "fetch_userinfo", info)
    r = client.get(
        f"{API}/auth/google/callback",
        params={"code": "abc", "state": state},
        follow_redirects=False,
    )
    assert "access_token=" in r.headers["location"]
    db.expire_all()
    assert db.get(User, owner["id"]).google_id == "g-9"


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}
