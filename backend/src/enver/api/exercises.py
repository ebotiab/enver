"""The exercise catalog (`exercises.py`): the same for everyone, for the visor and for agents."""

from fastapi import APIRouter, Response

from ..auth.deps import CurrentUser
from ..exercises import CatalogExercise, catalog

router = APIRouter(tags=["training"])

#: The catalog changes only with a deploy and is the same for everyone: the browser keeps it for
#: a day, privately (no shared cache stores it, and a request still needs a session).
CACHE = "private, max-age=86400"


@router.get("/exercises")
async def list_exercises(user: CurrentUser, response: Response) -> list[CatalogExercise]:
    """Every exercise of the catalog, with its pictures. A routine's exercise links to one by
    its `id` (`catalog_id`)."""
    del user  # The catalog is everyone's; only a signed-in caller reads it, like everything.
    response.headers["Cache-Control"] = CACHE
    return list(catalog())
