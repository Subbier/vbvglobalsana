/**
 * Formular-Tool: Vorlagen aus content/forms/*.json
 * Kompakt (1–2 A4), Print / PDF (Browser), Word (docx), Share.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const FORMS_DIR = path.join(ROOT, "content", "forms");

function loadDocx() {
  try {
    return require("docx");
  } catch (e) {
    throw new Error("Word-Export benötigt das npm-Paket «docx». Bitte npm install ausführen.");
  }
}

function ensureSeed() {
  fs.mkdirSync(FORMS_DIR, { recursive: true });
  const seeds = [
    {
      id: "gespraechsvorbereitung",
      title: "Checkliste Gesprächsvorbereitung",
      category: "Allgemein",
      pages: 1,
      description: "Kompakte Checkliste vor dem Kundengespräch — leer drucken oder ausfüllen und teilen.",
      fields: [
        { id: "kunde", label: "Kunde / Firma", type: "text", wide: true },
        { id: "datum", label: "Datum", type: "date" },
        { id: "berater", label: "Berater/in", type: "text" },
        { id: "ziel", label: "Gesprächsziel", type: "textarea", rows: 2, wide: true },
        { id: "unterlagen", label: "Mitgebrachte Unterlagen", type: "textarea", rows: 2, wide: true },
        { id: "offen", label: "Offene Punkte", type: "textarea", rows: 2, wide: true },
        { id: "check1", label: "Bedarf vorbereitet", type: "check" },
        { id: "check2", label: "Produkte geprüft", type: "check" },
        { id: "check3", label: "Termin bestätigt", type: "check" },
        { id: "notiz", label: "Notiz", type: "textarea", rows: 3, wide: true },
      ],
    },
    {
      id: "bedarfsbogen",
      title: "Bedarfsbogen (kurz)",
      category: "Allgemein",
      pages: 1,
      description: "Kurzer Bedarfsbogen für das Erstgespräch — eine Seite.",
      fields: [
        { id: "kunde", label: "Kunde", type: "text", wide: true },
        { id: "datum", label: "Datum", type: "date" },
        { id: "situation", label: "Lebens-/Firmentsituation", type: "textarea", rows: 2, wide: true },
        { id: "prioritaet", label: "Priorität (Tod / IV / Alter / Sach)", type: "text", wide: true },
        { id: "bestand", label: "Bestehende Deckungen", type: "textarea", rows: 2, wide: true },
        { id: "luecken", label: "Erkannte Lücken", type: "textarea", rows: 2, wide: true },
        { id: "naechster", label: "Nächster Schritt", type: "text", wide: true },
        { id: "unterschrift", label: "Unterschrift Kunde", type: "text" },
        { id: "berater", label: "Berater/in", type: "text" },
      ],
    },
    {
      id: "beratungsprotokoll",
      title: "Beratungsprotokoll (kurz)",
      category: "Allgemein",
      pages: 1,
      description: "Kurzes Protokoll nach Art. 45 VAG-Logik — kompakt für den Alltag.",
      fields: [
        { id: "kunde", label: "Kunde", type: "text", wide: true },
        { id: "datum", label: "Datum", type: "date" },
        { id: "anliegen", label: "Anliegen", type: "textarea", rows: 2, wide: true },
        { id: "empfehlung", label: "Empfehlung", type: "textarea", rows: 2, wide: true },
        { id: "begruendung", label: "Begründung / Alternativen", type: "textarea", rows: 2, wide: true },
        { id: "entscheid", label: "Kundenentscheid", type: "text", wide: true },
        { id: "check_info", label: "Informationen ausgehändigt", type: "check" },
        { id: "check_doku", label: "Dokumentation abgelegt", type: "check" },
        { id: "berater", label: "Berater/in", type: "text" },
        { id: "unterschrift", label: "Unterschrift Kunde", type: "text" },
      ],
    },
    {
      id: "vorsorge_hilfsraster",
      title: "Hilfsraster Vorsorge (Alter / Tod / IV)",
      category: "Vorsorge",
      pages: 1,
      description: "Eine Seite für die Vorsorgeanalyse — Beträge und Lücken.",
      fields: [
        { id: "kunde", label: "Kunde", type: "text", wide: true },
        { id: "datum", label: "Datum", type: "date" },
        { id: "einkommen", label: "Jahreseinkommen (CHF)", type: "text" },
        { id: "bedarf_alter", label: "Bedarf Alter", type: "text" },
        { id: "deckung_alter", label: "Deckung Alter", type: "text" },
        { id: "luecke_alter", label: "Lücke Alter", type: "text" },
        { id: "bedarf_tod", label: "Bedarf Tod", type: "text" },
        { id: "deckung_tod", label: "Deckung Tod", type: "text" },
        { id: "luecke_tod", label: "Lücke Tod", type: "text" },
        { id: "bedarf_iv", label: "Bedarf Invalidität", type: "text" },
        { id: "deckung_iv", label: "Deckung Invalidität", type: "text" },
        { id: "luecke_iv", label: "Lücke Invalidität", type: "text" },
        { id: "empfehlung", label: "Empfehlung", type: "textarea", rows: 3, wide: true },
      ],
    },
    {
      id: "kmu_bedarf",
      title: "Bedarfsbogen KMU (kurz)",
      category: "KMU",
      pages: 1,
      description: "Kompakter KMU-Bedarf — Risiken und nächste Schritte.",
      fields: [
        { id: "firma", label: "Firma", type: "text", wide: true },
        { id: "branche", label: "Branche", type: "text" },
        { id: "datum", label: "Datum", type: "date" },
        { id: "mitarbeitende", label: "Mitarbeitende", type: "text" },
        { id: "risiken", label: "Zentrale Risiken", type: "textarea", rows: 2, wide: true },
        { id: "bestand", label: "Bestehende Policen", type: "textarea", rows: 2, wide: true },
        { id: "prioritaet", label: "Priorität", type: "text", wide: true },
        { id: "naechster", label: "Nächster Schritt", type: "textarea", rows: 2, wide: true },
        { id: "berater", label: "Berater/in", type: "text" },
      ],
    },
  ];
  for (const s of seeds) {
    const p = path.join(FORMS_DIR, s.id + ".json");
    if (!fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(s, null, 2), "utf8");
  }
}

function listForms() {
  ensureSeed();
  const files = fs.readdirSync(FORMS_DIR).filter((f) => f.endsWith(".json"));
  return files
    .map((f) => {
      try {
        const j = JSON.parse(fs.readFileSync(path.join(FORMS_DIR, f), "utf8"));
        return {
          id: j.id || f.replace(/\.json$/, ""),
          title: j.title || f,
          category: j.category || "Weitere",
          pages: j.pages || 1,
          description: j.description || "",
          fieldCount: (j.fields || []).length,
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
}

function getForm(id) {
  ensureSeed();
  const safe = String(id || "").replace(/[^\w\-]+/g, "");
  const p = path.join(FORMS_DIR, safe + ".json");
  if (!p.startsWith(FORMS_DIR) || !fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderFormHtml(form, brand, values, opts) {
  opts = opts || {};
  const empty = !!opts.empty;
  const vals = values || {};
  const logo = brand.logoUrl
    ? `<img class="logo" src="${esc(brand.logoUrl)}" alt="">`
    : `<div class="logo-fallback">${esc((brand.name || "V").charAt(0))}</div>`;

  const fieldsHtml = (form.fields || [])
    .map((f) => {
      const v = empty ? "" : vals[f.id] != null ? String(vals[f.id]) : "";
      const wide = f.wide ? " wide" : "";
      if (f.type === "check") {
        const on = !empty && (v === "1" || v === "true" || v === "on");
        return `<label class="f check${wide}"><span class="box">${on ? "✓" : ""}</span> ${esc(f.label)}</label>`;
      }
      if (f.type === "textarea") {
        return `<label class="f${wide}"><span class="lbl">${esc(f.label)}</span><textarea name="${esc(f.id)}" rows="${f.rows || 2}">${esc(v)}</textarea></label>`;
      }
      const t = f.type === "date" ? "date" : "text";
      return `<label class="f${wide}"><span class="lbl">${esc(f.label)}</span><input type="${t}" name="${esc(f.id)}" value="${esc(v)}"></label>`;
    })
    .join("");

  return `<!doctype html>
<html lang="de"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(form.title)} — ${esc(brand.name)}</title>
<style>
  :root{--ink:${esc(brand.ink || "#141824")};--muted:${esc(brand.muted || "#8A90A2")};--line:#E0E3EA;--accent:${esc(brand.accent || "#8FE05A")};--primary:${esc(brand.primary || "#141824")}}
  *{box-sizing:border-box}
  body{margin:0;font:12.5px/1.35 system-ui,Segoe UI,Helvetica,Arial,sans-serif;color:var(--ink);background:#F3F4F8}
  .sheet{max-width:210mm;margin:16px auto;background:#fff;border:1px solid var(--line);padding:14mm 14mm 12mm;box-shadow:0 8px 28px rgba(20,24,60,.06)}
  .head{display:flex;align-items:center;gap:12px;border-bottom:2px solid var(--primary);padding-bottom:8px;margin-bottom:12px}
  .logo,.logo-fallback{width:40px;height:40px;object-fit:contain;border-radius:8px;background:var(--primary);color:#fff;display:grid;place-items:center;font-weight:800}
  .brand b{font-size:14px;display:block}
  .brand small{color:var(--muted);font-size:11px}
  h1{font-size:16px;margin:0 0 4px;letter-spacing:-.02em}
  .desc{color:var(--muted);font-size:11.5px;margin:0 0 12px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px}
  .f{display:flex;flex-direction:column;gap:3px;min-width:0}
  .f.wide{grid-column:1/-1}
  .f .lbl{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
  .f input,.f textarea{border:0;border-bottom:1px solid var(--line);padding:5px 0;font:inherit;color:var(--ink);background:transparent;resize:vertical;width:100%}
  .f input:focus,.f textarea:focus{outline:none;border-bottom-color:var(--accent)}
  .f.check{flex-direction:row;align-items:center;gap:8px;font-size:12px;padding-top:8px}
  .box{width:14px;height:14px;border:1.5px solid var(--primary);display:inline-grid;place-items:center;font-size:11px;flex:0 0 auto}
  .foot{margin-top:14px;padding-top:8px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:10px;font-size:10.5px;color:var(--muted)}
  .hint{font-size:11px;color:var(--muted);margin-top:8px}
  @media print{
    body{background:#fff}
    .sheet{margin:0;border:0;box-shadow:none;max-width:none;padding:10mm 12mm}
    .no-print{display:none!important}
  }
  @page{size:A4;margin:10mm}
</style>
</head><body>
<div class="sheet">
  <div class="head">${logo}<div class="brand"><b>${esc(brand.name)}</b><small>${esc(brand.claim || "")}</small></div></div>
  <h1>${esc(form.title)}</h1>
  <p class="desc">${esc(form.description || "")}</p>
  <form id="formBody" class="grid" onsubmit="return false">${fieldsHtml}</form>
  ${brand.form_hint ? `<p class="hint">${esc(brand.form_hint)}</p>` : ""}
  <div class="foot"><span>${esc(brand.footer || brand.email || "")}</span><span>${esc(brand.domain || "")}</span></div>
</div>
</body></html>`;
}

async function buildDocx(form, brand, values) {
  const { Document, Packer, Paragraph, TextRun } = loadDocx();
  const vals = values || {};
  const rows = [];
  rows.push(
    new Paragraph({
      children: [
        new TextRun({ text: brand.name || "", bold: true, size: 22 }),
        new TextRun({ text: brand.claim ? "  ·  " + brand.claim : "", size: 18, color: "666666" }),
      ],
    })
  );
  rows.push(new Paragraph({ children: [new TextRun({ text: form.title, bold: true, size: 28 })], spacing: { before: 120, after: 80 } }));
  if (form.description) {
    rows.push(new Paragraph({ children: [new TextRun({ text: form.description, size: 18, color: "666666" })], spacing: { after: 160 } }));
  }
  (form.fields || []).forEach((f) => {
    const v = vals[f.id] != null ? String(vals[f.id]) : "";
    const line = f.type === "check" ? (v === "1" || v === "true" || v === "on" ? "[x] " : "[ ] ") + f.label : f.label + ": " + (v || "________________");
    rows.push(new Paragraph({ children: [new TextRun({ text: line, size: 20 })], spacing: { after: 60 } }));
  });
  if (brand.signature_default) {
    rows.push(new Paragraph({ children: [new TextRun({ text: " ", size: 20 })], spacing: { before: 200 } }));
    rows.push(new Paragraph({ children: [new TextRun({ text: brand.signature_default, size: 18, color: "666666" })] }));
  }
  const doc = new Document({
    sections: [{ properties: {}, children: rows }],
  });
  return Packer.toBuffer(doc);
}

module.exports = {
  FORMS_DIR,
  listForms,
  getForm,
  renderFormHtml,
  buildDocx,
  ensureSeed,
};
