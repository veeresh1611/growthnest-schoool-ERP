#!/usr/bin/env bash
set -euo pipefail
FILE="${1:?Usage: restore_postgres.sh <backup.sql.gz>}"
gunzip -c "$FILE" | psql "${PGDATABASE_URL:?Set PGDATABASE_URL}"
echo "Database restored from $FILE"
