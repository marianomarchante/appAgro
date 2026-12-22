#!/usr/bin/env bash
# ==============================================================================
# Inicializa /home/mm/appAgro/.env en el servidor 192.168.100.190 (permisos 600)
# No sobrescribe si ya existe .env (conserva contraseñas y claves en re-despliegues)
# Uso: bash /home/mm/appAgro/scripts/init-server-env.sh [GEMINI_API_KEY] [CLOUDFLARE_TUNNEL_TOKEN]
# ==============================================================================
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${PROJECT_DIR}/.env"
PASSED_GEMINI_KEY="${1:-}"
PASSED_CF_TOKEN="${2:-}"

if [ -f "$ENV_FILE" ]; then
  echo "[INFO] Ya existe ${ENV_FILE}. Se conserva intacto."
  if [ -n "$PASSED_GEMINI_KEY" ] && grep -qE '^GEMINI_API_KEY=[[:space:]]*$' "$ENV_FILE"; then
    sed -i "s|^GEMINI_API_KEY=.*|GEMINI_API_KEY=${PASSED_GEMINI_KEY}|" "$ENV_FILE"
    echo "[OK] GEMINI_API_KEY actualizada en ${ENV_FILE}."
  fi
  if [ -n "$PASSED_CF_TOKEN" ] && grep -qE '^CLOUDFLARE_TUNNEL_TOKEN=[[:space:]]*$' "$ENV_FILE"; then
    sed -i "s|^CLOUDFLARE_TUNNEL_TOKEN=.*|CLOUDFLARE_TUNNEL_TOKEN=${PASSED_CF_TOKEN}|" "$ENV_FILE"
    echo "[OK] CLOUDFLARE_TUNNEL_TOKEN actualizado en ${ENV_FILE}."
  fi
  exit 0
fi

PG_PASS="$(openssl rand -hex 20)"
USE_VERTEX=""
case "$PASSED_GEMINI_KEY" in
  AQ.*) USE_VERTEX="true" ;;
esac

cat <<EOF > "$ENV_FILE"
# ==============================================================================
# AgroCopiloto - Produccion en servidor 192.168.100.190 (/home/mm/appAgro/.env)
# ==============================================================================

GEMINI_API_KEY=${PASSED_GEMINI_KEY}
GEMINI_USE_VERTEXAI=${USE_VERTEX}
GEMINI_MODEL_FAST=gemini-2.5-flash
GEMINI_MODEL_PRO=gemini-2.5-pro

POSTGRES_USER=agrocopiloto
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_DB=agrocopiloto
DATABASE_URL=postgresql+psycopg://agrocopiloto:${PG_PASS}@db:5432/agrocopiloto

APP_ENV=production
LOG_LEVEL=INFO
AUTO_SEED_DEMO=true
MAX_UPLOAD_MB=25
CORS_ORIGINS=https://agro.villartero.com,http://192.168.100.190:3010,http://localhost:3010
FORWARDED_ALLOW_IPS=*
PUBLIC_APP_URL=https://agro.villartero.com

BACKEND_INTERNAL_URL=http://backend:8000
NEXT_PUBLIC_API_BASE_URL=

FRONTEND_HOST_BIND=0.0.0.0
FRONTEND_PORT=3010
BACKEND_HOST_BIND=127.0.0.1
BACKEND_PORT=8010

CLOUDFLARE_TUNNEL_TOKEN=${PASSED_CF_TOKEN}
EOF

chmod 600 "$ENV_FILE"
echo "[OK] ${ENV_FILE} creado con permisos 600 y POSTGRES_PASSWORD aleatorio (puerto 3010)."
