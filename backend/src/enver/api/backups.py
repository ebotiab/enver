"""The automatic backups of your account (`backups.py`): when they were made, and restoring one."""

import datetime as dt

import logfire
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, HTTPException, status
from obstore.exceptions import BaseError as StorageError
from pydantic import BaseModel, ValidationError

from .. import backups
from ..auth.deps import CurrentUser
from ..settings import get_settings
from .backup import ImportResult, import_user
from .common import not_found
from .deps import ConnectionDep

router = APIRouter(tags=["backup"])


class StoredBackup(BaseModel):
    id: int
    created_at: dt.datetime
    #: Size of the encrypted file.
    size_bytes: int


class AutomaticBackups(BaseModel):
    #: Whether this installation makes them: a storage and a key are configured.
    enabled: bool
    #: How many copies of the account are kept.
    keep: int
    #: Newest first.
    backups: list[StoredBackup]


def _vault() -> backups.Vault | None:
    try:
        return backups.open_vault()
    except backups.BackupsMisconfiguredError as error:
        logfire.warn("automatic backups are misconfigured: {error}", error=str(error))
        return None


@router.get("/backups")
async def list_backups(user: CurrentUser, conn: ConnectionDep) -> AutomaticBackups:
    """Your automatic backups, and whether this installation makes them."""
    rows = await conn.fetch(
        """
        SELECT id, created_at, size_bytes FROM backups WHERE user_id = $1
        ORDER BY created_at DESC, id DESC
        """,
        user.id,
    )
    return AutomaticBackups(
        enabled=_vault() is not None,
        keep=get_settings().backup_keep,
        backups=[StoredBackup.model_validate(dict(row)) for row in rows],
    )


@router.post("/backups/{backup_id}/restore")
async def restore_backup(backup_id: int, user: CurrentUser, conn: ConnectionDep) -> ImportResult:
    """Replace everything in your account with one of its automatic backups.

    All or nothing: a copy that cannot be read (missing, damaged, another key) changes nothing.
    """
    object_key = await conn.fetchval(
        "SELECT object_key FROM backups WHERE id = $1 AND user_id = $2", backup_id, user.id
    )
    if object_key is None:
        raise not_found("Backup")
    vault = _vault()
    if vault is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Automatic backups are off.")
    try:
        document = await backups.read(vault, object_key)
    except (StorageError, InvalidToken, OSError, ValidationError) as error:
        # The kind of error only: a validation error's message quotes the copy's content.
        logfire.error(
            "backup {backup_id} could not be read: {reason}",
            backup_id=backup_id,
            reason=type(error).__name__,
        )
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "The backup could not be read.") from None
    return ImportResult(imported=await import_user(conn, user.id, document, replace=True))
