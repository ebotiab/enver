"""The exercise catalog (`exercises.py`): the same for everyone, for the visor and for agents."""

from fastapi import APIRouter, Request, Response, status

from ..auth.deps import CurrentUser
from ..exercises import CatalogExercise, catalog, version

router = APIRouter(tags=["training"])

#: The catalog changes only with a deploy and is the same for everyone: the browser keeps it,
#: privately (no shared cache stores it, and a request still needs a session), and asks whether
#: it changed (its ETag) before using it again, so that a deploy reaches it at once and an
#: unchanged catalog costs an empty answer.
CACHE = "private, no-cache"


def _matches(header: str, tag: str) -> bool:
    """Whether `If-None-Match` names this tag: one of a list, weakened (`W/`, which a proxy that
    compresses the answer adds) or not, or `*` (RFC 9110 compares them weakly here)."""
    names = {part.strip().removeprefix("W/") for part in header.split(",")}
    return "*" in names or tag in names


@router.get("/exercises", response_model=list[CatalogExercise])
async def list_exercises(
    user: CurrentUser, request: Request, response: Response
) -> list[CatalogExercise] | Response:
    """Every exercise of the catalog, with its pictures. A routine's exercise links to one by
    its `id` (`catalog_id`)."""
    del user  # The catalog is everyone's; only a signed-in caller reads it, like everything.
    tag = f'"{version()}"'
    headers = {"Cache-Control": CACHE, "ETag": tag}
    if _matches(request.headers.get("if-none-match", ""), tag):
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    response.headers.update(headers)
    return list(catalog())
