"""Menu search (Module 8) schemas."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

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


class SearchResult(BaseModel):
    item_id: int
    reason: str = Field(max_length=90)
    score: float


class SearchResponse(BaseModel):
    search_id: int
    source: Literal["ai", "rules"]
    answer: str
    filters: SearchFilters
    results: list[SearchResult]
    suggestions: list[str]


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)
    people: int | None = Field(default=None, ge=1, le=60)

    @field_validator("query", mode="before")
    @classmethod
    def _strip(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class SearchAddedIn(BaseModel):
    item_id: int
