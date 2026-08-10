# Cody — DNS für Global Sana Provisorium

Bitte bei **Hostinger / agenticit.ch** diesen DNS-Eintrag setzen:

| Typ | Name / Host | Wert | TTL |
|-----|-------------|------|-----|
| **A** | `vbvglobalsana` | `72.62.155.188` | 300 |
| **AAAA** *(optional)* | `vbvglobalsana` | `2a02:4780:79:b98f::1` | 300 |

Ergebnis: `vbvglobalsana.agenticit.ch` → unser VPS.

Zone: `agenticit.ch` (NS: lunar/solar.dns-parking.com — Hostinger).

Nach dem Setzen prüfen:
```bash
dig +short vbvglobalsana.agenticit.ch A
# erwartet: 72.62.155.188
```

Später (Kunde): Domain auf `vbv.globalsana.ch` umstellen — nur Tenant-Domain im Super-Admin ändern.
