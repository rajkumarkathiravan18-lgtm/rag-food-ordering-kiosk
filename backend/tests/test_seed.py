import logging

from app import seed
from app.auth.kiosk_keys import parse_device_key
from tests.helpers import API


def test_seed_is_idempotent(client, tmp_path, caplog):
    key_file = tmp_path / ".demo-kiosk-key"
    caplog.set_level(logging.INFO, logger="app.seed")
    key1 = seed.run(key_file=key_file)
    assert key_file.read_text().strip() == key1
    assert parse_device_key(key1) is not None
    assert any("Kiosk URL" in m and "/k/demo?key=" in m for m in caplog.messages)
    key2 = seed.run(key_file=key_file)
    assert key2 == key1  # same kiosk, key file still valid
    r = client.get(f"{API}/kiosk/config", headers={"X-Kiosk-Key": key1})
    assert r.status_code == 200 and len(r.json()["items"]) == 42
    # lost key file -> key rotated and re-written
    key_file.unlink()
    key3 = seed.run(key_file=key_file)
    assert key3 != key1 and key_file.exists()
    headers = {
        "Authorization": "Bearer "
        + client.post(
            f"{API}/auth/login", data={"username": seed.DEMO_EMAIL, "password": seed.DEMO_PASSWORD}
        ).json()["access_token"]
    }
    stores = client.get(f"{API}/stores", headers=headers).json()
    assert [s["slug"] for s in stores] == ["demo"]
    assert len(client.get(f"{API}/stores/{stores[0]['id']}/kiosks", headers=headers).json()) == 1
