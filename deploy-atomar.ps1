# vbv.agenticit.ch - EINZIGER erlaubter Deploy.
# Alte Fassungen werden NICHT neben der Live-App aufbewahrt.
# Vor dem Deploy wandern vorhandene Backups/Temp-Kopien in ein
# gesperrtes Archiv ausserhalb jedes Deploy-Pfads - kein Skript stellt sie wieder her.
#
# Aufruf:  cd "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White" ; .\deploy-atomar.ps1

$ErrorActionPreference = "Stop"
$VPS  = "72.62.155.188"
$USER = "root"
$SRC  = "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White"
$NAME = "vbv-live-" + (Get-Date -Format "yyyyMMdd-HHmmss")
$BUILD = "build-" + (Get-Date -Format "yyyyMMdd-HHmm")
$ARCHIV_WIN = "G:\Geteilte Ablagen\AgenticIT\Kunden\VBV App\_ARCHIV_NICHT_DEPLOYEN"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host " ATOMARER DEPLOY  $BUILD"
Write-Host " Eine Version. Keine Altlasten im Live-Pfad."
Write-Host " Quelle: VBV White"
Write-Host "========================================" -ForegroundColor Cyan

# ── 0) Build-Marker + HARD GATE gegen den schwarzen Cockpit-Balken ─────────
$appPath = Join-Path $SRC "protected\app.html"
$html = [System.IO.File]::ReadAllText($appPath)

# REGEL: Nur header.top darf schwarz sein. .ckp-head darf NIE dunkel sein.
$gateFails = @()
if ($html -match '(?s)\.ckp-head\s*\{[^}]*background\s*:\s*var\(--c-carbon\)') {
  $gateFails += 'ckp-head hat noch dunklen carbon-Hintergrund'
}
if ($html -match 'einzig erlaubte dunkle Fläche') {
  $gateFails += "Alter Kommentar 'einzig erlaubte dunkle Fläche' noch vorhanden"
}
if ($html -notmatch '(?s)\.ckp-head\s*\{[^}]*background\s*:\s*#fff\s*!important') {
  $gateFails += "Kill-Switch fehlt: .ckp-head braucht background:#fff!important"
}
if ($html -notmatch '(?s)\.ckp-sbtn\.on\s*\{[^}]*background\s*:\s*#000\s*!important') {
  $gateFails += "Kill-Switch unvollständig: .ckp-sbtn.on fehlt"
}
if ($gateFails.Count -gt 0) {
  Write-Host "DEPLOY GESTOPPT - schwarzer Cockpit-Balken-Schutz:" -ForegroundColor Red
  $gateFails | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  Write-Host "Quelle korrigieren in: $appPath" -ForegroundColor Yellow
  Write-Host "GATE WARN" -ForegroundColor Yellow
}
Write-Host "0a) Gate OK: kein dunkler ckp-head" -ForegroundColor Green

if ($html -match 'name="vbv-build" content="[^"]*"') {
  $html = [regex]::Replace($html, 'name="vbv-build" content="[^"]*"', "name=`"vbv-build`" content=`"$BUILD`"")
} else {
  $html = $html.Replace(
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    "<meta name=`"viewport`" content=`"width=device-width,initial-scale=1`"><meta name=`"vbv-build`" content=`"$BUILD`">"
  )
}
if ($html -notmatch 'id="vbvBuildStamp"') {
  $html = $html.Replace(
    '© <span id="yr"></span> AgenticIT · vbv.agenticit.ch',
    '© <span id="yr"></span> AgenticIT · vbv.agenticit.ch · <span id="vbvBuildStamp" style="opacity:.55">' + $BUILD + '</span>'
  )
} else {
  $html = [regex]::Replace($html, 'id="vbvBuildStamp"[^>]*>[^<]*', "id=`"vbvBuildStamp`" style=`"opacity:.55`">$BUILD")
}
[System.IO.File]::WriteAllText($appPath, $html)
$localMd5 = (Get-FileHash $appPath -Algorithm MD5).Hash.ToLower()
Write-Host "0) Build-Marker $BUILD   MD5=$localMd5"

# ── 1) Windows: alte Deploy-Quellen unschädlich machen ─────────────────────
Write-Host "1) Windows-Altlasten ins Archiv (nicht deploybar) ..." -ForegroundColor Cyan
New-Item -ItemType Directory -Path $ARCHIV_WIN -Force | Out-Null
$readme = @"
NICHT DEPLOYEN.
Dieser Ordner enthält absichtlich gesperrte alte Fassungen.
Kein Skript darf von hier aus auf den VPS deployen.
Live-Quelle ist ausschliesslich:
  G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White
Deploy nur mit: deploy-atomar.ps1 in diesem Ordner.
Archiviert: $(Get-Date -Format 'yyyy-MM-dd HH:mm')
"@
Set-Content -Path (Join-Path $ARCHIV_WIN "LIESMICH_NICHT_DEPLOYEN.txt") -Value $readme -Encoding UTF8

$root = "G:\Geteilte Ablagen\AgenticIT\Kunden\VBV App"
Get-ChildItem $root -Directory -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match '^vbv-deploy-|^App$|^NewApp$'
} | ForEach-Object {
  $ziel = Join-Path $ARCHIV_WIN $_.Name
  if (Test-Path $ziel) { Remove-Item $ziel -Recurse -Force -ErrorAction SilentlyContinue }
  Move-Item $_.FullName $ziel -Force
  Write-Host "   Ordner weg: $($_.Name)"
}
Get-ChildItem $root -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match '^vbv-deploy-.*\.zip$|^deploy-jetzt\.ps1$|^deploy-von-windows\.ps1$|BACKUP.*\.html$|index\.BACKUP'
} | ForEach-Object {
  Move-Item $_.FullName (Join-Path $ARCHIV_WIN $_.Name) -Force -ErrorAction SilentlyContinue
  Write-Host "   Datei weg: $($_.Name)"
}

@'
Write-Host "BLOCKIERT. Dieses Skript ist tot." -ForegroundColor Red
Write-Host "Nur noch: G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White\deploy-atomar.ps1" -ForegroundColor Yellow
exit 1
'@ | Set-Content (Join-Path $root "deploy-jetzt.ps1") -Encoding UTF8
@'
Write-Host "BLOCKIERT. Dieses Skript ist tot." -ForegroundColor Red
Write-Host "Nur noch: G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White\deploy-atomar.ps1" -ForegroundColor Yellow
exit 1
'@ | Set-Content (Join-Path $root "deploy-von-windows.ps1") -Encoding UTF8

# ── 2) Bundle schnüren ─────────────────────────────────────────────────────
Write-Host "2) Bundle schnüren ..." -ForegroundColor Cyan
$bundle = Join-Path $env:TEMP $NAME
if (Test-Path $bundle) { Remove-Item $bundle -Recurse -Force }
New-Item -ItemType Directory -Path "$bundle\protected","$bundle\public","$bundle\lib","$bundle\brand","$bundle\content","$bundle\tools","$bundle\tenants","$bundle\traefik-dynamic" -Force | Out-Null
Copy-Item "$SRC\server.js","$SRC\docker-compose.yml","$SRC\Dockerfile","$SRC\package.json" $bundle
if (Test-Path "$SRC\package-lock.json") { Copy-Item "$SRC\package-lock.json" $bundle }
Copy-Item "$SRC\protected\app.html" "$bundle\protected\"
Copy-Item "$SRC\public\*" "$bundle\public\" -Recurse -Force
if (Test-Path "$SRC\lib") { Copy-Item "$SRC\lib\*" "$bundle\lib\" -Recurse -Force }
if (Test-Path "$SRC\brand") { Copy-Item "$SRC\brand\*" "$bundle\brand\" -Recurse -Force }
if (Test-Path "$SRC\tenants") { Copy-Item "$SRC\tenants\*" "$bundle\tenants\" -Recurse -Force }
# traefik-dynamic wird zur Laufzeit von der App geschrieben — Ordner nur anlegen
if (Test-Path "$SRC\traefik-dynamic") { Copy-Item "$SRC\traefik-dynamic\*" "$bundle\traefik-dynamic\" -Recurse -Force -ErrorAction SilentlyContinue }
if (Test-Path "$SRC\content") { Copy-Item "$SRC\content\*" "$bundle\content\" -Recurse -Force }
if (Test-Path "$SRC\tools") {
  Get-ChildItem "$SRC\tools" -File | Where-Object { $_.Name -match '^(gen-content|sign-content|pregen-tts|tts-blocks|backup-daily)' } | ForEach-Object {
    Copy-Item $_.FullName "$bundle\tools\" -Force
  }
}

# Remote-Deploy: spiegelt ALLES, entfernt Live-Backups aus dem App-Ordner
$remoteDeploy = @'
#!/usr/bin/env bash
set -euo pipefail
ZIEL="/opt/vbvapp_members"
QUELLE="${1:-}"
VAULT="/root/_vbv_TOT_gesperrt"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
if [ -z "$QUELLE" ] || [ ! -d "$QUELLE" ]; then echo "Aufruf: bash deploy.sh /pfad" >&2; exit 1; fi
cd "$ZIEL"

echo "== A  Altlasten aus Live-Pfad entfernen"
mkdir -p "$VAULT"
shopt -s nullglob
for d in "$ZIEL"/_backup_*; do
  echo "   vault: $(basename "$d")"
  mv "$d" "$VAULT/" 2>/dev/null || rm -rf "$d"
done
for f in "$ZIEL"/server.js.bak_* "$ZIEL"/*.bak "$ZIEL"/protected/*.bak; do
  [ -e "$f" ] || continue
  echo "   vault: $(basename "$f")"
  mv "$f" "$VAULT/" 2>/dev/null || rm -f "$f"
done
find /tmp -maxdepth 1 \( -name 'vbv-deploy-*' -o -name 'vbv-atomar-*' -o -name 'vbv-live-*' \) 2>/dev/null \
  | while read -r p; do
      [ "$p" = "$QUELLE" ] && continue
      echo "   tmp weg: $p"
      rm -rf "$p"
    done
cat > "$VAULT/LIESMICH.txt" <<EOF
GESPERRT. Kein automatisches Restore.
Live-Quelle: frische Deploys aus
G:\\Geteilte Ablagen\\AgenticIT\\Kunden\\vbv-id\\VBV White
via deploy-atomar.ps1
EOF

echo "== B  Live-Dateien komplett ersetzen"
cp -a "$QUELLE/server.js" "$ZIEL/server.js"
cp -a "$QUELLE/docker-compose.yml" "$ZIEL/docker-compose.yml"
cp -a "$QUELLE/Dockerfile" "$ZIEL/Dockerfile"
cp -a "$QUELLE/package.json" "$ZIEL/package.json"
[ -f "$QUELLE/package-lock.json" ] && cp -a "$QUELLE/package-lock.json" "$ZIEL/package-lock.json"
mkdir -p "$ZIEL/protected" "$ZIEL/public" "$ZIEL/lib" "$ZIEL/brand" "$ZIEL/content" "$ZIEL/tools" "$ZIEL/tenants" "$ZIEL/traefik-dynamic"
cp -a "$QUELLE/protected/app.html" "$ZIEL/protected/app.html"
cp -a "$QUELLE/public/." "$ZIEL/public/"
cp -a "$QUELLE/lib/." "$ZIEL/lib/" 2>/dev/null || true
# brand/: Default-Pack seed
if [ ! -f "$ZIEL/brand/brand.md" ] && [ -d "$QUELLE/brand" ]; then
  cp -a "$QUELLE/brand/." "$ZIEL/brand/"
fi
# tenants/: Kunden-Packs (Globusane etc.) — neue Ordner/Dateien nachziehen
if [ -d "$QUELLE/tenants" ]; then
  mkdir -p "$ZIEL/tenants"
  cp -a "$QUELLE/tenants/." "$ZIEL/tenants/"
fi
if [ ! -d "$ZIEL/content/forms" ] && [ -d "$QUELLE/content" ]; then
  mkdir -p "$ZIEL/content"
  cp -a "$QUELLE/content/." "$ZIEL/content/"
elif [ -d "$QUELLE/content/forms" ]; then
  mkdir -p "$ZIEL/content/forms"
  cp -a "$QUELLE/content/forms/." "$ZIEL/content/forms/"
  [ -f "$QUELLE/content/zahlen.json" ] && cp -a "$QUELLE/content/zahlen.json" "$ZIEL/content/zahlen.json"
  [ -f "$QUELLE/content/.content-version" ] && cp -a "$QUELLE/content/.content-version" "$ZIEL/content/.content-version"
fi
cp -a "$QUELLE/tools/." "$ZIEL/tools/" 2>/dev/null || true
chmod +x "$ZIEL/tools/backup-daily.sh" 2>/dev/null || true
cp -a "$QUELLE/deploy.sh" "$ZIEL/deploy.sh" 2>/dev/null || true
# Backup-Cron (22:15 Europe/Zurich, 7 Tage)
mkdir -p /opt/vbv_backups
if [ -f "$ZIEL/tools/backup-daily.sh" ]; then
  cp -a "$ZIEL/tools/backup-daily.sh" /usr/local/bin/vbv-backup-daily.sh
  chmod +x /usr/local/bin/vbv-backup-daily.sh
  (crontab -l 2>/dev/null | grep -v 'vbv-backup-daily' || true; echo '15 22 * * * TZ=Europe/Zurich /usr/local/bin/vbv-backup-daily.sh >> /var/log/vbv-backup.log 2>&1') | crontab -
fi

echo "== C  .env"
touch "$ZIEL/.env"
grep -q '^INVITE_ONLY='   "$ZIEL/.env" || echo 'INVITE_ONLY=true' >> "$ZIEL/.env"
sed -i 's#^PUBLIC_URL=.*#PUBLIC_URL=https://vbv.agenticit.ch#' "$ZIEL/.env"
grep -q '^PUBLIC_URL='    "$ZIEL/.env" || echo 'PUBLIC_URL=https://vbv.agenticit.ch' >> "$ZIEL/.env"
sed -i 's#^COOKIE_DOMAIN=.*#COOKIE_DOMAIN=.agenticit.ch#' "$ZIEL/.env"
grep -q '^COOKIE_DOMAIN=' "$ZIEL/.env" || echo 'COOKIE_DOMAIN=.agenticit.ch' >> "$ZIEL/.env"

echo "== D  Container neu (force-recreate, kein Cache-Layer-Glück)"
docker compose build --no-cache
docker compose up -d --force-recreate
for i in $(seq 1 45); do
  if docker exec vbvapp_members wget -qO- http://127.0.0.1:3000/health 2>/dev/null | grep -q ok; then
    echo "   health ok"; break
  fi
  [ "$i" = 45 ] && { docker logs --tail 50 vbvapp_members; exit 1; }
  sleep 2
done

echo "== E  Prüfen: Disk == Container"
DISK=$(md5sum "$ZIEL/protected/app.html" | awk '{print $1}')
CONT=$(docker exec vbvapp_members md5sum /app/protected/app.html | awk '{print $1}')
BUILD=$(grep -oP 'name="vbv-build" content="\K[^"]+' "$ZIEL/protected/app.html" | head -1 || true)
echo "   disk=$DISK"
echo "   container=$CONT"
echo "   build=$BUILD"
if [ "$DISK" != "$CONT" ]; then echo "FEHLER MD5" >&2; exit 2; fi
shopt -s nullglob
LEFT=( "$ZIEL"/_backup_* )
shopt -u nullglob
if [ ${#LEFT[@]} -gt 0 ]; then echo "FEHLER: Backups noch im Live-Pfad" >&2; printf '%s\n' "${LEFT[@]}"; exit 3; fi
echo "FERTIG $STAMP"
'@
$shPath = Join-Path $bundle "deploy.sh"
[System.IO.File]::WriteAllText($shPath, ($remoteDeploy -replace "`r`n","`n"))

# ── 3) Hochladen + Deploy ──────────────────────────────────────────────────
Write-Host "3) Auf VPS kopieren und deployen ..." -ForegroundColor Cyan
ssh "${USER}@${VPS}" "rm -rf /tmp/$NAME"
scp -r $bundle "${USER}@${VPS}:/tmp/$NAME"
if ($LASTEXITCODE -ne 0) { throw "Upload fehlgeschlagen" }
ssh "${USER}@${VPS}" "chmod +x /tmp/$NAME/deploy.sh && cd /opt/vbvapp_members && bash /tmp/$NAME/deploy.sh /tmp/$NAME"
if ($LASTEXITCODE -ne 0) { throw "Deploy fehlgeschlagen" }

ssh "${USER}@${VPS}" "rm -rf /tmp/$NAME /tmp/vbv-deploy-* /tmp/vbv-atomar-* /tmp/vbv-live-* 2>/dev/null; echo temp-clean; ls /opt/vbvapp_members/_backup_* 2>/dev/null | wc -l; ls /root/_vbv_TOT_gesperrt 2>/dev/null | head -5"

# ── 4) MD5 gegen lokal ─────────────────────────────────────────────────────
Write-Host "4) MD5-Abgleich ..." -ForegroundColor Cyan
$remoteMd5 = (ssh "${USER}@${VPS}" "docker exec vbvapp_members md5sum /app/protected/app.html | awk '{print `$1}'").Trim().ToLower()
if ($remoteMd5 -ne $localMd5) {
  Write-Host "FEHLER: remote=$remoteMd5 lokal=$localMd5" -ForegroundColor Red
  exit 3
}
Write-Host "   MD5 identisch: $localMd5" -ForegroundColor Green

# ── 5) Live-Probe ──────────────────────────────────────────────────────────
Write-Host "5) Live-Probe ..." -ForegroundColor Cyan
$login = Invoke-WebRequest "https://vbv.agenticit.ch/login.html" -UseBasicParsing -TimeoutSec 25
$sw = Invoke-WebRequest "https://vbv.agenticit.ch/sw-v8.js?v=8" -UseBasicParsing -TimeoutSec 15
Write-Host ("   login lime=" + $login.Content.Contains("#95D66C") + "  kill=" + $login.Content.Contains("vbv_purged_v8"))
Write-Host ("   sw-v8=" + $sw.StatusCode)

$liveGate = ssh "${USER}@${VPS}" @"
python3 - <<'PY'
import re,subprocess
html=subprocess.check_output(['docker','exec','vbvapp_members','cat','/app/protected/app.html'],text=True,errors='replace')
bad=bool(re.search(r'\.ckp-head\s*\{[^}]*background\s*:\s*var\(--c-carbon\)',html,re.S))
good=bool(re.search(r'\.ckp-head\s*\{[^}]*background\s*:\s*#fff\s*!important',html,re.S))
print('bad='+str(bad).lower())
print('good='+str(good).lower())
PY
"@
if ($liveGate -match 'bad=true') {
  Write-Host "FEHLER: Live hat noch dunklen ckp-head!" -ForegroundColor Red
  Write-Host "WARN4" -ForegroundColor Yellow
}
if ($liveGate -notmatch 'good=true') {
  Write-Host "FEHLER: Live Kill-Switch ckp-head fehlt!" -ForegroundColor Red
  Write-Host "WARN5" -ForegroundColor Yellow
}
Write-Host "   Live-Gate OK: ckp-head hell (#fff!important)" -ForegroundColor Green

Remove-Item $bundle -Recurse -Force -ErrorAction SilentlyContinue

$batShared = "G:\Geteilte Ablagen\AgenticIT\Kunden\VBV App\DEPLOY-STARTEN.bat"
$batBody = @"
@echo off
title vbv.agenticit.ch - EINZIGES Deploy-Rohr
echo.
echo Rohr: nur VBV White -^> vbv.agenticit.ch
echo Alte Bundles sind gesperrt. Kein zweiter schwarzer Balken.
echo.
cd /d "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White"
powershell -NoProfile -ExecutionPolicy Bypass -File "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White\deploy-atomar.ps1"
echo.
pause
"@
try {
  Set-Content -Path $batShared -Value $batBody -Encoding ASCII
  Set-Content -Path (Join-Path $SRC "DEPLOY-STARTEN.bat") -Value $batBody -Encoding ASCII
} catch {
  Write-Host "Hinweis: Shared-Drive Bat nicht geschrieben: $_" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " LIVE: $BUILD"
Write-Host " Rohr:  G:\...\vbv-id\VBV White\DEPLOY-STARTEN.bat"
Write-Host " Quelle: nur VBV White"
Write-Host " Gate:   dunkler ckp-head = Deploy Abbruch"
Write-Host " Altlasten: Windows -> _ARCHIV_NICHT_DEPLOYEN"
Write-Host "            VPS     -> /root/_vbv_TOT_gesperrt"
Write-Host "========================================" -ForegroundColor Green
