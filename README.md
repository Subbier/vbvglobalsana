# vbvglobalsana — Lernplattform Global Sana AG

Eigenständiges Projekt für **https://vbv.gs-academy.ch**
(VBV-Prüfungsvorbereitung, White-Label Global Sana AG).

Repo: https://github.com/Subbier/vbvglobalsana  
Vercel: Redirect auf die Live-App (Express/Docker auf dem VPS).

## Abgrenzung

| Projekt | Domain | Repo |
|---------|--------|------|
| **Dieses** | `vbv.gs-academy.ch` | `Subbier/vbvglobalsana` |
| Plattform AgenticIT | `vbv.agenticit.ch` | `Subbier/vbv-white` |
| Marketing-Site Global Sana | `globalsana.ch` | `Subbier/globalsana` |

## Struktur

- `server.js` — Backend + `/api`-Routen
- `protected/app.html` — App-Frontend (SPA)
- `public/` — Login / Registrierung
- `brand/` — Brand-Pack Global Sana (Primary)
- `tenants/globalsana/` — Tenant-Artefakte & Design
- `data/` — Laufzeitdaten (**gitignored**)

## Lokal starten

```bash
cp .env.example .env
npm install
npm start
```

## Deploy

Der produktive Zielbetrieb ist Azure Container Apps. Das Image nutzt `/mnt/vbv`
als persistenten Speicher (`PERSIST_ROOT=/mnt/vbv`) und erwartet dort die
Unterordner `data`, `brand`, `tenants`, `content` und `audio`.

Der bisherige VPS bleibt bis zum geprüften DNS-Cutover als Rückfallziel bestehen.
