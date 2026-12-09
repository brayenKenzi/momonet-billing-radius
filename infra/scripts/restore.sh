#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Pemakaian: $0 <path-ke-momonet_backup_YYYYMMDD_HHMMSS.tar.gz>"
  exit 1
fi

ARCHIVE_PATH="$1"
PROJECT_DIR="${PROJECT_DIR:-/opt/billing-radius}"
TMP_DIR="$(mktemp -d)"

trap 'rm -rf "${TMP_DIR}"' EXIT

if [ ! -f "${ARCHIVE_PATH}" ]; then
  echo "Error: File backup tidak ditemukan: ${ARCHIVE_PATH}"
  exit 1
fi

cd "${PROJECT_DIR}"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

PG_USER="${POSTGRES_USER:-momonet_admin}"

echo "[Restore] Mengekstrak arsip ${ARCHIVE_PATH}..."
tar -xzf "${ARCHIVE_PATH}" -C "${TMP_DIR}"

echo "[Restore] Memastikan service postgres aktif..."
docker compose up -d postgres
until docker compose exec -T postgres pg_isready -U "${PG_USER}" >/dev/null 2>&1; do
  sleep 2
done

echo "[Restore] Memulihkan billing_db..."
docker compose exec -T postgres pg_restore -U "${PG_USER}" --clean --if-exists -d billing_db < "${TMP_DIR}/billing_db.dump"

echo "[Restore] Memulihkan radius_db..."
docker compose exec -T postgres pg_restore -U "${PG_USER}" --clean --if-exists -d radius_db < "${TMP_DIR}/radius_db.dump"

if [ -f "${TMP_DIR}/uploads.tar.gz" ]; then
  echo "[Restore] Memulihkan volume uploads..."
  docker run --rm -v momonet-billing-radius_uploads_data:/data -v "${TMP_DIR}:/in:ro" alpine \
    sh -c "rm -rf /data/* && tar -xzf /in/uploads.tar.gz -C /data"
fi

echo "[Restore] Menjalankan ulang seluruh stack..."
docker compose up -d

echo "[Restore] Pemulihan selesai."
