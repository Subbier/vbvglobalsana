# Checkpoint: Dual-Onboarding, Heatmap & Support

**Datum:** 2026-08-07  
**Git-Commit:** `bded0be` (Branch `main`)  
**Tag:** `checkpoint-2026-08-07-onboarding`  
**Zweck:** Wiederherstellbarer Stand vor weiteren Firmen-/Kader-Features.

## Was ist drin

1. **App-Führung (Product-Tour)** – 5 Spotlight-Schritte (Themen → Cockpit → Nullserien → Coach → Kundenbereich), Skip möglich  
2. **Lerntipps (Learn-Tour)** – 5 Tipps + 5-Fragen-Feedback (Ja/Nein/Optionen), unabhängig skipbar  
3. **Mein Konto → Einführung & Tipps** – beide Touren jederzeit erneut starten; Status serverseitig in `user.onboarding`  
4. **Fehler-Heatmap** im Mitarbeiter-Cockpit (nach Fach aus Nullserien-Ergebnissen)  
5. **50 %-Gate** für persönliche Nullserien (Client + Server, pro Fach)  
6. **Support-Tab** in der Bottom-Nav: Telefon `076 20 20 136`, generierte 30-Min-Slots (5 Arbeitstage), Buchung in `data/support-bookings.json`

## Wichtige Dateien

| Datei | Rolle |
|--------|--------|
| `protected/app.html` | Tour-UI, Heatmap, Support-Seite, Nav, Gate |
| `server.js` | `/api/onboarding`, `/api/support-slots`, `/api/support-booking`, personal-ns Gate |
| `public/sw.js` | Cache `vbvapp-v39-onboarding-support` |

## APIs

- `GET/POST /api/onboarding` – `{ productTour, learnTour, feedback }`
- `GET /api/support-slots` – Slots + Telefon
- `POST /api/support-booking` – `{ slotId }`
- `POST /api/personal-ns` – verlangt ≥ 50 % bestandener Katalog-NS im Fach

## Live vs. Vercel

- **Produktion:** VPS `vbv.agenticit.ch` / `vbvglobalsana.agenticit.ch` via Docker (`deploy-atomar.ps1`)
- **Vercel:** Redirect-Projekt auf die Live-URL (`vercel.json`)

## Wiederherstellen

```bash
git checkout <dieser-commit>
# oder Tag, falls gesetzt:
# git checkout checkpoint-2026-08-07-onboarding
```

Dann VPS-Deploy:

```powershell
cd "G:\Geteilte Ablagen\AgenticIT\Kunden\vbv-id\VBV White"
.\deploy-atomar.ps1
```

## Noch offen (bewusst später)

- Zoho-Kalender statt generierter Slots  
- Firmen-UI-Konsolidierung / Lernende durch Kader anlegen  
- Montags-Statistik-Mail an Kader
