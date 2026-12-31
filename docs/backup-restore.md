# Backups and restore

Written 2026-12-31 for launch. Nothing here is turned on yet: enabling
backups, picking the Storage option and running the restore drill are
Landy's (**OWNER**) steps. Firebase project: `landmark-hunters-284ab`.
Never restore into or import into production while testing; the drill goes
into a separate scratch project.

Before any command: `gcloud auth login`, then
`gcloud config set project landmark-hunters-284ab`. Find the database's
location (needed below) with:

```
gcloud firestore databases describe --database='(default)' --format='value(locationId)'
```

Call it `LOCATION` below.

## 1. Firestore: point-in-time recovery (PITR)

Keeps every version of every document for 7 days, so a bad write or a bad
script can be read back as of any minute in that window. Billed as extra
storage.

```
gcloud firestore databases update --database='(default)' --enable-pitr
gcloud firestore databases describe --database='(default)' \
  --format='value(pointInTimeRecoveryEnablement,earliestVersionTime)'
```

Use it by exporting the database as it was at a past minute (whole minute,
UTC, within the last 7 days), then importing that export into the scratch
project (section 4):

```
gcloud firestore export gs://BACKUP_BUCKET/pitr/2026-12-31T15-00Z \
  --database='(default)' --snapshot-time=2026-12-31T15:00:00Z
```

## 2. Firestore: scheduled backups

Managed backups, kept for up to 14 weeks, no bucket needed. A daily and a
weekly schedule:

```
gcloud firestore backups schedules create --database='(default)' \
  --recurrence=daily --retention=7d
gcloud firestore backups schedules create --database='(default)' \
  --recurrence=weekly --day-of-week=SUN --retention=14w
gcloud firestore backups schedules list --database='(default)'
gcloud firestore backups list --location=LOCATION
```

A backup restores only into a new database (section 4).

## 3. Firestore: one-off export to a bucket

For a copy that can leave the project (and the scratch-project drill),
`scripts/backup-export.sh` runs `gcloud firestore export`. Dry run by default:

```
BACKUP_BUCKET=gs://BACKUP_BUCKET scripts/backup-export.sh          # prints the command
BACKUP_BUCKET=gs://BACKUP_BUCKET scripts/backup-export.sh --run    # does it
```

The bucket should be in the same location as the database. The project's
Firestore service agent (`service-PROJECT_NUMBER@gcp-sa-firestore.iam.gserviceaccount.com`)
needs write access to it. An export is billed as one read per document.

## 4. Restore drill into a scratch project (OWNER)

Do this once before launch and after any big schema change. Write down how
long it took.

1. Create a scratch project (for example `lh-restore-drill`), with Firestore
   in the same `LOCATION`. Never reuse the production project for this.
2. Make an export (section 3, or a PITR export from section 1).
3. Let the scratch project read it: grant its Firestore service agent
   `roles/storage.objectViewer` on the bucket.
   ```
   gcloud storage buckets add-iam-policy-binding gs://BACKUP_BUCKET \
     --member=serviceAccount:service-SCRATCH_PROJECT_NUMBER@gcp-sa-firestore.iam.gserviceaccount.com \
     --role=roles/storage.objectViewer
   ```
4. Import into the scratch project:
   ```
   gcloud firestore import gs://BACKUP_BUCKET/firestore/STAMP --project=lh-restore-drill
   gcloud firestore operations list --project=lh-restore-drill
   ```
5. Check: document counts for `users`, `checkins` and a few others match
   (Firestore console, or a count query), and a known user's profile, ratings
   and trips are there.
6. Delete the scratch project, or its database, when done.

A scheduled backup (section 2) restores into a new database in the same
project, not another project:

```
gcloud firestore databases restore \
  --source-backup=projects/landmark-hunters-284ab/locations/LOCATION/backups/BACKUP_ID \
  --destination-database=restore-drill
```

That is safe for the app (it only reads `(default)`), but delete
`restore-drill` afterwards so it isn't billed.

## 5. Cloud Storage (photos): decision owed

User photos live in the Firebase Storage bucket. Firestore backups don't
cover them. Options:

| Option | Protects against | Cost and effort |
| --- | --- | --- |
| A. Soft delete (on by default for new buckets, 7 days) raised to 30 days | Accidental deletes and overwrites, for 30 days | Storage for deleted objects only. One command. |
| B. Object versioning plus a lifecycle rule that drops old versions after 30 days | Overwrites and deletes | Similar to A; more moving parts. |
| C. Nightly Storage Transfer Service job to a bucket in another project | Losing the bucket or the project | Double storage; a transfer job to set up and watch. |
| D. Nothing beyond the default | Little | Free. |

Recommendation: A now (one command, covers the likely mistake, a bad delete
script), C later once there are many photos worth keeping off-project.

```
gcloud storage buckets describe gs://STORAGE_BUCKET --format='value(soft_delete_policy)'
gcloud storage buckets update gs://STORAGE_BUCKET --soft-delete-duration=30d
```

`STORAGE_BUCKET` is the value of `VITE_FIREBASE_STORAGE_BUCKET` (never paste
keys or secrets here). Account deletion (`api/_lib/accountWipe.js`) deletes a
user's photos on purpose; with soft delete they stay recoverable for the
retention window, which the privacy policy should allow for (owner decision).

## 6. What's owed (OWNER)

1. Turn on PITR (section 1).
2. Create the daily and weekly backup schedules (section 2).
3. Pick the Storage option (section 5) and run its command.
4. Run the restore drill (section 4) and note the time it took in
   `docs/open-work.md`.
