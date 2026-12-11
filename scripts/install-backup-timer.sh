#!/usr/bin/env bash
# Instala un timer diario de systemd --user (03:00) para ejecutar `npm run db:backup`
# guardando los dumps cifrados en data/backups/ dentro del proyecto.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
NPM_BIN="$(command -v npm)"

if ! grep -qE '^BACKUP_ENCRYPTION_KEY=.{16,}' "$ROOT_DIR/.env" 2>/dev/null; then
  echo "Definí BACKUP_ENCRYPTION_KEY (>= 16 caracteres) en $ROOT_DIR/.env antes de activar el timer." >&2
  exit 1
fi

mkdir -p "$UNIT_DIR"

cat > "$UNIT_DIR/gimnasio-backup.service" <<EOF
[Unit]
Description=Backup diario cifrado de gimnasio-mvp

[Service]
Type=oneshot
WorkingDirectory=$ROOT_DIR
ExecStart=$NPM_BIN run db:backup
EOF

cat > "$UNIT_DIR/gimnasio-backup.timer" <<EOF
[Unit]
Description=Ejecuta el backup diario de gimnasio-mvp a las 03:00

[Timer]
OnCalendar=*-*-* 03:00:00
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now gimnasio-backup.timer
systemctl --user status gimnasio-backup.timer --no-pager
