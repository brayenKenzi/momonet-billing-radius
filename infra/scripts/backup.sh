#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${PROJECT_DIR:-/opt/billing-radius}"
BACKUP_ROOT="${BACKUP_ROOT:-${PROJECT_DIR}/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
WORK_DIR="${BACKUP_ROOT}/tmp_${TIMESTAMP}"

cd "${PROJECT_DIR}"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

PG_USER="${POSTGRES_USER:-momonet_admin}"
mkdir -p "${WORK_DIR}"

echo "[Backup] Memulai backup billing_db & radius_db pada ${TIMESTAMP}..."
docker compose exec -T postgres pg_dump -U "${PG_USER}" -Fc billing_db > "${WORK_DIR}/billing_db.dump"
docker compose exec -T postgres pg_dump -U "${PG_USER}" -Fc radius_db > "${WORK_DIR}/radius_db.dump"

echo "[Backup] Mengarsipkan konfigurasi & uploads..."
tar -czf "${WORK_DIR}/config_and_env.tar.gz" \
  $( [ -f .env ] && echo ".env" ) \
  infra/freeradius \
  docker-compose.yml

# Backup volume uploads jika ada
if docker volume inspect momonet-billing-radius_uploads_data >/dev/null 2>&1; then
  docker run --rm -v momonet-billing-radius_uploads_data:/data:ro -v "${WORK_DIR}:/out" alpine \
    tar -czf /out/uploads.tar.gz -C /data .
fi

FINAL_ARCHIVE="${BACKUP_ROOT}/momonet_backup_${TIMESTAMP}.tar.gz"
tar -czf "${FINAL_ARCHIVE}" -C "${WORK_DIR}" .
rm -rf "${WORK_DIR}"

echo "[Backup] Rotasi backup lebih lama dari ${RETENTION_DAYS} hari..."
find "${BACKUP_ROOT}" -maxdepth 1 -name "momonet_backup_*.tar.gz" -type f -mtime +"${RETENTION_DAYS}" -delete

echo "[Backup] Selesai: ${FINAL_ARCHIVE} ($(du -h "${FINAL_ARCHIVE}" | cut -f1))"
