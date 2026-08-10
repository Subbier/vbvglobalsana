# ChatGPT → App Import (Lektionen)

## Ablauf

1. Export-Quelle liegt schon hier: `exports/lektionen-text-only.json`
2. Prompt an ChatGPT (unten) + Datei hochladen
3. ChatGPT liefert Batches als JSON → speichern unter:
   `imports/chatgpt/inbox/batch-001.json` (dann 002, 003…)
4. MP3s (falls erzeugt) nach:
   `audio/lessons/<id>.mp3`
5. Import ausführen:

```powershell
cd C:\Users\sr\vbv-dev
node tools/import-chatgpt-lessons.js
```

6. Deploy: `.\deploy-atomar.ps1`

## Erwartetes Batch-Format

Array oder `{ "lessons": [ ... ] }` mit Objekten:

```json
{
  "id": "vbv_von_der_gegenseitigen_hilfe_zur_gefahrengemeinscha_0",
  "title": "…",
  "bereich": "grundwissen",
  "fach": "krankenzusatz",
  "thema": "Was Versicherung ist",
  "html": "<h1>…</h1>…<figure class=\"viz\" data-viz=\"v1\"></figure>…",
  "visuals": [
    {
      "id": "v1",
      "type": "xy",
      "title": "…",
      "caption": "…",
      "svg": "<svg viewBox=\"0 0 640 360\" xmlns=\"http://www.w3.org/2000/svg\">…</svg>"
    }
  ],
  "tts_script": "Vorlesetext ohne HTML…",
  "tts_filename": "lektion-vbv_….mp3"
}
```

- Match bevorzugt über `id`, sonst `title`
- SVG aus `visuals` wird in `<figure data-viz="…">` eingesetzt
- `tts_script` → `imports/chatgpt/tts/<id>.txt`
- vorhandene MP3 in `audio/lessons/` bleiben; App spielt sie beim Vorlesen bevorzugt

## Prompt für ChatGPT

Siehe `PROMPT.txt` in diesem Ordner.
