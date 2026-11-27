import pytest

from app.models import ItemEmbedding, KbChunk, KbDocument, SearchQuery
from app.services import embeddings
from tests.helpers import API


def _pdf(text: str) -> bytes:
    stream = f"BT /F1 18 Tf 10 50 Td ({text}) Tj ET".encode()
    objs = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 144]/Contents 4 0 R"
        b"/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length " + str(len(stream)).encode() + b">>stream\n" + stream + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out = b"%PDF-1.4\n"
    offsets = []
    for i, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += f"{i} 0 obj".encode() + body + b"endobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer<</Size {len(objs) + 1}/Root 1 0 R>>\nstartxref\n{xref}\n%%EOF".encode()
    return out


def test_demo_seed_creates_documents_and_index(client, demo, db):
    sid = demo["store"]["id"]
    docs = client.get(f"{API}/stores/{sid}/knowledge", headers=demo["headers"]).json()
    assert [d["title"] for d in docs] == [
        "Opening hours & contact",
        "Allergen guide",
        "Jain & vegetarian options",
        "Payments & billing",
        "Offer terms",
        "Takeaway & packaging",
    ]
    assert all(d["body"].startswith("Sample information for the demo store.") for d in docs)
    assert all(d["chunk_count"] >= 1 and d["indexed_chunks"] == d["chunk_count"] for d in docs)
    assert set(docs[0]) == {
        "id",
        "store_id",
        "title",
        "kind",
        "body",
        "is_active",
        "source_filename",
        "chunk_count",
        "indexed_chunks",
        "updated_at",
    }
    status = client.get(f"{API}/stores/{sid}/knowledge/status", headers=demo["headers"]).json()
    assert status["embedder"] == {"provider": "hash", "model": "v1", "dim": 512, "semantic": False}
    assert status["items_total"] == status["items_indexed"] == 42
    assert status["documents"] == 6 and status["chunks_total"] == status["chunks_indexed"] > 0
    items = demo["items"]
    paneer = client.get(
        f"{API}/items/{items['Paneer Crunch Burger']['id']}", headers=demo["headers"]
    ).json()
    assert (
        paneer["allergens"] == ["milk", "gluten", "onion_garlic"]
        and "egg-free" in paneer["ingredients"]
    )


def test_document_crud_rechunks_and_cascades(client, demo, db):
    sid, h = demo["store"]["id"], demo["headers"]
    body = "Parking:\nFree parking behind the store.\n\nWifi:\nAsk staff for the password."
    r = client.post(
        f"{API}/stores/{sid}/knowledge",
        json={"title": "Parking", "kind": "faq", "body": body},
        headers=h,
    )
    assert r.status_code == 201
    doc = r.json()
    assert doc["is_active"] and doc["source_filename"] is None and doc["chunk_count"] == 1
    r = client.put(
        f"{API}/knowledge/{doc['id']}",
        json={
            "title": "Parking & wifi",
            "kind": "faq",
            "body": body + "\n\nToilets: at the back.",
            "is_active": True,
        },
        headers=h,
    )
    assert (
        r.json()["title"] == "Parking & wifi"
        and r.json()["indexed_chunks"] == r.json()["chunk_count"]
    )
    chunks = db.query(KbChunk).filter_by(document_id=doc["id"]).all()
    assert chunks and all(c.title == "Parking & wifi" for c in chunks)
    # toggling active only does not re-chunk
    ids = sorted(c.id for c in chunks)
    client.put(f"{API}/knowledge/{doc['id']}", json={**r.json(), "is_active": False}, headers=h)
    db.expire_all()
    assert sorted(c.id for c in db.query(KbChunk).filter_by(document_id=doc["id"])) == ids
    assert client.get(f"{API}/knowledge/{doc['id']}", headers=h).json()["is_active"] is False
    assert client.delete(f"{API}/knowledge/{doc['id']}", headers=h).status_code == 204
    assert db.query(KbChunk).filter_by(document_id=doc["id"]).count() == 0
    assert client.get(f"{API}/knowledge/{doc['id']}", headers=h).status_code == 404


def test_document_validation(client, demo):
    sid, h = demo["store"]["id"], demo["headers"]
    for bad in [
        {"title": "", "kind": "faq", "body": "x"},
        {"title": "t", "kind": "recipe", "body": "x"},
        {"title": "t", "kind": "faq", "body": ""},
        {"title": "t", "kind": "faq", "body": "x" * 50001},
    ]:
        r = client.post(f"{API}/stores/{sid}/knowledge", json=bad, headers=h)
        assert r.status_code == 400 and r.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize(
    "name,content,kind,title,expected_title",
    [
        ("delivery_info.txt", b"We deliver within 3 km.", "policy", None, "delivery info"),
        (
            "menu-notes.md",
            b"# Notes\n\nOur chai is masala chai.",
            "other",
            "Chai notes",
            "Chai notes",
        ),
    ],
)
def test_upload_text(client, demo, name, content, kind, title, expected_title):
    data = {"kind": kind} | ({"title": title} if title else {})
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/knowledge/upload",
        files={"file": (name, content, "text/plain")},
        data=data,
        headers=demo["headers"],
    )
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["title"] == expected_title and doc["source_filename"] == name and doc["kind"] == kind
    assert doc["chunk_count"] == 1


def test_upload_pdf(client, demo):
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/knowledge/upload",
        files={"file": ("hours.pdf", _pdf("Closed on Diwali day"), "application/pdf")},
        headers=demo["headers"],
    )
    assert r.status_code == 201, r.text
    assert "Closed on Diwali day" in r.json()["body"]


def test_upload_errors(client, demo):
    url = f"{API}/stores/{demo['store']['id']}/knowledge/upload"
    h = demo["headers"]

    def up(name, content, **data):
        return client.post(url, files={"file": (name, content)}, data=data, headers=h).json()[
            "code"
        ]

    assert up("x.docx", b"hello") == "FILE_TYPE"
    assert up("x.pdf", b"not a pdf") == "FILE_TYPE"
    assert up("big.txt", b"a" * (2 * 1024 * 1024 + 1)) == "FILE_TOO_LARGE"
    assert up("long.txt", b"a " * 30000) == "FILE_TOO_LARGE"
    assert up("empty.txt", b"   \n ") == "FILE_EMPTY"
    assert up("x.txt", b"hi", kind="recipe") == "VALIDATION_ERROR"


def test_permissions(client, demo, api):
    sid = demo["store"]["id"]
    doc_id = client.get(f"{API}/stores/{sid}/knowledge", headers=demo["headers"]).json()[0]["id"]
    client.post(
        f"{API}/stores/{sid}/staff",
        json={"email": "s@example.com", "password": "password123"},
        headers=demo["headers"],
    )
    sh = api.login("s@example.com")
    for method, path in [
        ("get", f"/stores/{sid}/knowledge"),
        ("get", f"/stores/{sid}/knowledge/status"),
        ("post", f"/stores/{sid}/knowledge/reindex"),
        ("get", f"/knowledge/{doc_id}"),
    ]:
        assert getattr(client, method)(API + path, headers=sh).status_code == 403
    bh = api.owner("b@example.com")["headers"]
    assert client.get(f"{API}/knowledge/{doc_id}", headers=bh).status_code == 404
    assert client.get(f"{API}/stores/{sid}/knowledge/status", headers=bh).status_code == 404
    assert (
        client.post(
            f"{API}/stores/{sid}/assistant/preview", json={"query": "x"}, headers=bh
        ).status_code
        == 404
    )


def test_preview_not_logged(client, demo, db):
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/assistant/preview",
        json={"query": "what time do you close?"},
        headers=demo["headers"],
    )
    body = r.json()
    assert r.status_code == 200 and body["search_id"] == 0 and "23:00" in body["answer"]
    assert body["sources"][0]["title"] == "Opening hours & contact"
    assert db.query(SearchQuery).count() == 0
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/assistant/preview",
        json={"query": " "},
        headers=demo["headers"],
    )
    assert r.status_code == 400


def test_reindex_after_provider_switch(client, demo, db, monkeypatch):
    from app.config import settings
    from tests.test_embeddings import FakeVoyageClient

    sid, h = demo["store"]["id"], demo["headers"]
    FakeVoyageClient.instances = []
    monkeypatch.setattr(embeddings.voyageai, "Client", FakeVoyageClient)
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "auto")
    monkeypatch.setattr(settings, "VOYAGE_API_KEY", "test-voyage-key")
    status = client.get(f"{API}/stores/{sid}/knowledge/status", headers=h).json()
    assert status["embedder"]["provider"] == "voyage" and status["embedder"]["semantic"] is True
    assert status["items_indexed"] == 0 and status["chunks_indexed"] == 0  # stale for voyage
    body = client.post(f"{API}/kiosk/search", json={"query": "cola"}, headers=demo["kh"]).json()
    assert body["retrieval"]["mode"] == "keyword"  # no vectors for the current provider yet
    r = client.post(f"{API}/stores/{sid}/knowledge/reindex", headers=h).json()
    assert r["items"] == 42 and r["chunks"] > 0 and r["embedder"] == "voyage:voyage-3.5-lite"
    assert client.post(f"{API}/stores/{sid}/knowledge/reindex", headers=h).json()["items"] == 0
    status = client.get(f"{API}/stores/{sid}/knowledge/status", headers=h).json()
    assert status["items_indexed"] == 42 and status["chunks_indexed"] == status["chunks_total"]
    assert db.query(ItemEmbedding).filter_by(embed_provider="voyage").count() == 42
    body = client.post(
        f"{API}/kiosk/search", json={"query": "fizzy drink"}, headers=demo["kh"]
    ).json()
    assert body["retrieval"] == {"mode": "hybrid", "embedder": "voyage:voyage-3.5-lite"}


def test_reindex_failure_returns_503(client, demo, monkeypatch):
    def boom(self, texts):
        raise RuntimeError("down")

    # make something stale first
    item = demo["items"]["Cola · Medium"]
    monkeypatch.setattr(embeddings.HashEmbedder, "embed_documents", boom)
    client.put(
        f"{API}/items/{item['id']}",
        json={**item, "description": "Ice cold"},
        headers=demo["headers"],
    )
    r = client.post(
        f"{API}/stores/{demo['store']['id']}/knowledge/reindex", headers=demo["headers"]
    )
    assert r.status_code == 503 and r.json()["code"] == "EMBEDDINGS_UNAVAILABLE"


def test_inactive_documents_are_not_searched(client, demo, db):
    doc = db.query(KbDocument).filter_by(title="Opening hours & contact").one()
    client.put(
        f"{API}/knowledge/{doc.id}",
        json={"title": doc.title, "kind": doc.kind, "body": doc.body, "is_active": False},
        headers=demo["headers"],
    )
    body = client.post(
        f"{API}/kiosk/search", json={"query": "what time do you close?"}, headers=demo["kh"]
    ).json()
    assert all(s["title"] != "Opening hours & contact" for s in body["sources"])
