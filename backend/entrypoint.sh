#!/bin/sh
set -e

echo "[AgroCopiloto] Aplicando migraciones de base de datos (Alembic)..."
alembic upgrade head

echo "[AgroCopiloto] Iniciando servidor FastAPI (Uvicorn) preparado para proxy Cloudflare..."
exec uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8000 \
  --proxy-headers \
  --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-*}"
