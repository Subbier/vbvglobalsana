# Deploy vbv.agenticit.ch

## Vorher: DNS

Bei deinem DNS-Anbieter für `agenticit.ch` einen A-Record anlegen:

```
vbv    A    <IP deines VPS>
```

Erst wenn der Name auflöst, kann Traefik das Zertifikat holen. Prüfen:

```bash
dig +short vbv.agenticit.ch
```

## Deploy in drei Befehlen

Auf deinem Rechner, im Ordner mit dem entpackten Bundle:

```bash
scp -r vbv-deploy-2026-08-02 root@DEIN-VPS:/tmp/
```

Dann auf dem VPS, im Ordner des Mitgliederbereichs (dort, wo die `docker-compose.yml` liegt):

```bash
ssh root@DEIN-VPS
cd /pfad/zu/vbvapp_members && bash /tmp/vbv-deploy-2026-08-02/deploy.sh /tmp/vbv-deploy-2026-08-02
```

Das Skript macht alles: Sicherung anlegen (Dateien und Datenvolumen), Dateien ersetzen,
`.env` ergänzen, Container bauen und starten, auf `/health` warten, von aussen prüfen.

## Was ersetzt wird

| Datei | Inhalt |
|---|---|
| `protected/app.html` | die neue App — 132 Lektionen, 8 Nullserien, Cockpit mit Glossar, FAQ und Rangliste, Vorlesefunktion, Carbon-&-Signal-Design |
| `server.js` | Registrierung nur mit Einladung, Cookie-Domain aus `PUBLIC_URL`, CORS erweitert, **neu:** `/api/progress` für den geräteübergreifenden Fortschritt und die Benutzerverwaltung (`/api/admin/create-user`, `set-password`, `update-user`) |
| `docker-compose.yml` | Traefik auf `vbv.agenticit.ch`, 301 von `app.vbv.app` |
| `public/login.html` | neues Design, Hinweis auf Einladungen |
| `public/register.html` | neues Design, drei Zustände: ohne Einladung, mit gültiger, mit ungültiger |
| `public/manifest.webmanifest` | neuer Name, Carbon als Themenfarbe |
| `public/sw.js` | Cache-Version hochgezählt, damit alte Stände verschwinden |

Die `.env` wird ergänzt um:

```
PUBLIC_URL=https://vbv.agenticit.ch
INVITE_ONLY=true
COOKIE_DOMAIN=.agenticit.ch
```

## Nach dem Deploy

Das Skript prüft selbst und gibt aus:

```
https://vbv.agenticit.ch/health        ok
https://vbv.agenticit.ch/api/config    {"inviteOnly":true}
301 von app.vbv.app                    301 -> https://vbv.agenticit.ch/
```

Zusätzlich von Hand: einmal anmelden, `/app` öffnen, neu laden — du musst angemeldet bleiben.

**Wichtig:** Durch den Domainwechsel werden bestehende Anmeldungen ungültig. Alle Nutzer
müssen sich einmal neu anmelden. Die Konten selbst bleiben unberührt.

## Wenn etwas schiefgeht

```bash
cd /pfad/zu/vbvapp_members
cp -r _backup_<zeitstempel>/* .
docker compose up -d --build
```

Das Datenvolumen liegt zusätzlich als `_backup_<zeitstempel>/data.tar.gz` daneben.

## Noch offen ausserhalb dieses Bundles

- **Stripe**: Redirect- und Webhook-URLs im Stripe-Dashboard auf `vbv.agenticit.ch` umstellen.
- **Landing-Seite** auf Vercel (`www.vbv.app`): Links auf den Mitgliederbereich anpassen.
- **Alte Domain**: Der 301 läuft über Traefik, solange `app.vbv.app` auf den VPS zeigt.
  Den DNS-Eintrag also stehen lassen, sonst greift die Weiterleitung nicht.

## Getestet

**App:** 100 von 100 Prüfungen bestanden, keine JavaScript-Fehler. Geprüft wurden unter
anderem: 132 Lektionen rendern einzeln, 13 Themen als Akkordeon, 8 Nullserien mit Timer,
Antwortspeicherung über einen Neuladevorgang, Prüfungsmodus auf Mobil und Desktop,
Kontrastwerte, Domainumzug.

**Server:** real gestartet — und zwar bewusst mit den **Produktions-Abhängigkeiten**
(Express 4, nicht der Express 5 aus der Testumgebung), damit der Container nachher
sicher hochkommt. Geprüfter Rundlauf über echtes HTTP:

| Prüfung | Ergebnis |
|---|---|
| Registrierung ohne Einladung | abgewiesen, kein Konto angelegt |
| Anmeldung Superadmin, Rolle aus `/api/me` | `superadmin` |
| Admin und Mitarbeiter über die Verwaltung anlegen | angelegt, Team korrekt verknüpft |
| Mitarbeiter meldet sich mit Benutzernamen an | angemeldet, Rolle `employee` |
| Mitarbeiter versucht, Benutzer anzulegen | «Keine Berechtigung.» |
| Fortschritt speichern und zurücklesen | deckungsgleich, je Konto getrennt |
| Fortschritt geräteübergreifend | lokal gelöscht → beim Neuladen vom Server zurückgeholt |
| `/app` angemeldet | 200, vollständige App ausgeliefert |
| `/app` nicht angemeldet | 302 auf `/login.html` |

**Im Browser gegen den laufenden Server**, angemeldet: Cockpit, Lernübersicht,
Nullserien, Lektion mit Vorleseleiste — alle ohne JavaScript- und ohne HTTP-Fehler.

Befund der früheren Deploy-Prüfungen: `deploy-test.md`.

## Was in dieser Fassung korrigiert wurde

Die Vorlesefunktion wurde beim Bauen **nach** ihrer ersten Verwendung eingesetzt.
Die dadurch geworfene Ausnahme brach das gesamte Skript ab — die App zeigte praktisch
nichts mehr an. Der Baustein sitzt jetzt an der richtigen Stelle; der Fehler ist in
`patch.py` behoben und kann beim nächsten Bauen nicht wiederkehren.
