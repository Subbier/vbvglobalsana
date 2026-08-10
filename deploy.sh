#!/usr/bin/env bash
# vbv.agenticit.ch — Deploy auf dem VPS.
# Aufruf im Ordner des Mitgliederbereichs (dort, wo docker-compose.yml liegt):
#   bash deploy.sh /pfad/zum/entpackten/bundle
set -euo pipefail

ZIEL="$(pwd)"
QUELLE="${1:-}"
STAMP="$(date +%Y-%m-%d_%H%M)"

if [ -z "$QUELLE" ] || [ ! -d "$QUELLE" ]; then
  echo "Aufruf: bash deploy.sh /pfad/zum/bundle" >&2; exit 1
fi
if [ ! -f "$ZIEL/docker-compose.yml" ]; then
  echo "Hier liegt keine docker-compose.yml. Bitte im Ordner des Mitgliederbereichs ausfuehren." >&2; exit 1
fi

echo "== 1/6  Sicherung anlegen"
mkdir -p "$ZIEL/_backup_$STAMP"
for f in server.js docker-compose.yml protected/app.html public/manifest.webmanifest public/sw.js public/login.html public/register.html; do
  [ -f "$ZIEL/$f" ] && { mkdir -p "$ZIEL/_backup_$STAMP/$(dirname "$f")"; cp "$ZIEL/$f" "$ZIEL/_backup_$STAMP/$f"; }
done
docker run --rm -v vbvapp_data:/d -v "$ZIEL/_backup_$STAMP":/b alpine \
  sh -c 'cd /d && tar czf /b/data.tar.gz .' 2>/dev/null || echo "   (Datenvolumen-Sicherung uebersprungen)"
echo "   Sicherung: $ZIEL/_backup_$STAMP"

echo "== 2/6  Neue Dateien einspielen"
cp "$QUELLE/server.js"                     "$ZIEL/server.js"
cp "$QUELLE/docker-compose.yml"            "$ZIEL/docker-compose.yml"
cp "$QUELLE/protected/app.html"            "$ZIEL/protected/app.html"
cp "$QUELLE/public/login.html"             "$ZIEL/public/login.html"
cp "$QUELLE/public/register.html"          "$ZIEL/public/register.html"
cp "$QUELLE/public/manifest.webmanifest"   "$ZIEL/public/manifest.webmanifest"
cp "$QUELLE/public/sw.js"                  "$ZIEL/public/sw.js"
cp "$QUELLE/public/sw-v8.js"               "$ZIEL/public/sw-v8.js" 2>/dev/null || true
# Alle übrigen Public-Dateien mitkopieren (Icons etc. bleiben erhalten)
if [ -d "$QUELLE/public" ]; then
  cp -n "$QUELLE/public/"* "$ZIEL/public/" 2>/dev/null || true
fi

# Vorproduzierte Vorlese-Dateien. Bestehende bleiben liegen, neue kommen dazu —
# so kann der Lehrgang in Etappen vertont werden, ohne dass etwas verloren geht.
if [ -d "$QUELLE/audio" ]; then
  mkdir -p "$ZIEL/audio"
  cp -n "$QUELLE/audio"/*.mp3 "$ZIEL/audio/" 2>/dev/null || true
  [ -f "$QUELLE/audio/_karte.json" ] && cp "$QUELLE/audio/_karte.json" "$ZIEL/audio/"
  echo "   Vorlese-Dateien: $(ls -1 "$ZIEL/audio"/*.mp3 2>/dev/null | wc -l)"
fi

echo "== 3/6  .env ergaenzen"
touch "$ZIEL/.env"
grep -q '^INVITE_ONLY='   "$ZIEL/.env" || echo 'INVITE_ONLY=true' >> "$ZIEL/.env"
sed -i 's#^PUBLIC_URL=.*#PUBLIC_URL=https://vbv.agenticit.ch#' "$ZIEL/.env"
grep -q '^PUBLIC_URL='    "$ZIEL/.env" || echo 'PUBLIC_URL=https://vbv.agenticit.ch' >> "$ZIEL/.env"
# Cookie-Domain: ohne diese Zeile bliebe ein altes ".vbv.app" stehen und
# der Browser wuerde das Login-Cookie auf der neuen Domain verwerfen.
sed -i 's#^COOKIE_DOMAIN=.*#COOKIE_DOMAIN=.agenticit.ch#' "$ZIEL/.env"
grep -q '^COOKIE_DOMAIN=' "$ZIEL/.env" || echo 'COOKIE_DOMAIN=.agenticit.ch' >> "$ZIEL/.env"
for k in PUBLIC_URL INVITE_ONLY COOKIE_DOMAIN; do
  echo "   $k=$(grep "^$k=" "$ZIEL/.env" | cut -d= -f2-)"
done

echo "== 4/6  Container bauen und starten"
docker compose up -d --build

echo "== 5/6  Warten bis gesund"
for i in $(seq 1 30); do
  if docker exec vbvapp_members wget -qO- http://127.0.0.1:3000/health 2>/dev/null | grep -q ok; then
    echo "   /health antwortet ok"; break
  fi
  [ "$i" = 30 ] && { echo "   /health antwortet nicht. Log:"; docker logs --tail 60 vbvapp_members; exit 1; }
  sleep 2
done

echo "== 6/6  Von aussen pruefen"
for u in https://vbv.agenticit.ch/health https://vbv.agenticit.ch/api/config; do
  printf '   %-42s ' "$u"; curl -fsS --max-time 15 "$u" || echo "FEHLER"; echo
done
printf '   %-42s ' "301 von app.vbv.app"
curl -sS -o /dev/null -w '%{http_code} -> %{redirect_url}\n' --max-time 15 https://app.vbv.app/

echo
echo "Fertig. Sicherung liegt in $ZIEL/_backup_$STAMP"
echo "Zuruecksetzen:  cp -r _backup_$STAMP/* . && docker compose up -d --build"
echo
echo "Hinweis: Durch den Domainwechsel werden bestehende Anmeldungen ungueltig."
echo "Alle Nutzer muessen sich auf https://vbv.agenticit.ch einmal neu anmelden."
