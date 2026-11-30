"""System routes. The app's own routes live in one module per area, next to this file."""

from fastapi import APIRouter
from pydantic import BaseModel

from .. import __version__
from ..observability import deployed_commit

router = APIRouter()


class Health(BaseModel):
    status: str
    version: str
    commit: str | None


@router.get("/healthz", tags=["system"])
async def healthz() -> Health:
    """Liveness check for the platform; it does not touch the database."""
    return Health(status="ok", version=__version__, commit=deployed_commit())
