"""Knowledge base schemas (Module 9)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import KbKind

KB_BODY_MAX = 50_000


class KbDocumentIn(BaseModel):
    title: str = Field(min_length=1, max_length=150)
    kind: KbKind
    body: str = Field(min_length=1, max_length=KB_BODY_MAX)
    is_active: bool = True


class KbDocumentOut(BaseModel):
    id: int
    store_id: int
    title: str
    kind: KbKind
    body: str
    is_active: bool
    source_filename: str | None
    chunk_count: int
    indexed_chunks: int
    updated_at: datetime


class EmbedderInfo(BaseModel):
    provider: str
    model: str
    dim: int
    semantic: bool


class RelevanceConfig(BaseModel):
    provider: Literal["jev", "none"]
    model: str | None
    tau: float


class KnowledgeStatus(BaseModel):
    embedder: EmbedderInfo
    items_total: int
    items_indexed: int
    documents: int
    chunks_total: int
    chunks_indexed: int
    relevance: RelevanceConfig


class ReindexResult(BaseModel):
    items: int
    chunks: int
    embedder: str
