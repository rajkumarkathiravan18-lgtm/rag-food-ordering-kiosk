"""Test helpers: API wrapper and in-memory demo catalog."""

from typing import Any

from fastapi.testclient import TestClient

from app.services.pricing import Catalog, CatalogItem, CatalogOffer
from app.services.seed_data import DEMO_ITEMS, DEMO_OFFERS

API = "/api/v1"


class Api:
    def __init__(self, client: TestClient) -> None:
        self.c = client

    def owner(self, email: str, password: str = "password123") -> dict[str, Any]:
        r = self.c.post(
            f"{API}/auth/register",
            json={"email": email, "password": password, "full_name": "Owner"},
        )
        assert r.status_code == 201, r.text
        return {**r.json(), "headers": self.login(email, password)}

    def login(self, email: str, password: str = "password123") -> dict[str, str]:
        r = self.c.post(f"{API}/auth/login", data={"username": email, "password": password})
        assert r.status_code == 200, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    def store(
        self, headers: dict[str, str], slug: str = "my-store", **extra: Any
    ) -> dict[str, Any]:
        r = self.c.post(
            f"{API}/stores", json={"name": "Store", "slug": slug, **extra}, headers=headers
        )
        assert r.status_code == 201, r.text
        return r.json()

    def kiosk(self, headers: dict[str, str], store_id: int, name: str = "K1") -> dict[str, Any]:
        r = self.c.post(f"{API}/stores/{store_id}/kiosks", json={"name": name}, headers=headers)
        assert r.status_code == 201, r.text
        return r.json()

    def demo_store(self, owner: dict[str, Any], slug: str = "demo-store") -> dict[str, Any]:
        h = owner["headers"]
        store = self.store(h, slug=slug)
        r = self.c.post(f"{API}/stores/{store['id']}/seed-demo", headers=h)
        assert r.status_code == 200, r.text
        kiosk = self.kiosk(h, store["id"])
        items = self.c.get(f"{API}/stores/{store['id']}/items", headers=h).json()
        offers = self.c.get(f"{API}/stores/{store['id']}/offers", headers=h).json()
        return {
            "store": store,
            "kiosk": kiosk,
            "kh": {"X-Kiosk-Key": kiosk["device_key"]},
            "headers": h,
            "items": {i["name"]: i for i in items},
            "offers": offers,
        }


def demo_catalog(gst_rate: float = 0.05, unavailable: set[str] | None = None) -> Catalog:
    unavailable = unavailable or set()
    items = [
        CatalogItem(
            id=i + 1,
            name=d["name"],
            category=d["category"],
            price=float(d["price"]),
            mrp=float(d["mrp"]) if d["mrp"] is not None else None,
            is_veg=d["is_veg"],
            serves=float(d["serves"]),
            drinks=d["drinks"],
            sides=float(d["sides"]),
            desserts=d["desserts"],
            spice_level=d["spice_level"],
            kcal=d["kcal"],
            protein_g=d["protein_g"],
            tag=d["tag"],
            is_available=d["key"] not in unavailable,
            description=d["description"],
        )
        for i, d in enumerate(DEMO_ITEMS)
    ]
    key_to_id = {d["key"]: i + 1 for i, d in enumerate(DEMO_ITEMS)}
    offers = [
        CatalogOffer(
            id=j + 1,
            title=o["title"],
            min_total=float(o["min_total"]),
            gift_item_id=key_to_id[o["gift_key"]],
            gift_qty=o["gift_qty"],
            per_member=o["per_member"],
        )
        for j, o in enumerate(DEMO_OFFERS)
    ]
    return Catalog(items=items, offers=offers, gst_rate=gst_rate, points_per_rupee=0.1)


def demo_id(key: str) -> int:
    return next(i + 1 for i, d in enumerate(DEMO_ITEMS) if d["key"] == key)
