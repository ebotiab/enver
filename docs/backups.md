# Backups

Enver keeps two kinds of backup, for two kinds of accident:

| What went wrong | What to use |
| --- | --- |
| One account is wrong: something deleted or overwritten by mistake, a bad import | Its **automatic copies**: Ajustes → Copias automáticas → Restaurar |
| The whole database is wrong: a bad migration, many accounts damaged | **Neon's history**: restore the database to a point in time |
| The database is gone (the Neon project, the account) | The **automatic copies** in the bucket, decrypted with the key, into a new database |

The manual copy (Ajustes → Descargar una copia) is the same document as an automatic copy, kept
wherever the person saves it.

## Automatic copies of each account

Every night (the first tick of the background jobs from 02:00 UTC) the API writes a copy of each
active account to a storage the deployment chooses, and keeps the newest `ENVER_BACKUP_KEEP` of
each account (14 by default); a new copy beyond that deletes the oldest. The code is in
`backend/src/enver/backups.py`.

- **What a copy holds**: the account's document, exactly what "Descargar una copia" downloads
  (`api/backup.py`): one account's data and nothing of anyone else's. Not the sign-in itself:
  the email, the password, sessions and API keys stay in the database.
- **How it is protected**: gzipped and encrypted with Fernet (AES-128-CBC with an HMAC-SHA256)
  under `ENVER_BACKUP_KEY`. Without the key a copy reveals nothing but its size; a copy changed
  by a single byte refuses to open instead of restoring something wrong.
- **Where it goes**: `user-<id>/<date and time>-<random>.enver` under `ENVER_BACKUP_STORAGE`. The
  database table `backups` indexes the copies, so that each person lists and restores only their
  own.
- **What stays in the bucket**: deleting an account removes its rows from the index but not its
  files: delete its `user-<id>/` folder in the bucket by hand. The same goes for copies made
  after the moment a Neon restore goes back to.
- **Retries**: a failed copy is retried up to five times; a retry after the copy was stored does
  not store a second one. An old copy that cannot be deleted (a key without delete permission)
  is logged and tried again the next night, without failing the new copy.
- **Off until configured**: without `ENVER_BACKUP_STORAGE` the nightly job does nothing and fails
  nothing, and Ajustes says that this installation does not make copies yet. A storage without a
  valid key makes the job fail, so that Logfire shows what is missing.

### Turning them on

1. **The background jobs must run.** Vercel functions do not run between requests: the GitHub
   Actions workflow `jobs-tick.yml` calls `/api/jobs/tick` every 10 minutes. It needs the
   variable `ENVER_CRON_SECRET` in Vercel, the same value as the repository secret `CRON_SECRET`
   in GitHub, and the repository variable `API_URL` (README, "Deploy", "Background jobs").
2. **A private bucket** in any S3-compatible storage: Cloudflare R2, Amazon S3, Backblaze B2,
   Scaleway… Better at a provider other than the database's, so that one incident cannot take
   both. Create an access key limited to that bucket that can read, write and delete objects.
3. **A key**: `cd backend && uv run enver backups new-key`. Keep a copy of it outside the
   deployment (a password manager): the copies cannot be read without it, and the key alone
   gives nothing without the bucket.
4. **The variables**, in Vercel (Settings → Environment Variables, Production), then deploy again
   so that the API reads them:

   | Variable | Value |
   | --- | --- |
   | `ENVER_BACKUP_STORAGE` | `s3://<bucket>/enver` (the part after the bucket is a folder in it; optional) |
   | `ENVER_BACKUP_KEY` | the key from step 3 |
   | `ENVER_BACKUP_S3_ACCESS_KEY_ID` | the bucket's access key id |
   | `ENVER_BACKUP_S3_SECRET_ACCESS_KEY` | its secret |
   | `ENVER_BACKUP_S3_ENDPOINT` | the storage's S3 address, e.g. `https://<account id>.r2.cloudflarestorage.com`; empty for Amazon S3 |
   | `ENVER_BACKUP_S3_REGION` | the bucket's region on Amazon S3 (`eu-central-1`…); `auto` on R2; `us-east-1` if unset |
   | `ENVER_BACKUP_KEEP` | optional: how many copies of each account to keep (14) |

   These are not the usual `AWS_*` variables on purpose: Vercel reserves those for itself.
5. **Check it** the next morning: Ajustes → Copias automáticas shows the date of the last copy.
   In Logfire, each copy is a `job back_up_account` span with a `backed up account` log; a failure
   is a `job back_up_account failed` exception, retried up to five times
   (`uv run enver jobs failed` lists the ones that gave up).

Locally, a folder works as the storage: set `ENVER_BACKUP_STORAGE=file:///tmp/enver-copias` and a
key in `backend/.env`, then `cd backend && uv run enver jobs run` runs what is due.

### Restoring

- **From Ajustes**: Copias automáticas → Restaurar on the copy you want → "Sí, restaurar". The
  account becomes exactly what it was when the copy was made; what was written afterwards is
  lost (download a copy first to keep it). It is the same import as loading a manual copy with
  "Vaciar la cuenta antes de cargar", all or nothing: a copy that cannot be read changes nothing.
- **Without the database** (it was lost): download the account's newest file from the bucket
  (`user-<id>/…`, the newest name sorts last; with several accounts, the profile's name inside a
  decrypted copy tells whose folder it is), then, with the key in the environment:

  ```bash
  cd backend && ENVER_BACKUP_KEY='<the key>' uv run enver backups decrypt <file> -o copia.json
  ```

  and load `copia.json` into the account in the new installation: Ajustes → Cargar una copia,
  with "Vaciar la cuenta antes de cargar", or `uv run enver data import --email <email> --replace copia.json`.
- **Changing the key** makes the existing copies unreadable with the new one: keep the old key
  until those copies have rotated out (`ENVER_BACKUP_KEEP` nights), and decrypt with it if needed.

## The whole database (Neon)

Neon keeps the history of the database's changes for a window that depends on the plan (hours on
the free plan, days on the paid ones; Neon's documentation on "instant restore" has the current
figures). Within that window:

- **To look before deciding**: in the Neon console, create a branch of the production branch "from
  a point in time" (Branches → New branch, then the past date and time). It is a full copy of
  the database as it was then, with its own connection string; production does not change. From
  it, one account can be taken out with `uv run enver data export --email <email> -o copia.json`
  (with `ENVER_DATABASE_URL` set to the branch's connection string) and loaded into production
  from Ajustes. Delete the branch afterwards.
- **To put the whole database back**: open the production branch and restore it to the point in
  time (Restore, or "Backup & restore"). Neon keeps the state it replaces as a backup branch, so
  the restore can be undone. Everything after that moment is lost for every account, including
  sign-ins: people may have to sign in again. The migration history is part of the database: if
  the point is older than a migration, the running API expects a schema the database no longer
  has, so run the deploy workflow by hand straight away (GitHub → Actions → Deploy → Run
  workflow), which applies the missing migrations again.
- Neon can also take **snapshots** of a branch on a schedule, on the plans that offer them. They
  stay inside Neon: they do not replace the automatic copies in another provider.

Nothing here needs the API or a deploy: it is done in Neon's console by whoever owns the project.
