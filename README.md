# vbvglobalsana — Lernplattform Global Sana AG

Eigenständiges Projekt für **https://vbv.gs-academy.ch**
(VBV-Prüfungsvorbereitung, White-Label Global Sana AG).

Repo: https://github.com/Subbier/vbvglobalsana  
Live: **https://vbv.gs-academy.ch** (Azure Container Apps).  
Übergabe / Betrieb: [docs/uebergabe.md](docs/uebergabe.md)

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

Produktiv: Azure Container Apps (`vbv-app` in Resource Group `vbv-academy`).
Persistenz: Azure Files unter `/mnt/vbv` (`PERSIST_ROOT=/mnt/vbv`), Share `vbvdata`
am Konto `vbvgsfiles21`. Details, Inventar und Do-not-touch: [docs/uebergabe.md](docs/uebergabe.md).

Der bisherige Host `vbvglobalsana.agenticit.ch` ist nur noch zeitlich begrenzter Rollback.
