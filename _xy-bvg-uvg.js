/**
 * BVG/UVG Leistungsübersicht als Doppel-X/Y-Balkendiagramm
 * (Vorbild: horizontale Balken, X = % 0–100, Farbe nach Risikoart)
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

const COLORS = {
  alter: "var(--viz-cyan)",
  inv: "#E07A4F",
  tod: "var(--viz-emerald)",
};

const BVG = [
  { label: "Altersrente", pct: 100, kind: "alter" },
  { label: "Pensionierten-Kinderrente", pct: 20, kind: "alter" },
  { label: "Invalidenrente (volle Rente)", pct: 100, kind: "inv" },
  { label: "Invaliden-Kinderrente", pct: 20, kind: "inv" },
  { label: "Ehegattenrente", pct: 60, kind: "tod" },
  { label: "Waisenrente", pct: 20, kind: "tod" },
];

const UVG = [
  { label: "Unfalltaggeld", pct: 80, kind: "inv" },
  { label: "Invalidenrente (volle Rente)", pct: 80, kind: "inv" },
  { label: "Witwen-/Witwerrente", pct: 40, kind: "tod" },
  { label: "Halbwaisenrente", pct: 15, kind: "tod" },
  { label: "Vollwaisenrente", pct: 25, kind: "tod" },
  { label: "Obergrenze aller Hinterlassenenrenten", pct: 70, kind: "tod" },
  { label: "Komplementärrente mit 1. Säule", pct: 90, kind: "inv" },
];

function panel(title, rows, ox, oy, pw, ph) {
  const labelW = 168;
  const barX = ox + labelW + 10;
  const barMax = pw - labelW - 52;
  const topPad = 28;
  const botPad = 36;
  const usable = ph - topPad - botPad;
  const rowH = usable / rows.length;
  const barH = Math.min(16, rowH * 0.55);

  let out = "";
  out += `<text class="vizlabel" x="${ox + pw / 2}" y="${oy + 16}" text-anchor="middle" font-weight="700">${esc(title)}</text>`;

  // vertical grid 0..100 step 20
  for (let t = 0; t <= 100; t += 20) {
    const x = barX + (t / 100) * barMax;
    out += `<line class="viz-grid" x1="${x.toFixed(1)}" y1="${oy + topPad}" x2="${x.toFixed(1)}" y2="${(oy + topPad + usable).toFixed(1)}"/>`;
    out += `<text class="vizlabel small mut" x="${x.toFixed(1)}" y="${(oy + ph - 14).toFixed(1)}" text-anchor="middle">${t}</text>`;
  }
  // axes
  out += `<line class="viz-axis" x1="${barX}" y1="${oy + topPad}" x2="${barX}" y2="${(oy + topPad + usable).toFixed(1)}"/>`;
  out += `<line class="viz-axis" x1="${barX}" y1="${(oy + topPad + usable).toFixed(1)}" x2="${(barX + barMax).toFixed(1)}" y2="${(oy + topPad + usable).toFixed(1)}"/>`;
  out += `<text class="vizlabel small mut" x="${(barX + barMax / 2).toFixed(1)}" y="${(oy + ph - 2).toFixed(1)}" text-anchor="middle">Leistungshöhe / Obergrenze in %</text>`;

  rows.forEach((r, i) => {
    const cy = oy + topPad + rowH * i + rowH / 2;
    const bw = (r.pct / 100) * barMax;
    const by = cy - barH / 2;
    const fill = COLORS[r.kind] || COLORS.alter;
    out += `<text class="vizlabel small" x="${barX - 8}" y="${(cy + 4).toFixed(1)}" text-anchor="end">${esc(r.label)}</text>`;
    out += `<rect class="vizfill-card" x="${barX}" y="${by.toFixed(1)}" width="${barMax.toFixed(1)}" height="${barH.toFixed(1)}" rx="3"/>`;
    out += `<rect x="${barX}" y="${by.toFixed(1)}" width="${Math.max(2, bw).toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${fill}"/>`;
    out += `<text class="viznum small" x="${(barX + bw + 6).toFixed(1)}" y="${(cy + 4).toFixed(1)}">${r.pct}%</text>`;
  });
  return out;
}

function bvgUvgSvg() {
  const W = 920,
    H = 420;
  const gap = 28;
  const side = (W - gap - 24) / 2;
  const panelH = 340;
  const oy = 36;
  const legendY = H - 28;

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<title>Leistungsübersicht der Schweizer BVG- und UVG-Renten</title>`;
  svg += `<text class="vizlabel" x="${W / 2}" y="18" text-anchor="middle" font-weight="700">Leistungsübersicht der Schweizer BVG- und UVG-Renten</text>`;
  svg += panel("BVG", BVG, 12, oy, side, panelH);
  svg += panel("UVG", UVG, 12 + side + gap, oy, side, panelH);

  // legend
  const legend = [
    { t: "Alter", c: COLORS.alter },
    { t: "Arbeitsunfähigkeit / Invalidität", c: COLORS.inv },
    { t: "Todesfall", c: COLORS.tod },
  ];
  let lx = W / 2 - 260;
  legend.forEach((L) => {
    svg += `<rect x="${lx}" y="${legendY - 10}" width="12" height="12" rx="2" fill="${L.c}"/>`;
    svg += `<text class="vizlabel small" x="${lx + 18}" y="${legendY}">${esc(L.t)}</text>`;
    lx += L.t.length * 7.2 + 40;
  });
  svg += `</svg>`;
  return svg;
}

function vizBlock() {
  return (
    `<div class="vizbox vizbox-wide"><span class="vizkicker">X/Y-Skala · BVG &amp; UVG</span>` +
    bvgUvgSvg() +
    `<p class="vizcap">X = Leistungshöhe / Obergrenze in %, Y = Leistungsart. Farbe = Risikoart (Alter / Invalidität / Todesfall). Prozentwerte wie im Prüfungsstoff — die Bezugsbasis variiert je nach Leistung.</p></div>`
  );
}

function ensureCss(html) {
  if (html.includes(".vizbox-wide")) return html;
  const css = `
.vizbox-wide{max-width:100%}
.vizbox-wide svg{width:100%;height:auto;display:block}
`;
  if (html.includes(".viz-axis{")) {
    return html.replace(".viz-axis{", css + "\n.viz-axis{");
  }
  return html.replace(".vizkicker{", css + "\n.vizkicker{");
}

function stripXyPilot(html) {
  return (html || "").replace(
    /<div class="vizbox"><span class="vizkicker">X\/Y-Skala · Invalidität<\/span>[\s\S]*?<\/div>/,
    ""
  );
}

function stripBvgUvgWide(html) {
  return (html || "").replace(
    /<div class="vizbox(?: vizbox-wide)?"><span class="vizkicker">X\/Y-Skala · BVG &amp; UVG<\/span>[\s\S]*?<\/div>/g,
    ""
  );
}

function injectAfterH1(html, block) {
  const m = (html || "").match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + (html || "");
  const i = m.index + m[0].length;
  return html.slice(0, i) + block + html.slice(i);
}

function matchLesson(m) {
  const t = m.title || "";
  if (/rentenberechnung in der 2/i.test(t)) return true;
  if (/^Rentenberechnung BVG und UVG$/i.test(t)) return true;
  return false;
}

function main() {
  let html = fs.readFileSync(APP, "utf8");
  html = ensureCss(html);
  const { mods, start, end } = loadModules(html);
  const block = vizBlock();
  const report = [];
  for (const m of mods) {
    if (!matchLesson(m)) continue;
    let body = stripBvgUvgWide(m.html);
    body = stripXyPilot(body);
    // For KZ lesson that already has separate BVG/UVG vizboxes: keep text, replace first viz cluster after h1
    if (/^Rentenberechnung BVG und UVG$/i.test(m.title)) {
      // remove consecutive vizboxes right after h1 (the two bar charts)
      body = body.replace(
        /(<h1[^>]*>[\s\S]*?<\/h1>)\s*(?:<div class="vizbox">[\s\S]*?<\/div>\s*){1,3}/i,
        "$1"
      );
    }
    body = injectAfterH1(body, block);
    if (body !== m.html) {
      m.html = body;
      report.push({ fach: m.fach, title: m.title });
    }
  }
  fs.writeFileSync(APP, html.slice(0, start) + JSON.stringify(mods) + html.slice(end + 1), "utf8");
  console.log("Updated:", report.length);
  report.forEach((r) => console.log("-", r.fach, r.title));
}

main();
