"""Automatic backups: an encrypted copy of each account, every night, in a storage you choose.

- **What a copy is**: the account's document (`api/backup.py`, the same one "Descargar una copia"
  gives), gzipped and encrypted with Fernet (AES-128-CBC and HMAC-SHA256) under
  `ENVER_BACKUP_KEY`. Without the key a copy reveals nothing but its size, and a changed byte
  makes it unreadable instead of wrong.
- **Where**: the storage at `ENVER_BACKUP_STORAGE` (`s3://bucket/prefix` for any S3-compatible
  storage, `file:///folder` locally), under `user-<id>/`. The `backups` table indexes the copies,
  so that a person lists and restores only their own, by its id, never by a path they send.
- **When**: the periodic job `back_up_accounts` (`jobs/tasks.py`) queues `back_up_account` for
  each active account; each run keeps the newest `ENVER_BACKUP_KEEP` copies and deletes the rest.
- **Off by default**: without a storage nothing happens and nothing fails. A storage without a
  valid key fails the job, so that Logfire shows the mistake.
- **Restoring** replaces the account with the copy, through the same import as a manual copy.

`docs/backups.md` says how to set it up and how to recover the whole database instead.
"""

import datetime as dt
import gzip
import secrets
from dataclasses import dataclass, field
from typing import TYPE_CHECKING
from urllib.parse import urlsplit

import asyncpg
import logfire
import obstore
from cryptography.fernet import Fernet
from obstore.exceptions import BaseError as StorageError
from obstore.exceptions import NotFoundError
from obstore.store import LocalStore, ObjectStore, S3Store

from .api.backup import Backup, export_user
from .api.common import fetch_id
from .settings import PREFIX, Settings, get_settings

if TYPE_CHECKING:  # obstore's typed dicts exist only for type checkers
    from obstore.store import S3Config, S3Credential


class BackupsMisconfiguredError(RuntimeError):
    """A storage is set, but what it needs is missing or wrong. The message says what to fix."""


@dataclass(frozen=True)
class Vault:
    """Where copies go and how they are sealed: a storage, a key and how many copies to keep."""

    store: ObjectStore
    key: str = field(repr=False)
    keep: int


def open_vault(settings: Settings | None = None) -> Vault | None:
    """The configured storage, or None when automatic backups are off (no storage set)."""
    settings = settings or get_settings()
    url = settings.backup_storage.strip()
    if not url:
        return None
    key = settings.backup_key.get_secret_value().strip()
    if not key:
        raise BackupsMisconfiguredError(
            f"{PREFIX}BACKUP_STORAGE is set but {PREFIX}BACKUP_KEY is not: "
            "make a key with `enver backups new-key`."
        )
    try:
        Fernet(key)
    except ValueError:
        raise BackupsMisconfiguredError(
            f"{PREFIX}BACKUP_KEY is not a valid key: make one with `enver backups new-key`."
        ) from None
    try:
        store = _store(url, settings)
    except (StorageError, OSError, ValueError) as error:
        raise BackupsMisconfiguredError(
            f"{PREFIX}BACKUP_STORAGE cannot be used ({type(error).__name__}): {error}"
        ) from None
    return Vault(store=store, key=key, keep=settings.backup_keep)


def _store(url: str, settings: Settings) -> ObjectStore:
    scheme = urlsplit(url).scheme
    if scheme == "file":
        return LocalStore.from_url(url, mkdir=True)
    if scheme == "s3":
        # Credentials, region and endpoint given explicitly: they win over the AWS_* variables
        # the platform may set (Vercel reserves some), which obstore would read otherwise.
        config: S3Config = {"region": settings.backup_s3_region}
        endpoint = settings.backup_s3_endpoint.strip()
        if endpoint:
            config["endpoint"] = endpoint
        credential: S3Credential = {
            "access_key_id": settings.backup_s3_access_key_id,
            "secret_access_key": settings.backup_s3_secret_access_key.get_secret_value(),
            "token": None,
            "expires_at": None,
        }
        return S3Store.from_url(
            url,
            config=config,
            client_options={"allow_http": endpoint.startswith("http://")},
            credential_provider=lambda: credential,
        )
    raise BackupsMisconfiguredError(
        f"{PREFIX}BACKUP_STORAGE must start with s3:// (a bucket) or file:// (a local folder)."
    )


def new_key() -> str:
    """A fresh key for `ENVER_BACKUP_KEY`."""
    return Fernet.generate_key().decode()


def seal(document: Backup, key: str) -> bytes:
    """The document, compressed and encrypted: what is stored."""
    return Fernet(key).encrypt(gzip.compress(document.model_dump_json().encode()))


def unseal(data: bytes, key: str) -> Backup:
    """The document back. Raises `cryptography.fernet.InvalidToken` with another key."""
    return Backup.model_validate_json(gzip.decompress(Fernet(key).decrypt(data)))


async def back_up(
    conn: asyncpg.Connection, vault: Vault, user_id: int, *, since: dt.datetime | None = None
) -> int | None:
    """Store a copy of the account, then keep only the newest `vault.keep`; returns its id.

    `since` is when the nightly run was queued: if the account already has a copy from then on
    (the job is being retried after it stored one), no second copy is made, so that retries do
    not use up the copies kept. Returns None then.
    """
    if since is not None and await conn.fetchval(
        "SELECT EXISTS (SELECT FROM backups WHERE user_id = $1 AND created_at >= $2)",
        user_id,
        since,
    ):
        await prune(conn, vault, user_id)
        return None
    document = await export_user(conn, user_id)
    created_at = document.exported_at or dt.datetime.now(dt.UTC)
    data = seal(document, vault.key)
    object_key = f"user-{user_id}/{created_at:%Y%m%dT%H%M%S%fZ}-{secrets.token_hex(4)}.enver"
    # The row and the file together: if storing fails, the row is rolled back.
    async with conn.transaction():
        backup_id = await fetch_id(
            conn,
            """
            INSERT INTO backups (user_id, object_key, size_bytes, created_at)
            VALUES ($1, $2, $3, $4) RETURNING id
            """,
            user_id,
            object_key,
            len(data),
            created_at,
        )
        await obstore.put_async(vault.store, object_key, data)
    pruned = await prune(conn, vault, user_id)
    logfire.info(
        "backed up account {user_id}", user_id=user_id, size_bytes=len(data), pruned=pruned
    )
    return backup_id


async def prune(conn: asyncpg.Connection, vault: Vault, user_id: int) -> int:
    """Delete the account's copies beyond the newest `vault.keep`; returns how many went."""
    old = await conn.fetch(
        """
        SELECT id, object_key FROM backups WHERE user_id = $1
        ORDER BY created_at DESC, id DESC OFFSET $2
        """,
        user_id,
        vault.keep,
    )
    pruned = 0
    for row in old:
        # The file first. If deleting it fails, the row stays and the next run tries again; the
        # new copy is already stored, so the job does not fail (and is not retried) for this.
        try:
            await obstore.delete_async(vault.store, row["object_key"])
        except NotFoundError:
            pass
        except StorageError, OSError:
            logfire.exception("could not delete old backup {backup_id}", backup_id=row["id"])
            continue
        await conn.execute("DELETE FROM backups WHERE id = $1 AND user_id = $2", row["id"], user_id)
        pruned += 1
    return pruned


async def read(vault: Vault, object_key: str) -> Backup:
    """A stored copy, decrypted. Raises if it is missing, damaged or sealed with another key."""
    result = await obstore.get_async(vault.store, object_key)
    return unseal(bytes(await result.bytes_async()), vault.key)
