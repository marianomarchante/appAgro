from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AgroCopiloto API"
    app_env: str = "production"
    log_level: str = "INFO"

    database_url: str = (
        "postgresql+psycopg://agrocopiloto:cambia_esta_contrasena_segura_2026@db:5432/agrocopiloto"
    )

    gemini_api_key: str = ""
    gemini_use_vertexai: str = ""
    gemini_model_fast: str = "gemini-2.5-flash"
    gemini_model_pro: str = "gemini-2.5-pro"

    auto_seed_demo: bool = True
    max_upload_mb: int = 25
    upload_dir: str = "/app/uploads"

    cors_origins: str = "http://localhost:3000"
    forwarded_allow_ips: str = "*"
    public_app_url: str = "http://localhost:3000"

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def has_valid_gemini_key(self) -> bool:
        key = self.gemini_api_key.strip()
        return bool(key) and key != "tu_clave_de_gemini_aqui"

    @property
    def use_vertexai(self) -> bool:
        val = self.gemini_use_vertexai.strip().lower()
        if val in ("true", "1", "yes"):
            return True
        if val in ("false", "0", "no"):
            return False
        # Las claves de Vertex AI Express Mode comienzan por "AQ."
        return self.gemini_api_key.strip().startswith("AQ.")

    @property
    def upload_path(self) -> Path:
        path = Path(self.upload_dir)
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
