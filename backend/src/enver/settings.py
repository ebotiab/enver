"""Settings read from the environment (and from backend/.env). Everything works locally without credentials."""

from functools import lru_cache
from typing import Annotated

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

#: Prefix of this project's environment variables.
PREFIX = "ENVER_"
#: User, password and database name of the docker-compose PostgreSQL (make db-up).
_LOCAL_DB = "enver"
#: The docker-compose PostgreSQL. A git worktree has its own database there, which `make db-up`
#: writes to the worktree's backend/.env (scripts/db-name.sh).
LOCAL_DATABASE_URL = f"postgresql://{_LOCAL_DB}:{_LOCAL_DB}@localhost:5434/{_LOCAL_DB}"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix=PREFIX, env_file=".env", extra="ignore")

    #: `local`, `preview` or `production`. Logfire groups traces by it.
    environment: str = Field(
        default="local",
        validation_alias=AliasChoices(f"{PREFIX}ENVIRONMENT", "LOGFIRE_ENVIRONMENT"),
    )
    #: In production the platform (or you) sets DATABASE_URL; locally it is the docker-compose container.
    database_url: str = Field(
        default=LOCAL_DATABASE_URL,
        validation_alias=AliasChoices(f"{PREFIX}DATABASE_URL", "DATABASE_URL"),
    )
    #: Vercel runs the API as functions: each instance keeps a small pool, and the connection goes
    #: through Neon's pooler (the `-pooler` host), which does the real pooling.
    db_pool_min_size: int = 0
    db_pool_max_size: int = 4
    #: Apply pending migrations when the API starts. On by default where the platform has no
    #: pre-deploy step (not this target: the deploy workflow runs them before Vercel deploys).
    migrate_on_start: bool = False
    #: Run background jobs inside the API process (jobs/queue.py, `run_forever`). Off here: Vercel
    #: functions do not live between requests, so a scheduler calls /api/jobs/tick instead.
    jobs_in_process: bool = False
    #: What a scheduler sends to /api/jobs/tick as `Authorization: Bearer …`; Vercel Cron reads the
    #: variable CRON_SECRET. Empty: the tick is off.
    cron_secret: str = Field(
        default="", validation_alias=AliasChoices(f"{PREFIX}CRON_SECRET", "CRON_SECRET")
    )
    #: The visor's origins, comma-separated (`https://my-app.vercel.app`). Only browsers that do not
    #: send `Sec-Fetch-Site` (from before 2023) need them: see `auth/deps.py`, `check_same_origin`.
    auth_public_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)

    @field_validator("auth_public_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
