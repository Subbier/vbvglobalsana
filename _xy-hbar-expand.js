/**
 * Weitere Lektionen im Stil der BVG/UVG-Leistungsübersicht:
 * horizontale Balken, X = %, Y = Leistungsart, optional Farbe nach Kategorie.
 */
const fs = require("fs");
const path = require("path");
const APP = path.join(__dirname, "protected", "app.html");

function loadModules(html) {
  const a = html.indexOf("const MODULES=");
  let i = html.indexOf("[", a);
  let depth = 0,
    end = -1;
  for (let k = i; k < html.length; k++) {
    if (html[k] === "[") depth++;
    else if (html[k] === "]") {
      depth--;
      if (depth === 0) {
        end = k;
        break;
      }
    }
  }
  return { mods: JSON.parse(html.slice(i, end + 1)), start: i, end };
}

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const C = {
  alter: "var(--viz-cyan)",
  inv: "#E07A4F",
  tod: "var(--viz-emerald)",
  a: "var(--viz-cyan)",
  b: "#E07A4F",
  c: "var(--viz-emerald)",
  d: "var(--viz-signal)",
};

function hBars(opts) {
  const rows = opts.rows || [];
  const W = opts.width || 640;
  const labelW = opts.labelW || 180;
  const topPad = opts.title ? 36 : 20;
  const botPad = 40;
  const legendH = opts.legend ? 28 : 0;
  const rowH = opts.rowH || 34;
  const barH = Math.min(16, rowH * 0.5);
  const H = topPad + rows.length * rowH + botPad + legendH;
  const barX = 16 + labelW;
  const barMax = W - barX - 56;
  const xMax = opts.xMax || 100;
  const xLabel = opts.xLabel || "in %";

  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">`;
  out += `<title>${esc(opts.title || "Übersicht")}</title>`;
  if (opts.title) {
    out += `<text class="vizlabel" x="${W / 2}" y="18" text-anchor="middle" font-weight="700">${esc(opts.title)}</text>`;
  }

  const plotTop = topPad;
  const plotBot = topPad + rows.length * rowH;

  for (let t = 0; t <= xMax; t += opts.xStep || 20) {
    const x = barX + (t / xMax) * barMax;
    out += `<line class="viz-grid" x1="${x.toFixed(1)}" y1="${plotTop}" x2="${x.toFixed(1)}" y2="${plotBot}"/>`;
    out += `<text class="vizlabel small mut" x="${x.toFixed(1)}" y="${plotBot + 16}" text-anchor="middle">${t}${opts.xUnit || ""}</text>`;
  }
  out += `<line class="viz-axis" x1="${barX}" y1="${plotTop}" x2="${barX}" y2="${plotBot}"/>`;
  out += `<line class="viz-axis" x1="${barX}" y1="${plotBot}" x2="${(barX + barMax).toFixed(1)}" y2="${plotBot}"/>`;
  out += `<text class="vizlabel small mut" x="${(barX + barMax / 2).toFixed(1)}" y="${plotBot + 32}" text-anchor="middle">${esc(xLabel)}</text>`;

  rows.forEach((r, i) => {
    const cy = plotTop + rowH * i + rowH / 2;
    const pct = Number(r.pct) || 0;
    const bw = Math.min(barMax, (pct / xMax) * barMax);
    const by = cy - barH / 2;
    const fill = C[r.kind] || C.a;
    out += `<text class="vizlabel small" x="${barX - 8}" y="${(cy + 4).toFixed(1)}" text-anchor="end">${esc(r.label)}</text>`;
    out += `<rect class="vizfill-card" x="${barX}" y="${by.toFixed(1)}" width="${barMax.toFixed(1)}" height="${barH.toFixed(1)}" rx="3"/>`;
    out += `<rect x="${barX}" y="${by.toFixed(1)}" width="${Math.max(2, bw).toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${fill}"/>`;
    const lab = r.value != null ? r.value : pct + "%";
    out += `<text class="viznum small" x="${(barX + bw + 6).toFixed(1)}" y="${(cy + 4).toFixed(1)}">${esc(lab)}</text>`;
  });

  if (opts.legend && opts.legend.length) {
    let lx = W / 2 - opts.legend.length * 70;
    const ly = H - 10;
    opts.legend.forEach((L) => {
      out += `<rect x="${lx}" y="${ly - 10}" width="12" height="12" rx="2" fill="${C[L.kind] || C.a}"/>`;
      out += `<text class="vizlabel small" x="${lx + 18}" y="${ly}">${esc(L.t)}</text>`;
      lx += L.t.length * 7 + 36;
    });
  }
  out += `</svg>`;
  return out;
}

function viz(kicker, svg, cap) {
  return `<div class="vizbox vizbox-wide"><span class="vizkicker">${esc(kicker)}</span>${svg}<p class="vizcap">${cap}</p></div>`;
}

function stripKickers(html, kickers) {
  let h = html || "";
  for (const k of kickers) {
    const re = new RegExp(
      `<div class="vizbox(?: vizbox-wide)?"><span class="vizkicker">${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<\\/span>[\\s\\S]*?<\\/div>`,
      "g"
    );
    h = h.replace(re, "");
  }
  // also strip escaped amp versions
  h = h.replace(
    /<div class="vizbox(?: vizbox-wide)?"><span class="vizkicker">X\/Y-Skala[^<]*<\/span>[\s\S]*?<\/div>/g,
    ""
  );
  return h;
}

function injectAfterH1(html, block) {
  const m = (html || "").match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + (html || "");
  const i = m.index + m[0].length;
  return html.slice(0, i) + block + html.slice(i);
}

function ensureCss(html) {
  if (html.includes(".vizbox-wide{")) return html;
  const css = `
.vizbox-wide{max-width:100%}
.vizbox-wide svg{width:100%;height:auto;display:block}
`;
  if (html.includes(".viz-axis{")) return html.replace(".viz-axis{", css + "\n.viz-axis{");
  return html.replace(".vizkicker{", css + "\n.vizkicker{");
}

const UVG_ROWS = [
  { label: "Unfalltaggeld", pct: 80, kind: "inv" },
  { label: "Invalidenrente (volle Rente)", pct: 80, kind: "inv" },
  { label: "Witwen-/Witwerrente", pct: 40, kind: "tod" },
  { label: "Halbwaisenrente", pct: 15, kind: "tod" },
  { label: "Vollwaisenrente", pct: 25, kind: "tod" },
  { label: "Obergrenze Hinterlassenenrenten", pct: 70, kind: "tod" },
  { label: "Komplementärrente mit 1. Säule", pct: 90, kind: "inv" },
];

const ZEITWERT_ROWS = [
  { label: "Betriebsjahr 1–2", pct: 100, kind: "a" },
  { label: "Betriebsjahr 3", pct: 85, kind: "a" },
  { label: "Betriebsjahr 4", pct: 75, kind: "b" },
  { label: "Betriebsjahr 5", pct: 65, kind: "b" },
  { label: "Betriebsjahr 6", pct: 55, kind: "c" },
  { label: "Betriebsjahr 7", pct: 45, kind: "c" },
  { label: "ab Betriebsjahr 8", pct: 35, kind: "d" },
];

const KTG_ROWS = [
  { label: "Taggeld typisch (KTG)", pct: 80, kind: "inv" },
  { label: "Vergleich UVG-Taggeld", pct: 80, kind: "inv" },
  { label: "Restbedarf / Lücke", pct: 20, kind: "tod" },
];

const BONUS_ROWS = [
  { label: "Grundprämie (Stufe 100)", pct: 100, kind: "a", value: "100%" },
  { label: "Bonus tief", pct: 40, kind: "c", value: "40%" },
  { label: "Bonus mittel", pct: 60, kind: "a", value: "60%" },
  { label: "Malus Beispiel", pct: 140, kind: "b", value: "140%" },
  { label: "Malus hoch", pct: 160, kind: "inv", value: "160%" },
];

function chartFor(m) {
  const title = m.title || "";
  const thema = m.thema || "";
  const key = title + " " + thema;

  // UVG Leistungsübersicht (single panel, same data as right side of duo)
  if (
    /SUVA UVG-Leistungsübersicht/i.test(title) ||
    /^Obligatorische Unfallversicherung nach UVG$/i.test(title) ||
    /^Zusammenfassung UVG$/i.test(title) ||
    (/^Teil 1$/i.test(title) && /Gesetzliche Unfallversicherung \(UVG/i.test(thema))
  ) {
    return viz(
      "X/Y-Skala · UVG-Leistungen",
      hBars({
        title: "UVG-Geldleistungen in % des versicherten Verdiensts",
        rows: UVG_ROWS,
        xLabel: "Leistungshöhe / Obergrenze in %",
        legend: [
          { t: "Arbeitsunfähigkeit / Invalidität", kind: "inv" },
          { t: "Todesfall", kind: "tod" },
        ],
      }),
      "X = Anteil am versicherten Verdienst, Y = Leistungsart. So liest du die gesetzlichen UVG-Sätze auf einen Blick."
    );
  }

  // Zeitwert — horizontal wie Vorbild
  if (/Zeitwert und Leistungen/i.test(title)) {
    return viz(
      "X/Y-Skala · Zeitwert",
      hBars({
        title: "Versicherter Fahrzeugwert nach Betriebsjahr",
        rows: ZEITWERT_ROWS,
        xLabel: "Zeitwert in % →",
      }),
      "X = versicherter Wert in Prozent, Y = Betriebsjahr. Typischer Abschreibungsverlauf aus dem Lektionstext."
    );
  }

  // KTG
  if (/Krankentaggeldversicherung/i.test(title)) {
    return viz(
      "X/Y-Skala · KTG",
      hBars({
        title: "Leistungsanteile Krankentaggeld (orientierend)",
        rows: KTG_ROWS,
        xLabel: "Anteil am versicherten Lohn in %",
        legend: [
          { t: "Arbeitsunfähigkeit", kind: "inv" },
          { t: "Restbedarf", kind: "tod" },
        ],
      }),
      "X = Anteil am Lohn, Y = Baustein. Hilft, KTG und UVG-Niveau nebeneinander einzuordnen."
    );
  }

  // Bonus-Malus Teil 2 — Prämienstufen
  if (/Selbstbehalt und Bonus-Malus \(Teil 2\)/i.test(title) && /Motorfahrzeug/i.test(thema)) {
    return viz(
      "X/Y-Skala · Bonus-Malus",
      hBars({
        title: "Prämienstufen Bonus-Malus (Beispiele)",
        rows: BONUS_ROWS,
        xMax: 180,
        xStep: 20,
        xLabel: "Prämie in % der Grundprämie",
        xUnit: "",
      }),
      "X = Prämienanteil in Prozent der Grundstufe, Y = Situation. Bonus senkt, Malus erhöht die Prämie."
    );
  }

  // AHV/IV — Hinterlassenen-/Invaliditätsanteile wenn im Text
  if (/Rentenberechnung in der 1\. Säule/i.test(title)) {
    return viz(
      "X/Y-Skala · AHV/IV-Anteile",
      hBars({
        title: "Wichtige Anteile in der 1. Säule (orientierend)",
        rows: [
          { label: "Vollrente (Referenz)", pct: 100, kind: "alter" },
          { label: "Witwen-/Witwerrente", pct: 80, kind: "tod" },
          { label: "Waisenrente", pct: 40, kind: "tod" },
          { label: "IV-Vollrente", pct: 100, kind: "inv" },
          { label: "IV ab erheblichem Grad (Beispiel)", pct: 60, kind: "inv" },
        ],
        xLabel: "Anteil an der massgebenden Rente in %",
        legend: [
          { t: "Alter", kind: "alter" },
          { t: "Invalidität", kind: "inv" },
          { t: "Todesfall", kind: "tod" },
        ],
      }),
      "X = Anteil, Y = Leistungsart. Orientierungswerte — Details und aktuelle Beträge immer am Gesetzestext prüfen."
    );
  }

  return null;
}

function stripOldCharts(html) {
  let body = html || "";
  // previous X/Y pilots (vertical or horizontal)
  body = body.replace(
    /<div class="vizbox(?: vizbox-wide)?"><span class="vizkicker">X\/Y-Skala[^<]*<\/span>[\s\S]*?<\/div>/g,
    ""
  );
  // known old single-panel UVG/KTG kickers that we replace
  const oldKickers = [
    "Leistungsübersicht",
    "Leistungsdauer",
    "Leistungen",
    "UVG-Geldleistungen in % des versicherten Verdiensts",
    "UVG-Geldleistungen",
  ];
  for (const k of oldKickers) {
    const re = new RegExp(
      `<div class="vizbox"><span class="vizkicker">${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<\\/span>[\\s\\S]*?<\\/div>`,
      "g"
    );
    body = body.replace(re, "");
  }
  return body;
}

function main() {
  let html = fs.readFileSync(APP, "utf8");
  html = ensureCss(html);
  const { mods, start, end } = loadModules(html);
  const report = [];
  for (const m of mods) {
    const block = chartFor(m);
    if (!block) continue;
    // AHV: keep Säulen-Viz; only strip prior X/Y if any
    let body = m.html;
    if (/Rentenberechnung in der 1\. Säule/i.test(m.title)) {
      body = body.replace(
        /<div class="vizbox(?: vizbox-wide)?"><span class="vizkicker">X\/Y-Skala[^<]*<\/span>[\s\S]*?<\/div>/g,
        ""
      );
    } else {
      body = stripOldCharts(body);
    }
    body = injectAfterH1(body, block);
    if (body !== m.html) {
      m.html = body;
      report.push({ fach: m.fach, title: m.title, thema: m.thema });
    }
  }
  fs.writeFileSync(APP, html.slice(0, start) + JSON.stringify(mods) + html.slice(end + 1), "utf8");
  console.log("Expanded h-bar charts:", report.length);
  report.forEach((r) => console.log("-", r.fach, r.title, r.thema ? "(" + r.thema + ")" : ""));
}

main();
