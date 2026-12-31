#!/bin/sh
set -e
echo "[entrypoint] Running database migration..."
node dist/scripts/migrate.js
if [ "${SEED_ON_START:-false}" = "true" ]; then
  echo "[entrypoint] Seeding demo data (skipped if users exist)..."
  node dist/seed.js || echo "[entrypoint] seed skipped/failed"
fi
exec node dist/index.js
