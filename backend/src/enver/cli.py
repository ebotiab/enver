"""`enver` command line: migrations, accounts, API keys, account data, background jobs, OpenAPI schema and production status."""

import asyncio
import json
import sys
import time
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Annotated

import asyncpg
import typer

app = typer.Typer(help=__doc__, no_args_is_help=True)
obs_app = typer.Typer(help="Production status from Logfire traces.", no_args_is_help=True)
app.add_typer(obs_app, name="obs")
users_app = typer.Typer(help="Accounts. Passwords come from standard input.", no_args_is_help=True)
app.add_typer(users_app, name="users")
keys_app = typer.Typer(help="API keys: `Authorization: Bearer <key>`.", no_args_is_help=True)
app.add_typer(keys_app, name="api-keys")
data_app = typer.Typer(help="An account's data: export, import, demo.", no_args_is_help=True)
app.add_typer(data_app, name="data")
jobs_app = typer.Typer(help="Background jobs: run them, list failed ones.", no_args_is_help=True)
app.add_typer(jobs_app, name="jobs")
backups_app = typer.Typer(
    help="Automatic backups: make their key, read a copy (docs/backups.md).", no_args_is_help=True
)
app.add_typer(backups_app, name="backups")


def _with_connection[T](work: Callable[[asyncpg.Connection], Awaitable[T]]) -> T:
    """Run `work` with a connection to the configured database (DATABASE_URL)."""
    from .db.pool import connect
    from .settings import get_settings

    async def go() -> T:
        async with connect(get_settings().database_url) as conn:
            return await work(conn)

    return asyncio.run(go())


@app.command()
def migrate() -> None:
    """Apply pending SQL migrations (idempotent; safe to run from several processes)."""
    from .db.migrate import migrate as run_migrations

    applied = _with_connection(run_migrations)
    typer.echo(f"Applied: {', '.join(applied)}" if applied else "Database is up to date.")


@jobs_app.command("run")
def jobs_run(
    seconds: Annotated[float, typer.Option(help="Stop starting new jobs after this long.")] = 50.0,
) -> None:
    """Queue the periodic tasks that are due and run due jobs, then exit: for a platform's cron."""
    from .jobs import queue

    ran = _with_connection(lambda conn: queue.run_due(conn, seconds=seconds))
    typer.echo(f"Ran {ran} job(s).")


@jobs_app.command("work")
def jobs_work() -> None:
    """Run jobs until stopped (Ctrl-C): for a dedicated worker service."""
    from .db.pool import Database
    from .jobs import queue
    from .observability import configure_logfire
    from .settings import get_settings

    settings = get_settings()
    configure_logfire(settings)

    async def work() -> None:
        database = Database(settings.database_url)
        try:
            await queue.run_forever(database)
        finally:
            await database.close()

    try:
        asyncio.run(work())
    except KeyboardInterrupt:
        typer.echo("Stopped.")


@jobs_app.command("failed")
def jobs_failed() -> None:
    """The jobs that failed for good, newest first, with their last error."""
    rows = _with_connection(
        lambda conn: conn.fetch(
            "SELECT id, task, attempts, failed_at, last_error FROM jobs"
            " WHERE failed_at IS NOT NULL ORDER BY failed_at DESC LIMIT 50"
        )
    )
    if not rows:
        typer.echo("No failed jobs.")
    for row in rows:
        when = f"{row['failed_at']:%Y-%m-%d %H:%M}"
        tries = f"{row['attempts']} attempts"
        typer.echo(f"{row['id']}  {row['task']}  {when}  {tries}: {row['last_error']}")


@jobs_app.command("retry")
def jobs_retry(job_id: Annotated[int, typer.Option("--id", help="The failed job's id.")]) -> None:
    """Queue a failed job again, with its attempts reset."""
    retried = _with_connection(
        lambda conn: conn.fetchval(
            "UPDATE jobs SET failed_at = NULL, attempts = 0, run_at = now(), locked_until = NULL"
            " WHERE id = $1 AND failed_at IS NOT NULL RETURNING id",
            job_id,
        )
    )
    if retried is None:
        typer.echo(f"No failed job has the id {job_id}.", err=True)
        raise typer.Exit(1)
    typer.echo(f"Job {job_id} is queued again.")


EmailOption = Annotated[str, typer.Option(help="The account's email.")]


def _password_from_stdin() -> str:
    """The first line of standard input. An option would stay in the shell's history."""
    if sys.stdin.isatty():
        typer.echo("Pipe the password in: printf '%s\\n' \"$PASSWORD\" | ...", err=True)
        raise typer.Exit(2)
    return sys.stdin.readline().removesuffix("\n")


def _fail(error: ValueError) -> typer.Exit:
    typer.echo(str(error), err=True)
    return typer.Exit(1)


@users_app.command("create")
def users_create(
    email: EmailOption,
    admin: Annotated[bool, typer.Option(help="Make the user an administrator.")] = False,
) -> None:
    """Create an account with the password from standard input."""
    from .auth import users

    password = _password_from_stdin()
    try:
        user = _with_connection(
            lambda conn: users.create_user(conn, email, password, is_admin=admin)
        )
    except ValueError as error:
        raise _fail(error) from None
    role = "administrator" if user.is_admin else "user"
    typer.echo(f"Created {role} {user.email} (id {user.id}).")


@users_app.command("set-password")
def users_set_password(email: EmailOption) -> None:
    """Replace a password with the one from standard input and end the user's sessions."""
    from .auth import users

    password = _password_from_stdin()

    async def work(conn: asyncpg.Connection) -> None:
        await users.set_password(conn, await users.find_id(conn, email), password)

    try:
        _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    typer.echo(f"New password set; {email} is signed out everywhere.")


@users_app.command("deactivate")
def users_deactivate(email: EmailOption) -> None:
    """Stop an account from signing in: its sessions and API keys are deleted."""
    from .auth import users

    async def work(conn: asyncpg.Connection) -> None:
        await users.deactivate(conn, await users.find_id(conn, email))

    try:
        _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    typer.echo(f"Deactivated {email}.")


@keys_app.command("create")
def api_keys_create(
    email: EmailOption,
    name: Annotated[str, typer.Option(help="What the key is for, e.g. `nightly-import`.")],
) -> None:
    """Create a key that acts as this user. It is printed once, alone on standard output."""
    from .auth import api_keys, users

    async def work(conn: asyncpg.Connection) -> str:
        return await api_keys.create(conn, await users.find_id(conn, email), name)

    try:
        key = _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    typer.echo(key)
    typer.echo("Store it now: it cannot be shown again.", err=True)


@keys_app.command("list")
def api_keys_list(email: EmailOption) -> None:
    """The user's keys: id, name, creation and last use (never the key itself)."""
    from .auth import api_keys, users

    async def work(conn: asyncpg.Connection) -> list[api_keys.ApiKey]:
        return await api_keys.list_for_user(conn, await users.find_id(conn, email))

    try:
        keys = _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    for key in keys:
        used = f"{key.last_used_at:%Y-%m-%d %H:%M}" if key.last_used_at else "never"
        typer.echo(f"{key.id}  {key.name}  created {key.created_at:%Y-%m-%d}  last used {used}")


@keys_app.command("revoke")
def api_keys_revoke(
    key_id: Annotated[str, typer.Option("--id", help="The key's id: the part before the dot.")],
) -> None:
    """Delete a key: requests with it get 401 from now on."""
    from .auth import api_keys

    if not _with_connection(lambda conn: api_keys.revoke(conn, key_id)):
        typer.echo(f"No API key has the id {key_id}.", err=True)
        raise typer.Exit(1)
    typer.echo(f"Revoked {key_id}.")


@data_app.command("export")
def data_export(
    email: EmailOption,
    output: Annotated[
        Path | None, typer.Option("--output", "-o", help="File to write; stdout when omitted.")
    ] = None,
) -> None:
    """Write everything the account has recorded as one JSON document (a backup)."""
    from .api import backup
    from .auth import users

    async def work(conn: asyncpg.Connection) -> backup.Backup:
        return await backup.export_user(conn, await users.find_id(conn, email))

    try:
        document = _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    text = document.model_dump_json(indent=2) + "\n"
    if output is None:
        typer.echo(text, nl=False)
    else:
        output.write_text(text, encoding="utf-8")
        typer.echo(f"Wrote {output}")


ReplaceOption = Annotated[
    bool, typer.Option("--replace", help="Empty the account first instead of merging into it.")
]


@data_app.command("import")
def data_import(
    email: EmailOption,
    file: Annotated[Path, typer.Argument(help="A document written by `data export`.")],
    replace: ReplaceOption = False,
) -> None:
    """Write a backup into the account, all or nothing."""
    from pydantic import ValidationError

    from .api import backup
    from .auth import users

    try:
        document = backup.Backup.model_validate_json(file.read_text(encoding="utf-8"))
    except (OSError, ValidationError) as error:
        typer.echo(f"Cannot read {file}: {error}", err=True)
        raise typer.Exit(1) from None

    async def work(conn: asyncpg.Connection) -> dict[str, int]:
        user_id = await users.find_id(conn, email)
        return await backup.import_user(conn, user_id, document, replace=replace)

    try:
        imported = _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    typer.echo("Imported: " + ", ".join(f"{count} {name}" for name, count in imported.items()))


@data_app.command("demo")
def data_demo(email: EmailOption, replace: ReplaceOption = False) -> None:
    """Fill the account with made-up data around today's date, to try the app."""
    from .api import backup
    from .auth import users
    from .demo import demo_backup

    async def work(conn: asyncpg.Connection) -> dict[str, int]:
        user_id = await users.find_id(conn, email)
        return await backup.import_user(conn, user_id, demo_backup(), replace=replace)

    try:
        imported = _with_connection(work)
    except ValueError as error:
        raise _fail(error) from None
    typer.echo("Demo data: " + ", ".join(f"{count} {name}" for name, count in imported.items()))


@backups_app.command("new-key")
def backups_new_key() -> None:
    """Print a new key for ENVER_BACKUP_KEY. Keep it apart from the copies: without it they cannot be read."""
    from . import backups

    typer.echo(backups.new_key())


@backups_app.command("decrypt")
def backups_decrypt(
    file: Annotated[Path, typer.Argument(help="A copy downloaded from the backup storage.")],
    output: Annotated[
        Path | None, typer.Option("--output", "-o", help="File to write; stdout when omitted.")
    ] = None,
) -> None:
    """Decrypt a copy with ENVER_BACKUP_KEY into the document that `data import` takes.

    For when the database itself is lost: the copies in the storage are still readable.
    """
    from cryptography.fernet import InvalidToken

    from . import backups
    from .settings import PREFIX, get_settings

    key = get_settings().backup_key.get_secret_value().strip()
    if not key:
        typer.echo(f"Set {PREFIX}BACKUP_KEY to the key the copy was made with.", err=True)
        raise typer.Exit(1)
    try:
        document = backups.unseal(file.read_bytes(), key)
    except (OSError, ValueError, InvalidToken) as error:
        reason = "wrong key or damaged file" if isinstance(error, InvalidToken) else error
        typer.echo(f"Cannot read {file}: {reason}", err=True)
        raise typer.Exit(1) from None
    text = document.model_dump_json(indent=2) + "\n"
    if output is None:
        typer.echo(text, nl=False)
    else:
        output.write_text(text, encoding="utf-8")
        typer.echo(f"Wrote {output}")


@app.command()
def openapi(
    output: Annotated[
        Path | None, typer.Option("--output", "-o", help="File to write; stdout when omitted.")
    ] = None,
) -> None:
    """Write the API's OpenAPI schema without starting a server."""
    from .api.main import app as api

    text = json.dumps(api.openapi(), indent=2, ensure_ascii=False) + "\n"
    if output is None:
        typer.echo(text, nl=False)
    else:
        output.write_text(text, encoding="utf-8")
        typer.echo(f"Wrote {output}")


@obs_app.command("status")
def obs_status(
    environment: Annotated[str, typer.Option(help="Logfire environment to read.")] = "production",
    commit: Annotated[
        str | None, typer.Option(help="Wait until this commit is the deployed version.")
    ] = None,
    wait: Annotated[float, typer.Option(help="Minutes to wait for --commit.")] = 15.0,
) -> None:
    """Which commit is deployed and which errors happened since it arrived.

    Exit codes: 0 deployed and no errors, 1 errors since the deploy, 2 the commit did not show up
    in time, 3 no read token.
    """
    from logfire.query_client import LogfireQueryClient

    from . import obs

    token = obs.read_token()
    if token is None:
        typer.echo(
            f"No Logfire read token: set {obs.TOKEN_ENV} or write it to {obs.TOKEN_FILE}.", err=True
        )
        raise typer.Exit(3)
    with LogfireQueryClient(read_token=token) as client:

        def fetch() -> obs.Status:
            return obs.fetch_status(client, environment)

        if commit is None:
            status, seen = fetch(), True
        else:
            status, seen = obs.wait_for_commit(fetch, commit, minutes=wait, sleep=time.sleep)
    typer.echo(status.summary())
    if not seen:
        typer.echo(f"Commit {commit} is not the deployed version after {wait:g} minutes.", err=True)
        raise typer.Exit(2)
    if status.errors:
        raise typer.Exit(1)


if __name__ == "__main__":
    app()
