#!/usr/bin/env bash
# A one-off Firestore export to a Cloud Storage bucket (docs/backup-restore.md).
# Dry run by default: it only prints the gcloud command. Add --run to do it.
#
#   BACKUP_BUCKET=gs://my-backup-bucket scripts/backup-export.sh
#   BACKUP_BUCKET=gs://my-backup-bucket scripts/backup-export.sh --run
#   BACKUP_BUCKET=gs://... scripts/backup-export.sh --collections users,checkins
#
# Env:
#   BACKUP_BUCKET  required, gs://bucket (no trailing slash). Use a bucket in
#                  the same location as the database, ideally in another
#                  project so a project-level mistake can't delete both.
#   PROJECT        defaults to landmark-hunters-284ab.
#   DATABASE       defaults to (default).
#
# An export reads every document it copies, so it is billed as reads. It
# never writes to Firestore. Needs `gcloud auth login` as someone with
# Cloud Datastore Import Export Admin on the project and write access to the
# bucket for the project's Firestore service agent.
set -euo pipefail

PROJECT="${PROJECT:-landmark-hunters-284ab}"
DATABASE="${DATABASE:-(default)}"
RUN=0
COLLECTIONS=""

while [ $# -gt 0 ]; do
  case "$1" in
    --run) RUN=1 ;;
    --collections) shift; COLLECTIONS="${1:-}" ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

if [ -z "${BACKUP_BUCKET:-}" ]; then
  echo "Set BACKUP_BUCKET=gs://<bucket> first (see docs/backup-restore.md)." >&2
  exit 2
fi
case "$BACKUP_BUCKET" in
  gs://*) ;;
  *) echo "BACKUP_BUCKET must start with gs://" >&2; exit 2 ;;
esac

STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
DEST="${BACKUP_BUCKET%/}/firestore/${STAMP}"

CMD=(gcloud firestore export "$DEST" --project="$PROJECT" --database="$DATABASE" --async)
if [ -n "$COLLECTIONS" ]; then
  CMD+=(--collection-ids="$COLLECTIONS")
fi

if [ "$RUN" -ne 1 ]; then
  echo "Dry run. This would run:"
  printf '  %q' "${CMD[@]}"
  echo
  echo "Add --run to start the export."
  exit 0
fi

echo "Starting export of $PROJECT/$DATABASE to $DEST"
"${CMD[@]}"
echo "Check progress: gcloud firestore operations list --project=$PROJECT --database=$DATABASE"
