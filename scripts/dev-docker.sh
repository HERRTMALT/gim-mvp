#!/usr/bin/env bash
# Levanta el entorno de desarrollo local containerizado (db + backend + frontend).
# Uso:
#   ./scripts/dev-docker.sh          # levanta (build si hace falta) en primer plano
#   ./scripts/dev-docker.sh up -d    # levanta en segundo plano
#   ./scripts/dev-docker.sh down     # detiene y elimina contenedores/red (conserva volúmenes)
#   ./scripts/dev-docker.sh logs     # sigue logs
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE=(docker compose -f docker-compose.dev.yml)

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: docker no está instalado." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Error: se necesita Docker Compose v2 (docker compose)." >&2
  exit 1
fi

if [ ! -f .env ]; then
  echo "No existe .env. Crealo desde la plantilla:" >&2
  echo "  cp .env.example .env" >&2
  echo "Luego definí al menos SESSION_SECRET y OWNER_PASSWORD (u OWNER_PASSWORD_HASH)." >&2
  exit 1
fi

# Validación mínima (no se imprimen valores).
missing=()
for key in SESSION_SECRET; do
  if ! grep -qE "^${key}=.+" .env; then missing+=("$key"); fi
done
if ! grep -qE "^OWNER_PASSWORD_HASH=.+" .env && ! grep -qE "^OWNER_PASSWORD=.+" .env; then
  missing+=("OWNER_PASSWORD o OWNER_PASSWORD_HASH")
fi
if [ "${#missing[@]}" -gt 0 ]; then
  echo "Faltan variables en .env: ${missing[*]}" >&2
  exit 1
fi

cmd="${1:-up}"
shift || true

case "$cmd" in
  up)
    echo "Levantando db + backend + frontend (dev)..."
    echo "  Frontend: http://localhost:${FRONTEND_PORT:-5173}"
    echo "  Backend:  http://localhost:${BACKEND_PORT:-3000}/api/health"
    echo "  DB:       localhost:${DB_PORT:-5432} (postgres/gimnasio)"
    exec "${COMPOSE[@]}" up --build "$@"
    ;;
  down)
    exec "${COMPOSE[@]}" down "$@"
    ;;
  logs|ps|restart|stop|start|exec|build|config)
    exec "${COMPOSE[@]}" "$cmd" "$@"
    ;;
  *)
    exec "${COMPOSE[@]}" "$cmd" "$@"
    ;;
esac
