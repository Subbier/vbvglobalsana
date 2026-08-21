# Design-Artefakt — Global Sana AG

Quelle: [globalsana.ch](https://globalsana.ch) · Stand Analyse: 2026-08-07  
Assets: `logo.svg` (offiziell `logo-globalsana.svg`), `favicon.png`, `brand.md`

---

## 1. Marke

| Feld | Wert |
|------|------|
| Firmenname | Global Sana AG |
| Claim (kurz) | Versicherungen, Finanzen und Vorsorge |
| Claim (Website) | Führender Partner für Versicherungen, Finanzen und Vorsorge — Privat- und Geschäftskunden |
| Positionierung | Unabhängig, neutral, branchenübergreifend (Allfinanz) |
| Werte | Alles aus einer Hand · Kundenwünsche im Fokus · Unabhängig & nicht an Versicherer gebunden |
| Ton | vertrauenswürdig, klar, nahbar, professionell (Schweizer Hochdeutsch) |
| Website | https://globalsana.ch |
| FINMA | F01064412 |
| Sprachen Website | DE / EN |

### Kennzahlen (Website, variabel)

Standorte · Mitarbeitende · Partner · Kunden (Zahlen auf der Site wechseln; nicht hart in UI spiegeln).

### Sponsoring / Gesellschaft

FC Zürich, EHC Kloten, Emmi Caffè Latte Beachtour, FRZ Flughafenregion Zürich u. a. — für Lernplattform optional, nicht im Header.

---

## 2. Kontakt & Standorte

| | |
|--|--|
| Zentrale | Thurgauerstrasse 30/32, 8050 Zürich |
| Telefon | +41 44 501 50 10 |
| E-Mail | info@globalsana.ch |
| Social | Facebook, LinkedIn, Instagram, TikTok (`global_sana`) |

**Standorte:** Zürich · Gebenstorf (Wambisterstrasse 1a) · Olten (Dornacherstrasse 7) · St. Gallen (Feldlistrasse 2)

---

## 3. Logo

| Datei | Quelle | Verwendung |
|-------|--------|------------|
| `logo.svg` | https://globalsana.ch/logo-globalsana.svg | Header, Formulare, Login |
| `favicon.png` | https://globalsana.ch/assets/images/favicon.png | Tab-Icon (optional) |

- Wordmark: **Global** (Blau) + **Sana** (Grün), Globus-Icon im «O»
- Nicht verzerren; Mindestbreite ca. 120 px
- Auf dunklem Grund: hellen Streifen oder weissen Hintergrund hinter dem Logo
- Keine Fremdlogos (Versicherer-Partner) in der Lernplattform-Chrome

### Logo-Farben (SVG-Pfade)

| Rolle | RGB % (SVG) | Hex |
|-------|-------------|-----|
| Global / Blau | 9.02 % · 43.92 % · 71.76 % | `#1770B7` |
| Sana / Grün | 61.96 % · 73.33 % · 15.29 % | `#9EBB27` |

---

## 4. Farbpalette

### A) Lernplattform / Brand-Pack (`brand.md`) — an Logo gebunden

| Token | Hex | Verwendung |
|-------|-----|------------|
| `primary` | `#1770B7` | Header, Primärflächen, Links, Vertrauen |
| `accent` | `#9EBB27` | CTA, Highlights, Erfolg, «Sana» |
| `ink` | `#2B2B2B` | Fliesstext (Website-Headline) |
| `muted` | `#777777` | Meta, Hilfstexte |
| `bg` | `#F7F8FA` | App-Hintergrund |

### B) Website-UI (CSS `style.css`) — Referenz

| Rolle | Hex | Hinweis |
|-------|-----|---------|
| Web-Primary / Links / Buttons | `#1BABEA` | helleres Cyan-Blau als Logo |
| Web-Akzent Grün | `#95BF00` | nahe Logo-Grün |
| Navy / dunkle Flächen | `#031B38` | Footer-/Hero-Nähe |
| Text | `#2B2B2B` | |
| Muted | `#777777` | |
| Hellgrau Flächen | `#F5F5F5` | |

**Regel:** In der VBV-App gelten Palette **A** (Logo). Palette **B** nur, wenn der Kunde explizit «wie Website-Buttons» wünscht — dann primary → `#1BABEA`, accent → `#95BF00`.

---

## 5. Typografie

| | |
|--|--|
| Website-Font | **Manrope** (Google Fonts, 200–800) |
| Lernplattform | System-/App-Stack beibehalten; bei Custom-Font: Manrope laden |
| Hierarchie | Klare Headlines, kurze Absätze, wenig Schmuck |

---

## 6. Domains (VBV White-Label)

| Phase | Domain | Status |
|-------|--------|--------|
| Provisorium | `vbvglobalsana.agenticit.ch` | aktiv |
| Ziel (Kunde) | `vbv.globalsana.ch` | wenn DNS beim Kunden |

Umstellung: Super-Admin → Tenant `globalsana` → Domain ändern. Brand-Pack bleibt.

---

## 7. UI-Regeln Lernplattform

1. Brand-Name im Header = **Global Sana** (nicht vbv.app / AgenticIT)
2. Primär Blau `#1770B7`, Akzent Grün `#9EBB27` — kein AgenticIT-Lime
3. Formulare: Kopf mit Logo + «Global Sana AG», Footer mit Kontaktzeile
4. Signatur-Default: Global Sana AG
5. Form-Hinweis: Interne Ausbildungsunterlagen — vertraulich
6. Keine Partner-Versicherer-Logos in der App-Chrome
7. Sprache UI: Deutsch (Schweiz)

### Footer-Zeile

`© Global Sana AG` — technisch umgesetzt von AgenticIT, inhaltlich verantwortlich Sabir Rastoder.

---

## 8. Dateien im Tenant-Pack

```
tenants/globalsana/
  brand.md      ← maschinenlesbar für /api/brand
  DESIGN.md     ← dieses Dokument
  logo.svg      ← offizielles Wordmark
  favicon.png   ← Website-Favicon
```

Deploy: Ordner nach `/opt/vbvapp_members/tenants/globalsana/` (Volume) — Container-Neustart nicht nötig, sofern Volume gemountet.
