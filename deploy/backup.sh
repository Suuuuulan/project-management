#!/usr/bin/env bash
# 每日备份：pg_dump 数据库 + uploads 打包，默认保留 14 天
# 用法：bash deploy/backup.sh [备份目录]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"
BACKUP_DIR="${1:-$ROOT_DIR/backups}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d_%H%M%S)"
DB_FILE="$BACKUP_DIR/db_labor_erp_${STAMP}.sql.gz"
UPLOAD_FILE="$BACKUP_DIR/uploads_${STAMP}.tar.gz"

echo "[backup] Dumping PostgreSQL..."
docker compose exec -T postgres pg_dump -U erp -d labor_erp --clean --if-exists | gzip > "$DB_FILE"

echo "[backup] Archiving uploads..."
docker compose exec -T app tar czf - -C /app uploads > "$UPLOAD_FILE"

echo "[backup] Done:"
echo "  $DB_FILE"
echo "  $UPLOAD_FILE"

# 清理 14 天前的备份
find "$BACKUP_DIR" -type f \( -name 'db_labor_erp_*.sql.gz' -o -name 'uploads_*.tar.gz' \) -mtime +14 -delete || true

# 可选：上传到对象存储 / 异地备份
# aws s3 cp "$DB_FILE" s3://YOUR_BUCKET/erp-backup/ || true
# aws s3 cp "$UPLOAD_FILE" s3://YOUR_BUCKET/erp-backup/ || true
