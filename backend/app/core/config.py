from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "School ERP by GrowthNest"
    APP_ENV: str = "development"  # development | staging | production
    DEMO_MODE: bool = True
    DEBUG: bool = True

    DATABASE_URL: str = "sqlite:///./growthnest_dev.db"

    JWT_SECRET_KEY: str = "dev-only-change-in-production-growthnest-school-erp-secret-key-2026"
    JWT_REFRESH_SECRET_KEY: str = "dev-only-change-in-production-growthnest-refresh-secret-key-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    MFA_ISSUER_NAME: str = "School ERP by GrowthNest"

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    STORAGE_BACKEND: str = "local"  # local | s3
    LOCAL_STORAGE_DIR: str = "./storage"
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_BUCKET_NAME: str = "growthnest-school-erp"
    S3_REGION: str = "ap-south-1"
    MAX_IMAGE_UPLOAD_MB: int = 2
    MAX_DOCUMENT_UPLOAD_MB: int = 10

    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 10
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 300
    API_RATE_LIMIT_PER_MINUTE: int = 300

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith("postgresql")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
