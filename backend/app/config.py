"""Application settings loaded from environment variables."""

from functools import cached_property

from pydantic_settings import BaseSettings, SettingsConfigDict

# Fixed vector size for every stored embedding; changing it needs a migration.
EMBEDDING_DIM = 512


def normalize_db_url(url: str) -> str:
    """Pin plain postgres URLs to the psycopg2 driver (SQLAlchemy 2.1 defaults to psycopg 3)."""
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg2://" + url[len(prefix) :]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "Crunchbox Kiosk API"
    DATABASE_URL: str = "postgresql://crunchbox:crunchbox@localhost:5432/crunchbox"
    SECRET_KEY: str = "change-me"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    FRONTEND_URL: str = "http://localhost:3000"
    CORS_ORIGINS: str = "http://localhost:3000,http://localhost:5173"
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/google/callback"
    ANTHROPIC_API_KEY: str = ""
    AI_MODEL: str = "claude-opus-5-5"
    AI_EFFORT: str = "low"
    AI_TIMEOUT_SECONDS: float = 8.0
    # Embeddings for hybrid search: "auto" (voyage when VOYAGE_API_KEY is set, else hash),
    # "voyage" or "hash" (built-in, offline).
    EMBEDDINGS_PROVIDER: str = "auto"
    VOYAGE_API_KEY: str = ""
    EMBEDDINGS_MODEL: str = "voyage-3.5-lite"
    # Jev (TypeSafe) calibrated relevance filter + safety gates. Blank key = off.
    TYPESAFE_API_KEY: str = ""
    JEV_MODEL: str = "jev-latest"
    JEV_TAU: float = 0.5
    JEV_TIMEOUT_SECONDS: float = 8.0
    # Not in the PRP env list; optional with safe defaults.
    STORE_TIMEZONE: str = "Asia/Kolkata"
    KIOSK_RATE_LIMIT_PER_MINUTE: int = 60
    LOG_LEVEL: str = "INFO"

    @cached_property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def sqlalchemy_database_url(self) -> str:
        return normalize_db_url(self.DATABASE_URL)

    @property
    def google_enabled(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)


settings = Settings()
