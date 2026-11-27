import pytest

from app.config import settings
from tests.helpers import API


@pytest.mark.parametrize(
    "header",
    [None, "", "garbage", "abc.def", "999.secret", "1.", ".secret"],
)
def test_bad_keys_rejected(client, demo, header):
    headers = {} if header is None else {"X-Kiosk-Key": header}
    r = client.get(f"{API}/kiosk/config", headers=headers)
    assert r.status_code == 401
    assert r.json()["code"] == "KIOSK_KEY_INVALID"


def test_wrong_secret_and_inactive(client, demo):
    kid = demo["kiosk"]["id"]
    r = client.get(f"{API}/kiosk/config", headers={"X-Kiosk-Key": f"{kid}.wrong-secret"})
    assert r.status_code == 401
    client.put(f"{API}/kiosks/{kid}", json={"is_active": False}, headers=demo["headers"])
    r = client.get(f"{API}/kiosk/config", headers=demo["kh"])
    assert r.status_code == 401 and r.json()["code"] == "KIOSK_KEY_INVALID"


def test_rotated_key_invalidates_old(client, demo):
    kid = demo["kiosk"]["id"]
    new = client.post(f"{API}/kiosks/{kid}/rotate-key", headers=demo["headers"]).json()
    assert client.get(f"{API}/kiosk/config", headers=demo["kh"]).status_code == 401
    r = client.get(f"{API}/kiosk/config", headers={"X-Kiosk-Key": new["device_key"]})
    assert r.status_code == 200


def test_valid_key_updates_last_seen_and_config_shape(client, demo):
    r = client.get(f"{API}/kiosk/config", headers=demo["kh"])
    assert r.status_code == 200
    cfg = r.json()
    assert cfg["store"] == {
        "name": "Store",
        "slug": "demo-store",
        "brand_color": "#F2A007",
        "logo_url": None,
        "gst_rate": 0.05,
        "idle_reset_seconds": 150,
        "points_per_rupee": 0.1,
    }
    assert len(cfg["categories"]) == 10 and len(cfg["items"]) == 42 and len(cfg["offers"]) == 3
    kiosks = client.get(
        f"{API}/stores/{demo['store']['id']}/kiosks", headers=demo["headers"]
    ).json()
    assert kiosks[0]["last_seen_at"] is not None


def test_rate_limit(client, demo, monkeypatch):
    monkeypatch.setattr(settings, "KIOSK_RATE_LIMIT_PER_MINUTE", 3)
    for _ in range(3):
        assert client.get(f"{API}/kiosk/config", headers=demo["kh"]).status_code == 200
    r = client.get(f"{API}/kiosk/config", headers=demo["kh"])
    assert r.status_code == 429 and r.json()["code"] == "RATE_LIMITED"
