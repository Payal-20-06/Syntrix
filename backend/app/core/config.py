from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent.parent

INSECURE_SECRET_KEYS = {
    "",
    "change-me",
    "change-me-in-env",
    "changeme",
    "dev-secret",
    "development-secret",
    "replace_with_a_long_random_secret",
    "secret",
    "supersecret",
    "your-secret-key",
    "your_secret_key",
}


class Settings(BaseSettings):
    APP_NAME: str = "Syntrix AI Research Agent"
    ENVIRONMENT: str = "production"
    DEBUG: bool = False

    ALLOWED_ORIGINS: str = "http://localhost:5173"
    FRONTEND_URL: str = ""

    # PostgreSQL Async URL (overridden by .env)
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/syntrix"

    # Redis & Celery Configuration
    REDIS_URL: str = "redis://localhost:6379/0"
    UPSTASH_REDIS_REST_URL: str = ""
    UPSTASH_REDIS_REST_TOKEN: str = ""
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/0"
    CACHE_EXPIRATION_SECONDS: int = 3600  # 1 hour cache for research results

    SECRET_KEY: str = ""
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    TAVILY_API_KEY: str = ""
    # Google OAuth
    GOOGLE_CLIENT_ID: str = ""

    # Vector Store & Pinecone Cloud Memory Configuration
    # VECTOR_STORE_BACKEND: "auto" (uses Pinecone when configured, else ChromaDB), "pinecone", or "chroma"
    VECTOR_STORE_BACKEND: str = "auto"
    PINECONE_API_KEY: str = ""
    PINECONE_INDEX_NAME: str = "quickstart"
    PINECONE_INDEX_HOST: str = ""
    PINECONE_NAMESPACE: str = "syntrix"
    PINECONE_EMBED_MODEL: str = "multilingual-e5-large"
    PINECONE_API_VERSION: str = "2025-01"
    PINECONE_DIMENSION: int = 1024

    # Cloud Deployment & Resource Controls
    ENABLE_STARTUP_WARMUP: bool = False
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_RECYCLE_SECONDS: int = 1800

    # Security Guardrails (NeMo Guardrails config + deterministic security rails)
    GUARDRAILS_ENABLED: bool = True
    GUARDRAILS_USE_NEMO_RUNTIME: bool = False
    GUARDRAILS_CONFIG_DIR: str = str(BASE_DIR / "app" / "guardrails_config")

    # Password-reset email delivery (explicit SMTP configuration required)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_USE_SSL: bool = False
    EMAIL_FROM: str = ""

    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def use_asyncpg_for_postgres(cls, value: str) -> str:
        normalized = value.strip()
        if normalized.startswith("postgres://"):
            normalized = normalized.replace("postgres://", "postgresql+asyncpg://", 1)
        elif normalized.startswith("postgresql://"):
            normalized = normalized.replace("postgresql://", "postgresql+asyncpg://", 1)

        # Normalize libpq query params (e.g. Neon's sslmode=require&channel_binding=require)
        # for SQLAlchemy's asyncpg dialect, which expects `ssl=require` and rejects `channel_binding`.
        if normalized.startswith("postgresql+asyncpg://") and "?" in normalized:
            parts = urlsplit(normalized)
            query_items = parse_qsl(parts.query, keep_blank_values=True)
            cleaned_items: list[tuple[str, str]] = []
            has_ssl = any(k.lower() == "ssl" for k, _ in query_items)
            for k, v in query_items:
                kl = k.lower()
                if kl == "channel_binding":
                    continue
                if kl == "sslmode":
                    if not has_ssl and v:
                        cleaned_items.append(("ssl", v))
                        has_ssl = True
                    continue
                cleaned_items.append((k, v))
            normalized = urlunsplit(
                (parts.scheme, parts.netloc, parts.path, urlencode(cleaned_items), parts.fragment)
            )
        return normalized

    @property
    def is_production(self) -> bool:
        return (not self.DEBUG) or self.ENVIRONMENT.strip().lower() in {
            "prod",
            "production",
        }

    @property
    def is_email_configured(self) -> bool:
        if not self.SMTP_HOST.strip() or not self.EMAIL_FROM.strip():
            return False
        if self.SMTP_USERNAME.strip() and not self.SMTP_PASSWORD:
            return False
        return True

    @property
    def is_upstash_rest_configured(self) -> bool:
        return bool(
            self.UPSTASH_REDIS_REST_URL.strip()
            and self.UPSTASH_REDIS_REST_TOKEN.strip()
        )

    @property
    def is_pinecone_configured(self) -> bool:
        return bool(
            self.PINECONE_API_KEY.strip()
            and (self.PINECONE_INDEX_HOST.strip() or self.PINECONE_INDEX_NAME.strip())
        )

    @property
    def active_vector_backend(self) -> str:
        backend = (self.VECTOR_STORE_BACKEND or "auto").strip().lower()
        if backend == "pinecone":
            return "pinecone"
        if backend == "chroma":
            return "chroma"
        return "pinecone" if self.is_pinecone_configured else "chroma"

    @property
    def frontend_base_url(self) -> str:
        if self.FRONTEND_URL.strip():
            return self.FRONTEND_URL.strip().rstrip("/")
        first_origin = next(
            (o.strip().rstrip("/") for o in self.ALLOWED_ORIGINS.split(",") if o.strip()),
            "http://localhost:5173",
        )
        return first_origin


def is_weak_secret_key(secret_key: str | None) -> bool:
    key = (secret_key or "").strip()
    lowered = key.lower()
    if len(key) < 32:
        return True
    if lowered in INSECURE_SECRET_KEYS:
        return True
    if "change-me" in lowered or "replace_with" in lowered:
        return True
    if len(set(key)) < 8:
        return True
    return False


def validate_startup_security(cfg: Settings | None = None) -> None:
    """Fail fast in production if JWT signing key is missing, weak, or default."""
    target = cfg or settings
    if target.is_production and is_weak_secret_key(target.SECRET_KEY):
        raise RuntimeError(
            "Startup aborted: SECRET_KEY is missing, weaker than 32 characters, "
            "or still set to a development default."
        )


settings = Settings()