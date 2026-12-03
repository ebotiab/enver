"""The exercise catalog (`exercises.py`): the same for everyone, for the visor and for agents."""

from fastapi import APIRouter

from ..auth.deps import CurrentUser
from ..exercises import CatalogExercise, catalog

router = APIRouter(tags=["training"])


@router.get("/exercises")
async def list_exercises(user: CurrentUser) -> list[CatalogExercise]:
    """Every exercise of the catalog, with its pictures. A routine's exercise links to one by
    its `id` (`catalog_id`)."""
    del user  # The catalog is everyone's; only a signed-in caller reads it, like everything.
    return list(catalog())
