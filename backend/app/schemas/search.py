"""Menu search (Module 8) schemas."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import Allergen, KbKind

ItemKind = Literal["main", "combo", "drink", "side", "dessert"]


class SearchFilters(BaseModel):
    is_veg: bool | None = None
    max_price: float | None = None
    max_kcal: int | None = None
    min_protein: int | None = None
    spice: Literal["love", "avoid"] | None = None
    kinds: list[ItemKind] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    relaxed: list[str] = Field(default_factory=list)
    exclude_allergens: list[Allergen] = Field(default_factory=list)
    jain: bool = False


class SearchResult(BaseModel):
    item_id: int
    reason: str = Field(max_length=90)
    score: float


class KnowledgeSource(BaseModel):
    chunk_id: int
    document_id: int
    title: str
    kind: KbKind
    snippet: str = Field(max_length=240)


class RetrievalInfo(BaseModel):
    mode: Literal["hybrid", "keyword"]
    embedder: str


class RelevanceScore(BaseModel):
    kind: Literal["item", "chunk"]
    id: int
    label: str
    p: float
    kept: bool


class Relevance(BaseModel):
    provider: Literal["jev", "none"]
    model: str | None
    tau: float
    answerable: float | None = None
    injection: float | None = None
    blocked: bool = False
    scores: list[RelevanceScore] = Field(default_factory=list)


GuardrailFlag = Literal[
    "pii_redacted",
    "injection_pattern",
    "abusive",
    "ungrounded_price",
    "false_allergen_claim",
    "ungrounded_item",
    "output_sanitised",
]


class Guardrails(BaseModel):
    input: list[GuardrailFlag] = Field(default_factory=list)
    output: list[GuardrailFlag] = Field(default_factory=list)
    blocked: bool = False


class SearchResponse(BaseModel):
    search_id: int
    source: Literal["ai", "rules"]
    answer: str
    filters: SearchFilters
    results: list[SearchResult]
    suggestions: list[str]
    sources: list[KnowledgeSource] = Field(default_factory=list)
    retrieval: RetrievalInfo
    relevance: Relevance
    guardrails: Guardrails = Field(default_factory=Guardrails)


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)
    people: int | None = Field(default=None, ge=1, le=60)

    @field_validator("query", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class SearchAddedIn(BaseModel):
    item_id: int


class PreviewRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)

    @field_validator("query", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v
