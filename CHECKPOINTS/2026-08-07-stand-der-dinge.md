# Stand der Dinge — VBV White / Global Sana

**Datum:** 2026-08-07  
**Zweck:** Jederzeit von überall weiterarbeiten — ohne Chat-Verlauf oder lokale Hilfsskripte.  
**Repo:** https://github.com/Subbier/vbv-white  
**Branch:** `main`  
**Git-Commit:** `7263c68` (aktuell `main`; Folge-Commit kann abweichen)  
**Tag:** `checkpoint-2026-08-07-stand`

---

## 1. Was live läuft

| Umgebung | URL | Rolle |
|----------|-----|--------|
| Plattform (AgenticIT) | https://vbv.agenticit.ch | Express + SPA, Docker/Traefik |
| Global Sana Tenant | https://vbvglobalsana.agenticit.ch | Gleiche App, Brand-Pack Global Sana |
| Vercel | https://vbv-white.vercel.app | Nur Redirect auf Live-Login (`vercel.json`) |
| VPS | `root@72.62.155.188` | Deploy-Pfad `/opt/vbvapp_members` |
| Shared Users | `data/users.json` (Volume) | **Ein** Login für alle Hosts |

Deploy lokal (einzig erlaubter Weg):

```powershell
cd "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White"
.\deploy-atomar.ps1
```

Service-Worker-Cache aktuell: `vbvapp-v43-login-structure` in `public/sw.js`.

---

## 2. Produktstand (fertig)

### Dual-Onboarding (Lernende)

- **Willkommenskarte** mit Wireframe (Dashboard → Themen/Bereiche/Lektionen → Nullserien → Mein Bereich → Coach).
- **App-Führung** wandert von Screen zu Screen (`go(route)` + Spotlight), öffnet die Seiten mit.
- **Lerntipps** unabhängig skipbar, Button **Vorlesen** (TTS).
- Status in `user.onboarding` via `GET/POST /api/onboarding`.
- Erneut starten: **Mein Konto → Einführung & Tipps**.

### Support

- Bottom-Nav **Support**.
- Telefon: `076 20 20 136` (`tel:+41762020136`).
- Generierte 30-Min-Slots (nächste 5 Arbeitstage, 09–18), Buchung `POST /api/support-booking` → `data/support-bookings.json`.
- Zoho-Kalender: **noch nicht** angebunden (Slots austauschbar vorbereitet).

### Cockpit / Nullserien

- Fehler-Heatmap im Mitarbeiter-Cockpit.
- Persönliche Nullserien erst ab **50 %** bestandener Katalog-NS pro Fach (Client + Server).
- Krankenzusatz-Nullserien A1–A10 + B1–B10 (20) in `protected/app.html`.

### Global Sana Brand & Login

- Tenant: `tenants/globalsana/` (`brand.md`, Logo, Farben `#1770B7` / `#9EBB27`).
- Login-Texte tenant-fähig über `login_*` Felder in `brand.md` + `lib/brand.js` + `public/login.html`.
- Strukturierter Login-Text (H1 + 3× H2 + Absätze) — Global-Sana-Ton an Lernende.

DNS/Docs: `DNS-GLOBALSANA.md`, `tools/cody-dns-globalsana.md`.

---

## 3. Architektur (kurz)

```
Login (public/login.html, branded)
  → Cookie Session
  → /app (protected/app.html SPA, hash-routing)
       cockpit | themen | nullserie | chats | support | konto | admin
server.js — Express, users.json, progress.json, brand, tenants, Traefik-Labels
```

Wichtige APIs:

| Endpoint | Nutzen |
|----------|--------|
| `/api/me` | Session inkl. `onboarding` |
| `/api/onboarding` | Tour-/Feedback-Status |
| `/api/support-slots` / `/api/support-booking` | Support-Termine |
| `/api/personal-ns` | Persönliche NS (+ 50 %-Gate) |
| `/api/progress`, `/api/stats` | Fortschritt / Fehler |
| `/api/brand` | White-Label je Host |

---

## 4. Noch offen (nächste Arbeit)

1. **Firmen-UI konsolidieren** — eine Maske statt ~3 Orte (Tenant / Firma anlegen / Brand-Firmenname).
2. **Lernende durch Kader anlegen** — Firmenadmin, VL, VKL; Felder Anrede, Name, E-Mail (=Login), Telefon, Prüfungsdatum/Modus; Begrüssung mit Vornamen; Rolle nur Lernende.
3. **Coach individuelle NS** — Gate ist da; UX/Copy und Exam-Date → Lernplan-Intensität verfeinern.
4. **Montag-Statistik-Mail** an Kader (Firmenadmin, VL, VKL).
5. **Zoho-Kalender** statt generierter Support-Slots.
6. Temp-Skripte `_gen_*`, `_opt_*` usw. **nicht** committen (lokal/Batch).

---

## 5. Wichtige Dateien

| Pfad | Inhalt |
|------|--------|
| `protected/app.html` | SPA: Tour, Wireframe-Welcome, Heatmap, Support, Cockpit |
| `public/login.html` | Login + tenant Login-Copy |
| `public/sw.js` | SW-Cache-Version |
| `server.js` | APIs, Brand-Inject, Tenants |
| `lib/brand.js` | Brand-Pack inkl. `login_*` |
| `lib/tenants.js` | Multi-Host / Traefik |
| `tenants/globalsana/*` | Global-Sana Brand |
| `deploy-atomar.ps1` | VPS-Deploy |
| `vercel.json` | Redirect → Live |
| `CHECKPOINTS/` | Wiederherstellungs-Docs |

---

## 6. Wiederherstellen / Weiterarbeiten

```bash
git clone https://github.com/Subbier/vbv-white.git
cd vbv-white
git checkout checkpoint-2026-08-07-stand   # oder: git pull origin main
```

Lokal prüfen, dann live:

```powershell
.\deploy-atomar.ps1
npx vercel --prod --yes --scope gntc
```

Global Sana Login prüfen: https://vbvglobalsana.agenticit.ch/login.html  
(Hard-Reload wegen Service Worker.)

Login-Texte Global Sana ändern: nur `tenants/globalsana/brand.md` → Deploy.

Onboarding erneut testen: Mein Konto → Einführung & Tipps, oder neues Konto / `onboarding` in users.json zurücksetzen.

---

## 7. Kontext für den nächsten Agenten

- Antworten an User: **Deutsch**.
- Produktion = **VPS**, nicht Vercel-App-Runtime.
- Keine `_gen_*`-Batchdateien committen.
- Firmen-/Kader-Onboarding der Lernenden ist der grosse offene Produktblock (Abschnitt 4).
- Support-Telefon AgenticIT: 076 20 20 136; Global Sana Brand-Phone in brand.md: +41 44 501 50 10 (Firma).
