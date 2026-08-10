#!/usr/bin/env bash
# Tägliches Backup der VBV-Mitgliederdaten — behält die letzten 7 Tage.
# Cron (Europa/Zürich, 22:15): 15 22 * * * /opt/vbvapp_members/tools/backup-daily.sh >> /var/log/vbv-backup.log 2>&1
set -euo pipefail

APP="/opt/vbvapp_members"
STAMP="$(date +%Y-%m-%d_%H%M)"
KEEP_DAYS="${VBV_BACKUP_KEEP_DAYS:-7}"
DEST_ROOT="${VBV_BACKUP_DIR:-/opt/vbv_backups}"
DEST="$DEST_ROOT/$STAMP"

mkdir -p "$DEST" "$DEST_ROOT"

echo "[$(date -Iseconds)] Backup start → $DEST"

# 1) data/ aus dem laufenden Volume (users, tenants, progress, …)
if docker inspect vbvapp_members >/dev/null 2>&1; then
  docker cp vbvapp_members:/app/data "$DEST/data"
else
  echo "WARN: Container vbvapp_members nicht laufend — versuche Host-Pfad"
  if [ -d "$APP/data" ]; then
    cp -a "$APP/data" "$DEST/data"
  fi
fi

# 2) Brand-Packs & Tenants (Design darf nicht verloren gehen)
mkdir -p "$DEST/brand" "$DEST/tenants" "$DEST/traefik-dynamic"
[ -d "$APP/brand" ] && cp -a "$APP/brand/." "$DEST/brand/" || true
[ -d "$APP/tenants" ] && cp -a "$APP/tenants/." "$DEST/tenants/" || true
[ -d "$APP/traefik-dynamic" ] && cp -a "$APP/traefik-dynamic/." "$DEST/traefik-dynamic/" || true

# 3) Wichtige Config (ohne Secrets-Klartext in Logs)
[ -f "$APP/docker-compose.yml" ] && cp -a "$APP/docker-compose.yml" "$DEST/"
[ -f "$APP/package.json" ] && cp -a "$APP/package.json" "$DEST/"
if [ -f "$APP/.env" ]; then
  cp -a "$APP/.env" "$DEST/.env"
  chmod 600 "$DEST/.env"
fi

# 4) Manifest
{
  echo "stamp=$STAMP"
  echo "host=$(hostname)"
  echo "keep_days=$KEEP_DAYS"
  docker exec vbvapp_members wget -qO- http://127.0.0.1:3000/health?json=1 2>/dev/null || echo "health=unavailable"
} > "$DEST/MANIFEST.txt"

# 5) Packen
cd "$DEST_ROOT"
tar -czf "$STAMP.tar.gz" "$STAMP"
rm -rf "$STAMP"
chmod 600 "$STAMP.tar.gz" 2>/dev/null || true

# 6) Retention: älter als KEEP_DAYS löschen
find "$DEST_ROOT" -maxdepth 1 -type f -name '*.tar.gz' -mtime +"$KEEP_DAYS" -print -delete

echo "[$(date -Iseconds)] Backup fertig: $DEST_ROOT/$STAMP.tar.gz"
ls -lah "$DEST_ROOT" | tail -n 20
