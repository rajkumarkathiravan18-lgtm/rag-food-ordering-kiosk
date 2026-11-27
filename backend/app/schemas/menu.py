"""Category and menu item schemas."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import Allergen


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    sort_order: int = 0


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    store_id: int
    name: str
    sort_order: int


class MenuItemIn(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    price: float = Field(ge=0, le=1_000_000)
    mrp: float | None = Field(default=None, ge=0, le=1_000_000)
    is_veg: bool
    serves: float = Field(default=0, ge=0, le=100)
    drinks: int = Field(default=0, ge=0, le=100)
    sides: float = Field(default=0, ge=0, le=100)
    desserts: int = Field(default=0, ge=0, le=100)
    spice_level: Literal[0, 1, 2] = 0
    kcal: int = Field(ge=0, le=100_000)
    protein_g: int = Field(ge=0, le=10_000)
    tag: str | None = Field(default=None, max_length=40)
    image_url: str | None = Field(default=None, max_length=500)
    is_available: bool = True
    ingredients: str = Field(default="", max_length=2000)
    allergens: list[Allergen] = Field(default_factory=list)

    @field_validator("allergens")
    @classmethod
    def _dedupe(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class MenuItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    store_id: int
    category_id: int
    name: str
    description: str
    price: float
    mrp: float | None
    is_veg: bool
    serves: float
    drinks: int
    sides: float
    desserts: int
    spice_level: int
    kcal: int
    protein_g: int
    tag: str | None
    image_url: str | None
    is_available: bool
    ingredients: str
    allergens: list[Allergen]


class AvailabilityIn(BaseModel):
    is_available: bool


class ImportError_(BaseModel):
    row: int
    message: str


class ImportResult(BaseModel):
    created: int
    errors: list[ImportError_]
