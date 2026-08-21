# Übergabe — Lernplattform Global Sana (VBV)

Stand: 21. August 2026. Produktivsystem in Azure, geprüft: Login und persistente Daten.

## 1. Was übergeben wird

| Ebene | Ort | Inhalt |
|---|---|---|
| Laufende App | Azure | Nutzer sehen und nutzen die Plattform |
| Nutzerdaten | Azure Files | Konten, Fortschritt, Einladungen — **nicht** im Git |
| Quellcode | GitHub | Updates, Branding, neue Features |
| Diese Doku | dieses Repo | Betrieb, Admin, Kurz-Nutzerhilfe |

Nicht übergeben: Passwörter, Storage-Schlüssel, Recovery-Archive. Superadmin-Zugang legt Global Sana selbst fest bzw. ändert ihn nach der Übergabe.

---

## 2. Für Lernende (Kurz)

- Adresse: **https://vbv.gs-academy.ch** (Login: `/login.html`)
- Anmelden mit E-Mail und Passwort. Nach der ersten Anmeldung Passwort in der App ändern.
- Registrierung nur mit Einladung der Firma, falls Einladungsmodus aktiv ist.
- Bei Login-Problemen: eigene Firma / Global-Sana-Betreuung, nicht die Azure-Konsole.

---

## 3. Für Betreuer in der App (Admin)

Nach Login als **Admin** oder **Superadmin** in der Lern-App (nicht im Azure-Portal):

- Nutzer anlegen, Passwort setzen, Rollen (`admin` / `employee`)
- Einladungslinks erzeugen
- Fortschritt und Teams je nach Berechtigung

Technische Konten nicht in Slack oder E-Mail im Klartext ablegen. Root-/Superadmin-Konto nach Übergabe auf eine Adresse von Global Sana umstellen.

---

## 4. Für IT (Betrieb)

### Live

| | |
|---|---|
| App | https://vbv.gs-academy.ch |
| Gesundheit | https://vbv.gs-academy.ch/health → `200` |
| Abo | **GS-Campaigns** (`8128a881-c9e9-4349-9f2a-2ce4a9d58fdb`) |
| Resource Group | **`vbv-academy`** (Switzerland North) |
| Container App | **`vbv-app`** |
| Umgebung | **`managedEnvironment-vbvacademy-a6c2`** |
| Image-Registry | **`vbvapp`** (`vbvapp.azurecr.io`) |
| Daten | Speicherkonto **`vbvgsfiles21`**, Share **`vbvdata`** |
| Logs | **`workspacevbvacademyb0bd`** (Log Analytics) |
| Code | https://github.com/Subbier/vbvglobalsana |

Custom Domain und Zertifikat hängen an `vbv-app` (`vbv.gs-academy.ch`, SNI). DNS bleibt beim Inhaber von `gs-academy.ch`.

### So speichert die App Daten

Die App startet mit `PERSIST_ROOT=/mnt/vbv`. Azure Files ist dort gemountet. Wichtige Dateien:

- `/mnt/vbv/data/users.json` — Konten (Passwort-Hashes)
- daneben u. a. `invites.json`, `teams.json`, `progress.json`, `tenants.json`
- Brand/Content unter `/mnt/vbv/tenants`, `/mnt/vbv/content`, …

Sicherung: Azure-Portal → Speicherkonto `vbvgsfiles21` → Dateifreigabe `vbvdata` sichern oder Azure Backup / regelmässiger Snapshot. **Git speichert diese Dateien nicht.**

### Nicht ändern (sonst fällt Login oder die App aus)

- Volume **`vbvfilesvol`** → Environment-Storage **`vbvfiles21`** (nicht der alte Name `vbvfiles`)
- Mount-Pfad **`/mnt/vbv`**
- Umgebungsvariable **`PERSIST_ROOT=/mnt/vbv`**
- Min. Replicas **mindestens 1** (nicht auf 0 — sonst kalter Start und früher Datenverlust im Container)
- Startbefehl / Args **leer lassen** (Image-Entrypoint)
- Speicherkonto **`vbvgsfiles21`** nicht löschen

Eine Meldung `cp: can't preserve permissions` beim Start ist bei Azure Files normal und kein Fehler.

### Logs / Störung

Portal → `vbv-app` → Protokollstream bzw. Workspace `workspacevbvacademyb0bd`.  
Wenn die App startet, aber niemand sich anmelden kann: prüfen, ob `users.json` unter `vbvdata/data/` liegt (nicht eine Ebene höher oder tiefer).

### Image aktualisieren (kurz)

1. Image nach `vbvapp.azurecr.io/vbvapp:<tag>` bauen und pushen.
2. Container App `vbv-app` auf den neuen Tag stellen (neue Revision).
3. Volume, `PERSIST_ROOT` und Min-Replicas **unverändert** mitnehmen.
4. Nach dem Rollout `/health` und einmal Login prüfen.

### Rollback (Übergangszeit)

Der bisherige Host **https://vbvglobalsana.agenticit.ch** (alter Container) kann ca. **zwei Wochen** als Notfallkopie laufen, ist aber nicht mehr das Kundensystem. Danach abschalten. Produktive Wahrheit ist nur noch Azure + Share `vbvdata`.

---

## 5. Zugänge, die der Kunde braucht

1. **Azure:** Rechte auf Resource Group `vbv-academy` (mindestens Leser für Betrieb, Contributor für Änderungen). Billing-Owner klären.
2. **GitHub:** Zugriff auf `Subbier/vbvglobalsana` (Collaborator oder Transfer in die Org der Global Sana).
3. **Domain:** DNS für `vbv.gs-academy.ch` beim Domain-Inhaber.
4. **App-Admin:** ein Superadmin-Konto der Global Sana, nicht das Implementierer-Konto.

Storage-Schlüssel nur im Portal unter `vbvgsfiles21` → Zugriffsschlüssel, nicht in Chats oder Tickets.

---

## 6. Abgrenzung anderer Projekte

| System | Domain | Repo |
|---|---|---|
| **Diese Plattform** | vbv.gs-academy.ch | Subbier/vbvglobalsana |
| AgenticIT-Plattform | vbv.agenticit.ch | Subbier/vbv-white |
| Marketing Global Sana | globalsana.ch | Subbier/globalsana |

Änderungen an `vbv.agenticit.ch` betreffen dieses Produkt nicht.

---

## 7. Checkliste Übergabe-Termin

- [ ] Kunde öffnet https://vbv.gs-academy.ch/login.html und meldet sich an
- [ ] SMTP für Einladungen, Willkommen und Passwort-Reset gesetzt (`SMTP_HOST` / User / Passwort)
- [ ] Azure-Zugriff der Kunden-IT getestet (RG `vbv-academy` sichtbar)
- [ ] GitHub-Zugriff geklärt
- [ ] Diese Datei ausgehändigt (PDF oder Repo)
- [ ] Datum: ab dann ist Global Sana Owner; Support nur noch nach Vereinbarung
- [ ] Termin zum Abschalten des alten VPS (ca. +2 Wochen)
