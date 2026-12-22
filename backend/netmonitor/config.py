"""Configuração por variáveis de ambiente (prefixo NETMONITOR_) ou arquivo .env."""
import logging
import secrets
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

log = logging.getLogger("netmonitor")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="NETMONITOR_", env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./netmonitor.db"
    admin_user: str = "admin"
    admin_password: str = ""
    secret_key: str = ""
    session_hours: int = 12
    cookie_secure: bool = False  # ligue quando servir por HTTPS

    demo: bool = False  # rede simulada, sem tocar em nenhum equipamento
    max_parallel_checks: int = 50
    failures_to_down: int = 3
    retention_days: int = 30
    webhook_url: str = ""
    static_dir: str = ""


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.admin_password:
        # Nunca sobe com senha padrão: gera uma e mostra só no log de inicialização.
        settings.admin_password = secrets.token_urlsafe(12)
        log.warning("NETMONITOR_ADMIN_PASSWORD não definida. Senha desta execução: %s", settings.admin_password)
    if not settings.secret_key:
        # Sem chave fixa, as sessões deixam de valer quando o servidor reinicia.
        settings.secret_key = secrets.token_urlsafe(48)
    return settings
