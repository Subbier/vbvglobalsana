# vbvglobalsana — Lernplattform Global Sana AG

Eigenständiges Projekt für **https://vbvglobalsana.agenticit.ch**  
(VBV-Prüfungsvorbereitung, White-Label Global Sana AG).

Repo: https://github.com/Subbier/vbvglobalsana  
Vercel: Redirect auf die Live-App (Express/Docker auf dem VPS).

## Abgrenzung

| Projekt | Domain | Repo |
|---------|--------|------|
| **Dieses** | `vbvglobalsana.agenticit.ch` | `Subbier/vbvglobalsana` |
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

## Deploy (VPS)

```powershell
.\deploy-atomar.ps1
```

Live läuft hinter Traefik auf dem Host `vbvglobalsana.agenticit.ch`.
