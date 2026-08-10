/**
 * Pilot: echte X/Y-Skalen-Grafiken für passende Lektionen
 * (Leben / Nichtleben / Allfinanz).
 *
 * Idee: Zahlenverhältnisse nicht nur als Karten/Balken-Listen,
 * sondern mit beschrifteter X- und Y-Achse darstellen.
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

/**
 * Column / line chart with labeled X and Y axes.
 * points: [{x, y, label?}]  — x can be category index or numeric
 * opts: {xLabel, yLabel, title, mode:'bars'|'line'|'both', yMax?, yUnit?, cats?}
 */
function xyScale(points, opts = {}) {
  const W = 640,
    H = 280;
  const pad = { l: 56, r: 20, t: 28, b: 56 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const cats = opts.cats || points.map((p, i) => String(p.x != null ? p.x : i + 1));
  const ys = points.map((p) => Number(p.y) || 0);
  const yMax = opts.yMax != null ? opts.yMax : Math.max(...ys, 1) * 1.12;
  const mode = opts.mode || "bars";
  const n = points.length;
  const slot = plotW / Math.max(n, 1);

  // Y ticks
  const tickN = 4;
  let yTicks = "";
  let grid = "";
  for (let i = 0; i <= tickN; i++) {
    const v = (yMax * i) / tickN;
    const y = pad.t + plotH - (v / yMax) * plotH;
    grid += `<line class="viz-grid" x1="${pad.l}" y1="${y.toFixed(1)}" x2="${pad.l + plotW}" y2="${y.toFixed(1)}"/>`;
    const lab = opts.yUnit === "%" ? Math.round(v) + "%" : opts.yUnit === "Mio" ? v.toFixed(v >= 10 ? 0 : 1) : String(Math.round(v));
    yTicks += `<text class="vizlabel small mut" x="${pad.l - 8}" y="${y + 4}" text-anchor="end">${esc(lab)}</text>`;
  }

  // Axes
  const axes = `
    <line class="viz-axis" x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + plotH}"/>
    <line class="viz-axis" x1="${pad.l}" y1="${pad.t + plotH}" x2="${pad.l + plotW}" y2="${pad.t + plotH}"/>
    <text class="vizlabel small mut" x="${pad.l - 8}" y="${pad.t - 10}" text-anchor="end">${esc(opts.yLabel || "Y")}</text>
    <text class="vizlabel small mut" x="${pad.l + plotW}" y="${H - 12}" text-anchor="end">${esc(opts.xLabel || "X")}</text>
  `;

  let series = "";
  let pathD = "";
  points.forEach((p, i) => {
    const cx = pad.l + slot * i + slot / 2;
    const barW = Math.min(36, slot * 0.55);
    const bh = (Math.max(0, Number(p.y) || 0) / yMax) * plotH;
    const by = pad.t + plotH - bh;
    if (mode === "bars" || mode === "both") {
      series += `<rect class="vizfill${(i % 4) + 1}" x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, bh).toFixed(1)}" rx="4"/>`;
    }
    if (mode === "line" || mode === "both") {
      pathD += (pathD ? " L " : "M ") + `${cx.toFixed(1)} ${by.toFixed(1)}`;
      series += `<circle class="vizfill2" cx="${cx.toFixed(1)}" cy="${by.toFixed(1)}" r="4.5"/>`;
    }
    const xlab = cats[i] != null ? cats[i] : String(p.x);
    series += `<text class="vizlabel small" x="${cx.toFixed(1)}" y="${pad.t + plotH + 18}" text-anchor="middle">${esc(xlab)}</text>`;
    if (p.label) {
      series += `<text class="viznum small" x="${cx.toFixed(1)}" y="${(by - 8).toFixed(1)}" text-anchor="middle">${esc(p.label)}</text>`;
    }
  });
  if ((mode === "line" || mode === "both") && pathD) {
    series = `<path class="viz-line" d="${pathD}" fill="none"/>` + series;
  }

  return `<svg viewBox="0 0 ${W} ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(opts.title || "Diagramm")}</title>
    ${grid}${axes}${series}
  </svg>`;
}

function vizBox(kicker, svg, cap) {
  return `<div class="vizbox"><span class="vizkicker">${esc(kicker)}</span>${svg}<p class="vizcap">${cap}</p></div>`;
}

function stripViz(html) {
  return (html || "").replace(/<div class="vizbox">[\s\S]*?<\/div>/g, "");
}

function injectAfterH1(html, block) {
  const m = (html || "").match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + (html || "");
  const i = m.index + m[0].length;
  return html.slice(0, i) + block + html.slice(i);
}

function pilotFor(m) {
  const title = m.title || "";
  const thema = m.thema || "";
  const key = (title + " " + thema).toLowerCase();

  // 1) Zeitwert über Betriebsjahre — klassische XY-Linie
  if (/zeitwert und leistungen/i.test(title)) {
    return vizBox(
      "X/Y-Skala · Zeitwert",
      xyScale(
        [
          { x: "1–2", y: 100, label: "100%" },
          { x: "3", y: 85, label: "85%" },
          { x: "4", y: 75, label: "75%" },
          { x: "5", y: 65, label: "65%" },
          { x: "6", y: 55, label: "55%" },
          { x: "7", y: 45, label: "45%" },
          { x: "ab 8", y: 35, label: "≈35%" },
        ],
        {
          title: "Fahrzeugwert nach Betriebsjahr",
          xLabel: "Betriebsjahr →",
          yLabel: "Wert %",
          yUnit: "%",
          yMax: 100,
          mode: "both",
          cats: ["1–2", "3", "4", "5", "6", "7", "ab 8"],
        }
      ),
      "X = Betriebsjahr, Y = versicherter Fahrzeugwert in Prozent. So liest du den Zeitwertverlauf auf einen Blick."
    );
  }

  // 2) Garantiesummen — Säulen auf Y-Skala
  if (/schäden und garantiesumme/i.test(title) || (/garantiesumme/i.test(title) && /motorfahrzeug/i.test(thema + title))) {
    return vizBox(
      "X/Y-Skala · Garantiesumme",
      xyScale(
        [
          { x: "PW/MR", y: 5, label: "5" },
          { x: "Bus 10–50", y: 10, label: "10" },
          { x: "Gef. Ladung", y: 15, label: "15" },
          { x: "Bus >50", y: 20, label: "20" },
          { x: "Markt üblich", y: 100, label: "100" },
        ],
        {
          title: "Mindest-Garantiesummen",
          xLabel: "Fahrzeugkategorie →",
          yLabel: "Mio. CHF",
          yUnit: "Mio",
          yMax: 110,
          mode: "bars",
          cats: ["PW/MR", "Bus 10–50", "Gef. Ladung", "Bus >50", "Markt"],
        }
      ),
      "X = Kategorie, Y = Garantiesumme in Mio. CHF. Gesetzliche Minima vs. marktübliche Deckung."
    );
  }

  // 3) Selbstbehalt Junglenker — einfacher Vergleich auf Y
  if (/selbstbehalt und bonus-malus/i.test(title) && !/teil 2/i.test(title)) {
    return vizBox(
      "X/Y-Skala · Selbstbehalt",
      xyScale(
        [
          { x: "Junglenker <25", y: 1000, label: "1'000" },
          { x: "Übrige", y: 0, label: "0" },
          { x: "Beispiel hoch", y: 3500, label: "3'500" },
        ],
        {
          title: "Selbstbehalt Motorfahrzeug-Haftpflicht",
          xLabel: "Lenkergruppe →",
          yLabel: "CHF",
          yMax: 4000,
          mode: "bars",
          cats: ["<25 J.", "Übrige", "hoch"],
        }
      ),
      "X = Lenkergruppe, Y = Selbstbehalt in CHF. Typische Grössenordnungen aus dem Lektionstext."
    );
  }

  // 4) Rente 2. Säule — Doppel-Chart BVG/UVG kommt aus _xy-bvg-uvg.js
  if (/rentenberechnung in der 2/i.test(title) || (/bvg\/uvg/i.test(title) && /rente/i.test(title))) {
    return null;
  }

  // 5) KTG — Wartefrist / Leistung (einfach)
  if (/krankentaggeldversicherung/i.test(title)) {
    return vizBox(
      "X/Y-Skala · KTG",
      xyScale(
        [
          { x: "Taggeld typ.", y: 80, label: "80%" },
          { x: "Koord. UVG", y: 80, label: "80%" },
          { x: "Restbedarf", y: 20, label: "≈20%" },
        ],
        {
          title: "Leistungsanteile Krankentaggeld",
          xLabel: "Baustein →",
          yLabel: "% Lohn",
          yUnit: "%",
          yMax: 100,
          mode: "bars",
          cats: ["KTG", "UVG-Niveau", "Lücke"],
        }
      ),
      "X = Leistungsbaustein, Y = Anteil am versicherten Lohn. Hilft, die Koordination einzuordnen."
    );
  }

  return null;
}

function ensureCss(html) {
  if (html.includes(".viz-axis{") || html.includes(".viz-axis {")) return html;
  const css = `
/* ---------- X/Y-Skala ---------- */
.viz-axis{stroke:var(--viz-ink);stroke-width:1.4;stroke-linecap:square}
.viz-grid{stroke:var(--viz-line);stroke-width:1;stroke-dasharray:3 4}
.viz-line{stroke:var(--viz-cyan);stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round}
text.viznum.small{font-size:10.5px}
`;
  const marker = "/* ---------- SVG-Bausteine";
  if (html.includes(marker)) return html.replace(marker, css + "\n" + marker);
  // fallback: after .vizkicker block
  return html.replace(".vizkicker{", css + "\n.vizkicker{");
}

function main() {
  let html = fs.readFileSync(APP, "utf8");
  html = ensureCss(html);
  const { mods, start, end } = loadModules(html);
  const report = [];
  for (const m of mods) {
    if (!["leben", "nichtleben", "allfinanz"].includes(m.fach)) continue;
    const block = pilotFor(m);
    if (!block) continue;
    // Replace existing vizbox(es) then inject our XY pilot once
    let body = stripViz(m.html);
    body = injectAfterH1(body, block);
    if (body !== m.html) {
      m.html = body;
      report.push({ fach: m.fach, title: m.title });
    }
  }
  fs.writeFileSync(APP, html.slice(0, start) + JSON.stringify(mods) + html.slice(end + 1), "utf8");
  // CSS may have been applied on `html` before mods slice — need rewrite carefully
  // Re-read and apply CSS if mods write wiped... Actually we wrote mods into original `html` which already had CSS. Good.
  fs.writeFileSync(path.join(__dirname, "_xy_pilot_report.json"), JSON.stringify(report, null, 2));
  console.log("XY pilots:", report.length);
  report.forEach((r) => console.log("-", r.fach, r.title));
}

main();
