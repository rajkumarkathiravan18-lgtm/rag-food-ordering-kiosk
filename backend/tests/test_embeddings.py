import logging
import math
from types import SimpleNamespace

import pytest

from app.config import EMBEDDING_DIM, settings
from app.services import embeddings
from app.services.embeddings import HashEmbedder, VoyageEmbedder, content_hash, get_embedder, label


def cos(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))


def test_hash_embedder_deterministic_and_normalised():
    e = HashEmbedder()
    a = e.embed_query("Paneer Crunch Burger with mint mayo")
    b = HashEmbedder().embed_documents(["Paneer Crunch Burger with mint mayo"])[0]
    assert a == b and len(a) == EMBEDDING_DIM == e.dim
    assert math.isclose(math.sqrt(sum(v * v for v in a)), 1.0, rel_tol=1e-9)
    assert e.semantic is False and label(e) == "hash:v1"


def test_hash_embedder_empty_text_is_zero_vector():
    v = HashEmbedder().embed_query("the and of")
    assert not any(v) and embeddings.is_zero(v)


def test_synonyms_bring_fizzy_close_to_cola():
    e = HashEmbedder()
    q = e.embed_query("fizzy drink")
    cola = e.embed_query("Cola Medium chilled drink")
    cake = e.embed_query("Choco Lava Cake warm molten centre")
    assert cos(q, cola) > 0.3 > cos(q, cake)
    assert cos(e.embed_query("kuch meetha"), e.embed_query("sweet dessert")) > 0.5
    assert cos(e.embed_query("cheesy"), e.embed_query("cheese slice")) > 0.5


def test_content_hash():
    assert content_hash("a") == content_hash("a") != content_hash("b")
    assert len(content_hash("x")) == 64


class FakeVoyageClient:
    instances: list["FakeVoyageClient"] = []

    def __init__(self, api_key=None, max_retries=0, timeout=None):
        self.kwargs = {"api_key": api_key, "max_retries": max_retries, "timeout": timeout}
        self.calls = []
        FakeVoyageClient.instances.append(self)

    def embed(self, texts, model=None, input_type=None, output_dimension=None):
        self.calls.append(
            {"n": len(texts), "model": model, "input_type": input_type, "dim": output_dimension}
        )
        return SimpleNamespace(embeddings=HashEmbedder().embed_documents(texts))


@pytest.fixture
def fake_voyage(monkeypatch):
    FakeVoyageClient.instances = []
    monkeypatch.setattr(embeddings.voyageai, "Client", FakeVoyageClient)
    return FakeVoyageClient


def test_voyage_embedder_batches_and_params(fake_voyage):
    e = VoyageEmbedder("key-123", "voyage-3.5-lite")
    out = e.embed_documents([f"text {i}" for i in range(300)])
    client = fake_voyage.instances[0]
    assert len(out) == 300 and client.kwargs == {
        "api_key": "key-123",
        "max_retries": 1,
        "timeout": 10.0,
    }
    assert [c["n"] for c in client.calls] == [128, 128, 44]
    assert all(
        c["input_type"] == "document" and c["dim"] == 512 and c["model"] == "voyage-3.5-lite"
        for c in client.calls
    )
    q = e.embed_query("fizzy")
    assert len(q) == 512 and client.calls[-1]["input_type"] == "query"
    assert e.embed_documents([]) == [] and e.semantic is True


def test_voyage_wrong_shape_raises(monkeypatch):
    class Bad(FakeVoyageClient):
        def embed(self, texts, **kw):
            return SimpleNamespace(embeddings=[[0.1, 0.2]])

    monkeypatch.setattr(embeddings.voyageai, "Client", Bad)
    with pytest.raises(ValueError):
        VoyageEmbedder("k", "m").embed_documents(["a"])


def test_provider_selection(monkeypatch, fake_voyage, caplog):
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "auto")
    assert get_embedder().provider == "hash"
    monkeypatch.setattr(settings, "VOYAGE_API_KEY", "k")
    e = get_embedder()
    assert e.provider == "voyage" and e.model == "voyage-3.5-lite" and get_embedder() is e
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "hash")
    assert get_embedder().provider == "hash"
    caplog.set_level(logging.WARNING)
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "voyage")
    monkeypatch.setattr(settings, "VOYAGE_API_KEY", "")
    assert get_embedder().provider == "hash"
    get_embedder()
    assert sum("VOYAGE_API_KEY is empty" in m for m in caplog.messages) == 1  # warned once
    monkeypatch.setattr(settings, "EMBEDDINGS_PROVIDER", "bogus")
    assert get_embedder().provider == "hash"
