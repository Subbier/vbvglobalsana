# Deploy-Bundle-Test — vbv.agenticit.ch Mitgliederbereich (Nachtest)

Bundle: `/home/claude/vbv/deploy/` · Testdatum: 2026-08-02 · Bundle-Dateien wurden **nicht verändert**, alle Tests liefen gegen Kopien in `/tmp/`.

## Gesamtergebnis

**Der Cookie-Fehler aus dem vorherigen Bericht ist behoben und wurde vollständig nachgetestet.** Der komplette Login-, Registrierungs- und Einladungsweg funktioniert jetzt in einem echten Browser (Chromium/Playwright), sowohl mit automatisch abgeleiteter Cookie-Domain als auch mit `COOKIE_DOMAIN=host`. Alle vier zu prüfenden Bereiche bestanden, keine neuen kritischen Befunde.

---

## 1 · Cookie — Server real gestartet, beide Varianten geprüft

Kopie in `/tmp/vbvdeploy2`, `npm install` (89 Pakete, ohne Fehler), `data/`-Ordner angelegt.

### 1a) `PUBLIC_URL=http://127.0.0.1:PORT` (kein `COOKIE_DOMAIN` gesetzt)
`Set-Cookie: vbv_token=…; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=None` — **kein `Domain=`-Attribut**, korrektes Host-Cookie. Bestätigt per `curl`-Header und per **echtem Chromium** (Playwright): Login → Redirect auf `/app`, Cookie im Browser sichtbar (`domain: "127.0.0.1"`), `/app` bleibt nach `goto` und nach `reload()` erreichbar (kein Rückfall auf `/login.html`). Chromium akzeptiert das `Secure`-Cookie hier, weil `127.0.0.1` als "potentially trustworthy origin" gilt — funktioniert also auch ohne TLS beim lokalen Testen.

### 1b) `COOKIE_DOMAIN=host` (Spezialwert, erzwingt Host-Cookie)
Gleiches Ergebnis wie 1a: `Set-Cookie` ohne `Domain=`-Attribut, unabhängig von `PUBLIC_URL`.

### 1c) `PUBLIC_URL=https://vbv.agenticit.ch` (kein `COOKIE_DOMAIN`, wie auf dem VPS nach `deploy.sh`)
`Set-Cookie: …; Domain=.agenticit.ch; …` — korrekt aus `PUBLIC_URL` abgeleitet, deckt `vbv.agenticit.ch` sowie mögliche weitere `*.agenticit.ch`-Subdomains ab.

**Voller Weg im Browser (Login → `/app` → Reload → weiterhin angemeldet):** bestanden, mit realem HTTP-Server (kein `file://`), Chromium, Viewport 390×844.

**CORS:** `Origin: https://vbv.agenticit.ch`, `https://agenticit.ch` und weiterhin `https://vbv.app` liefern korrekt `Access-Control-Allow-Origin` — alte und neue Domain sind gleichzeitig abgedeckt.

Kleine Ungenauigkeit in der Änderungsbeschreibung: Es gibt **drei** tatsächliche `Set-Cookie`-Aufrufstellen (Register/Login/Logout, Zeilen 220/229/235), nicht vier — alle drei laufen korrekt über `cookieOpts()`. Kein funktionaler Fehler, nur eine Zählabweichung im Freitext.

---

## 2 · Einladungsweg von Anfang bis Ende

Superadmin-Konto `sr@agenticit.ch` von Hand in `data/users.json` angelegt (Default-`SUPERADMINS`/`ROOT_ADMIN` zeigt jetzt korrekt auf `sr@agenticit.ch`, nicht mehr auf die alte Domain). Angemeldet, `POST /api/admin/invite` aufgerufen → Link erhalten:
```
http://127.0.0.1:3921/register.html?invite=<token>
```
Link im Browser geöffnet: **`register.html` zeigt E-Mail, Vor- und Nachname korrekt vorausgefüllt** (Screenshot `33_live_einladung.png`). Telefonnummer und Passwort ergänzt, „Konto erstellen" geklickt → `POST /api/register` → `200 {"ok":true}` → automatischer Redirect auf `/app`, Cookie gesetzt, `/app` bleibt nach Reload erreichbar.

Zusätzlich direkt geprüft: `GET /api/invite?token=<tok>` **und** `GET /api/invite?invite=<tok>` liefern beide `200` mit identischen Daten — der Parametername passt jetzt in beide Richtungen zusammen (register.html fragt immer mit `token=` ab, der von `inviteLink()` erzeugte Link nutzt `invite=`).

---

## 3 · Übrige Prüfungen aus dem vorherigen Bericht — erneut bestanden

| Check | Ergebnis |
|---|---|
| `GET /health` | `200 ok` |
| `GET /api/config` | `200 {"inviteOnly":true}` |
| `GET /` ohne Login | `302` → `/login.html` |
| `GET /app` ohne Login | `302` → `/login.html` |
| `POST /api/register` ohne Einladung | `403`, passende Fehlermeldung, kein Konto angelegt |
| `GET /manifest.webmanifest` | `200`, gültiges JSON |
| `GET /sw.js` | `200`, enthält `vbvapp-v3-neustruktur` |
| Ausgelieferte `/app`-HTML byte-identisch zum Bundle | ja (`md5sum` gleich) |
| `MODULES`-Array-Länge im ausgelieferten `/app` | **132** |
| `NULLSERIEN`-Array-Länge | **8** |
| Lernübersicht zeigt „Grundwissen" und „Krankenzusatz" | ja |
| Erste Lektion öffnen und rendern | ja (Screenshot `31_live_lernen.png`) |
| Nullserie starten, mit offenen Fragen einreichen, Auswertung | ja — Bestätigungsdialog „25 Frage(n) sind noch offen…" akzeptiert, Ergebnis „0 % — Nicht bestanden · 0 von 40 Punkten" (Screenshot `32_live_nullserie.png`) |
| **JavaScript-Fehler (`pageerror`)** | **0**, über alle Durchläufe (Login, Lernen, Nullserie, Registrierung) |
| Konsolenfehler | 2–3 pro Seite, alle `ERR_CONNECTION_RESET` beim Nachladen von `fonts.googleapis.com` — Sandbox-Netzwerkartefakt (Google Fonts von hier aus nicht erreichbar), kein Bundle-Fehler; auf dem VPS mit normalem Internet tritt das nicht auf |

Screenshots (390×844, echter Server, echter Login) in `/home/claude/vbv/out/shots/`: `30_live_login.png`, `31_live_lernen.png`, `32_live_nullserie.png`, `33_live_einladung.png`.

---

## 4 · docker-compose.yml

`python3 -c "import yaml; yaml.safe_load(...)"` → gültig. `docker compose config` (mit Test-`.env`) lief ohne Fehler.

**`$${1}`-Interpolation — jetzt auf Container-Ebene bestätigt (nicht nur per `docker inspect` auf einer Bash-Analogie):** Kompletter `docker compose up -d` mit dem echten Compose-File (Build-Direktive testweise auf ein Alpine-Image umgeleitet, da kein Netzwerkzugriff für `npm install` im Sandbox-Container-Netz verfügbar ist) und anschliessendem `docker inspect vbvapp_members`:
```
traefik.http.middlewares.vbvapp-umzug.redirectregex.replacement = https://vbv.agenticit.ch/${1}
traefik.http.middlewares.vbvapp-umzug.redirectregex.regex       = ^https?://app\.vbv\.app/(.*)
```
Beide Werte kommen exakt wie erwartet am Container an.

**Regex-Test (Python `re`), fünf Beispielpfade:**
```
https://app.vbv.app/                                     → https://vbv.agenticit.ch/
https://app.vbv.app/login.html                            → https://vbv.agenticit.ch/login.html
http://app.vbv.app/app                                    → https://vbv.agenticit.ch/app
https://app.vbv.app/register.html?invite=xyz123           → https://vbv.agenticit.ch/register.html?invite=xyz123
https://app.vbv.app/preise.html?a=1&b=2                    → https://vbv.agenticit.ch/preise.html?a=1&b=2
```
Alle 5 matchen und ersetzen korrekt.

Unverändert seit dem letzten Bericht (kein neuer Befund): Traefik-Netzwerkzugehörigkeit ist aus dem Bundle allein nicht abschliessend verifizierbar — reiner Hinweis, kein bestätigter Fehler.

---

## 5 · deploy.sh — beide `.env`-Ausgangslagen getestet

Attrappen-Zielordner mit `docker`/`curl` als protokollierende Fake-Binaries (Erfolg meldend), 7 Alt-Dateien + `.env`.

### Fall A: `.env` ohne vorheriges `COOKIE_DOMAIN`
```
PUBLIC_URL=https://app.vbv.app
JWT_SECRET=altes-secret
```
→ nach Lauf:
```
PUBLIC_URL=https://vbv.agenticit.ch
JWT_SECRET=altes-secret
INVITE_ONLY=true
COOKIE_DOMAIN=.agenticit.ch
```

### Fall B: `.env` mit altem `COOKIE_DOMAIN=.vbv.app`
```
PUBLIC_URL=https://app.vbv.app
JWT_SECRET=altes-secret
COOKIE_DOMAIN=.vbv.app
```
→ nach Lauf:
```
PUBLIC_URL=https://vbv.agenticit.ch
JWT_SECRET=altes-secret
COOKIE_DOMAIN=.agenticit.ch
INVITE_ONLY=true
```
`sed -i 's#^COOKIE_DOMAIN=.*#COOKIE_DOMAIN=.agenticit.ch#'` ersetzt die bestehende Zeile korrekt in-place, keine Duplikate (je genau eine Zeile `PUBLIC_URL=`, `INVITE_ONLY=`, `COOKIE_DOMAIN=` in beiden Fällen bestätigt), `JWT_SECRET` bleibt in beiden Fällen erhalten.

| Prüfung | Fall A | Fall B |
|---|---|---|
| Sicherung vollständig (7 Dateien) | ✓ | ✓ |
| Alle 7 Dateien byte-identisch zum Bundle ersetzt | ✓ | ✓ |
| `.env` enthält `PUBLIC_URL=https://vbv.agenticit.ch` | ✓ | ✓ |
| `.env` enthält `INVITE_ONLY=true` | ✓ | ✓ |
| `.env` enthält `COOKIE_DOMAIN=.agenticit.ch` | ✓ | ✓ (altes `.vbv.app` überschrieben) |
| Hinweis „bestehende Anmeldungen ungültig" am Ende ausgegeben | ✓ | ✓ |

**Abbruchpfade erneut bestanden:** kein Quellordner-Argument → `Exit 1`; nicht existierender Quellordner → `Exit 1`; Zielordner ohne `docker-compose.yml` → `Exit 1`, alle mit klaren Meldungen.

---

## Zusammenfassung

| Bereich | Bestanden | Fehlgeschlagen |
|---|---|---|
| 1 · Cookie (3 Varianten) + Login-Rundlauf im echten Browser | ✓ | — |
| 2 · Einladungsweg Ende-zu-Ende inkl. Parameter-Kompatibilität | ✓ | — |
| 3 · Übrige API-/App-Checks aus dem Vorbericht | ✓ | — |
| 4 · docker-compose.yml (Syntax, Interpolation am Container, Regex 5/5) | ✓ | — |
| 5 · deploy.sh, beide `.env`-Ausgangslagen (mit/ohne altes `COOKIE_DOMAIN`) | ✓ | — |

**0 JavaScript-Fehler** über alle Browser-Durchläufe. Einzige Konsolenfehler: Google-Fonts-Nachladen in der isolierten Testumgebung (Sandbox ohne Zugriff auf `fonts.googleapis.com`) — kein Bundle-Fehler, auf dem VPS nicht zu erwarten.

**Keine kritischen oder blockierenden Befunde.** Einzige Randnotiz: Die Änderungsbeschreibung spricht von „vier" `Set-Cookie`-Stellen, tatsächlich sind es drei (Register/Login/Logout) — alle korrekt über `cookieOpts()`. Rein redaktionell, keine Auswirkung auf die Funktion.
