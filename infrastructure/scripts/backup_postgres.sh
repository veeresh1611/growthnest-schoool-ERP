#!/usr/bin/env bash
set -euo pipefail
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"
OUT_FILE="$BACKUP_DIR/growthnest_erp_${TIMESTAMP}.sql.gz"
pg_dump "${PGDATABASE_URL:?Set PGDATABASE_URL}" --format=plain --no-owner --no-acl | gzip > "$OUT_FILE"
echo "Backup saved to $OUT_FILE"
