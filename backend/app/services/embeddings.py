"""Text embeddings for hybrid search.

Providers (EMBEDDINGS_PROVIDER):
- ``voyage``: Voyage AI (``voyageai`` SDK), multilingual, semantic. Needs VOYAGE_API_KEY.
- ``hash``: built-in, offline and deterministic. Signed feature hashing (blake2b) of word
  unigrams, word bigrams and character 3-grams after the BM25 normalisation and
  synonym/Hinglish expansion. Approximate (``semantic = False``) but works everywhere.
- ``auto`` (default): voyage when a key is set, otherwise hash.
"""

from __future__ import annotations

import hashlib
import logging
import math
from typing import Protocol

import voyageai

from app.config import EMBEDDING_DIM, settings
from app.services.menu_search import STOPWORDS, tokenize

logger = logging.getLogger(__name__)

VOYAGE_BATCH = 128
VOYAGE_TIMEOUT_SECONDS = 10.0
HASH_MODEL = "v1"


class Embedder(Protocol):
    provider: str
    model: str
    dim: int
    semantic: bool
    # cosine similarity below which a vector hit is treated as "not related"
    min_similarity: float

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def label(embedder: Embedder) -> str:
    return f"{embedder.provider}:{embedder.model}"


def is_zero(vector: list[float]) -> bool:
    return not any(vector)


class HashEmbedder:
    provider = "hash"
    model = HASH_MODEL
    dim = EMBEDDING_DIM
    semantic = False
    min_similarity = 0.2

    UNIGRAM_W = 1.0
    BIGRAM_W = 0.5
    TRIGRAM_W = 0.25

    def _features(self, text: str) -> list[tuple[str, float]]:
        toks = [t for t in tokenize(text) if t not in STOPWORDS and len(t) >= 2]
        feats: list[tuple[str, float]] = [(f"w:{t}", self.UNIGRAM_W) for t in toks]
        feats += [(f"b:{a}_{b}", self.BIGRAM_W) for a, b in zip(toks, toks[1:], strict=False)]
        for t in toks:
            padded = f"#{t}#"
            feats += [(f"c:{padded[i : i + 3]}", self.TRIGRAM_W) for i in range(len(padded) - 2)]
        return feats

    def _embed(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        for feat, weight in self._features(text):
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            n = int.from_bytes(digest, "little")
            vec[n % self.dim] += weight if (n >> 32) & 1 else -weight
        norm = math.sqrt(sum(v * v for v in vec))
        return [v / norm for v in vec] if norm else vec

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed(text)


class VoyageEmbedder:
    provider = "voyage"
    dim = EMBEDDING_DIM
    semantic = True
    min_similarity = 0.45

    def __init__(self, api_key: str, model: str) -> None:
        self.model = model
        self._client = voyageai.Client(
            api_key=api_key, max_retries=1, timeout=VOYAGE_TIMEOUT_SECONDS
        )

    def _embed(self, texts: list[str], input_type: str) -> list[list[float]]:
        out: list[list[float]] = []
        for start in range(0, len(texts), VOYAGE_BATCH):
            batch = texts[start : start + VOYAGE_BATCH]
            result = self._client.embed(
                batch, model=self.model, input_type=input_type, output_dimension=self.dim
            )
            vectors = [list(map(float, v)) for v in result.embeddings]
            if len(vectors) != len(batch) or any(len(v) != self.dim for v in vectors):
                raise ValueError("Voyage returned embeddings of the wrong shape")
            out.extend(vectors)
        return out

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._embed(texts, "document") if texts else []

    def embed_query(self, text: str) -> list[float]:
        return self._embed([text], "query")[0]


_cache: dict[tuple[str, str, str], Embedder] = {}
_warned: set[str] = set()


def _warn_once(key: str, message: str) -> None:
    if key not in _warned:
        _warned.add(key)
        logger.warning(message)


def get_embedder() -> Embedder:
    """The embedder for the current settings (cached per provider/model/key)."""
    choice = settings.EMBEDDINGS_PROVIDER.strip().lower() or "auto"
    key = settings.VOYAGE_API_KEY
    if choice not in ("auto", "voyage", "hash"):
        _warn_once(f"bad:{choice}", f"Unknown EMBEDDINGS_PROVIDER {choice!r}; using hash")
        choice = "hash"
    if choice == "auto":
        choice = "voyage" if key else "hash"
    if choice == "voyage" and not key:
        _warn_once("nokey", "EMBEDDINGS_PROVIDER=voyage but VOYAGE_API_KEY is empty; using hash")
        choice = "hash"
    model = settings.EMBEDDINGS_MODEL if choice == "voyage" else HASH_MODEL
    cache_key = (choice, model, key if choice == "voyage" else "")
    embedder = _cache.get(cache_key)
    if embedder is None:
        embedder = VoyageEmbedder(key, model) if choice == "voyage" else HashEmbedder()
        _cache[cache_key] = embedder
    return embedder


def reset_cache() -> None:
    _cache.clear()
    _warned.clear()
