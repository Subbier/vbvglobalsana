/**
 * 1) Wire Neutral .docx Vorlagen into Downloads UI
 * 2) Inject donut / bar / heatmap vizboxes into key NL+Leben lessons
 */
const fs = require('fs');
const path = require('path');
const APP = path.join(__dirname, 'protected', 'app.html');

function extract(html, name) {
  const start = html.indexOf('const ' + name + '=');
  const bracket = html.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = bracket; i < html.length; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  return { start, end: html[end] === ';' ? end + 1 : end, arr: eval(html.slice(bracket, end)) };
}
function replace(html, name, arr) {
  const start = html.indexOf('const ' + name + '=');
  const bracket = html.indexOf('[', start);
  let depth = 0, end = -1;
  for (let i = bracket; i < html.length; i++) {
    if (html[i] === '[') depth++;
    else if (html[i] === ']') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  let after = end;
  if (html[after] === ';') after++;
  return html.slice(0, start) + 'const ' + name + '=' + JSON.stringify(arr) + ';' + html.slice(after);
}

function vizBox(kicker, svg, cap) {
  return `<div class="vizbox"><span class="vizkicker">${kicker}</span>${svg}<p class="vizcap">${cap}</p></div>`;
}

function donut(items, title) {
  // items: [{label, value, cls}] values as shares totaling ~100
  const cx = 120, cy = 120, r = 70, ri = 42;
  let a0 = -Math.PI / 2;
  const total = items.reduce((s, x) => s + x.value, 0) || 1;
  const paths = items.map((it, idx) => {
    const a1 = a0 + (it.value / total) * Math.PI * 2;
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const xi0 = cx + ri * Math.cos(a0), yi0 = cy + ri * Math.sin(a0);
    const xi1 = cx + ri * Math.cos(a1), yi1 = cy + ri * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} L ${xi1} ${yi1} A ${ri} ${ri} 0 ${large} 0 ${xi0} ${yi0} Z`;
    a0 = a1;
    return `<path class="vizfill${(idx % 4) + 1}" d="${d}"><title>${it.label}: ${it.value}</title></path>`;
  }).join('');
  const legend = items.map((it, idx) => {
    const y = 40 + idx * 28;
    return `<rect class="vizfill${(idx % 4) + 1}" x="250" y="${y}" width="14" height="14" rx="3"/><text class="vizlabel" x="274" y="${y + 12}">${it.label}</text><text class="viznum" x="430" y="${y + 12}" text-anchor="end">${it.value}%</text>`;
  }).join('');
  return `<svg viewBox="0 0 460 240" role="img" xmlns="http://www.w3.org/2000/svg"><title>${title}</title>${paths}<circle cx="${cx}" cy="${cy}" r="${ri - 2}" class="vizfill-paper"/><text class="vizlabel small mut" x="${cx}" y="${cy - 4}" text-anchor="middle">Anteil</text><text class="viznum" x="${cx}" y="${cy + 16}" text-anchor="middle">100%</text>${legend}</svg>`;
}

function bars(items, title, unit) {
  const max = Math.max(...items.map((x) => x.value), 1);
  const W = 560, H = 40 + items.length * 36;
  const rows = items.map((it, idx) => {
    const y = 28 + idx * 36;
    const w = Math.round((it.value / max) * 320);
    return `<text class="vizlabel" x="8" y="${y + 14}">${it.label}</text><rect class="vizfill${(idx % 4) + 1}" x="200" y="${y}" width="${w}" height="20" rx="4"/><text class="viznum" x="${210 + w}" y="${y + 15}">${it.value}${unit || ''}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${title}</title>${rows}</svg>`;
}

function heatmap(rows, cols, values, title) {
  // values: flat row-major 0..1
  const cell = 48, ox = 110, oy = 36;
  let cells = '';
  values.forEach((v, i) => {
    const r = Math.floor(i / cols.length), c = i % cols.length;
    const x = ox + c * (cell + 6), y = oy + r * (cell + 6);
    const opacity = 0.25 + v * 0.75;
    cells += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="6" class="vizfill1" style="opacity:${opacity.toFixed(2)}"/><text class="viznum small inv" x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" style="opacity:${v > 0.45 ? 1 : 0}">${Math.round(v * 100)}</text>`;
  });
  const colL = cols.map((c, i) => `<text class="vizlabel small" x="${ox + i * (cell + 6) + cell / 2}" y="22" text-anchor="middle">${c}</text>`).join('');
  const rowL = rows.map((r, i) => `<text class="vizlabel small" x="${ox - 10}" y="${oy + i * (cell + 6) + cell / 2 + 4}" text-anchor="end">${r}</text>`).join('');
  const H = oy + rows.length * (cell + 6) + 10;
  const W = ox + cols.length * (cell + 6) + 20;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${title}</title>${colL}${rowL}${cells}</svg>`;
}

function injectAfterH1(html, block) {
  if (!html || html.includes('vizbox')) return html; // already has viz
  const m = html.match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + html;
  const i = m.index + m[0].length;
  return html.slice(0, i) + block + html.slice(i);
}

const FILE_BY_ID = {
  vbv_checkliste_gespr_chsvorbereitung_81: 'd_VO_Checkliste_Gespraechsvorbereitung.docx',
  vbv_gespr_chsagenda_82: 'd_VO_Gespraechsagenda.docx',
  vbv_beratungsinformation_nach_art_45_vag_muster__83: 'd_VO_Musterbeispiel_VAG45.docx',
  vbv_bedarfsbogen_84: 'd_VO_Bedarfsbogen.docx',
  vbv_beratungsprotokoll_85: 'd_VO_Beratungsprotokoll.docx',
  vbv_beobachtungsbogen_86: 'd_VO_Beobachtungsbogen_Kundenberatung.docx',
  vbv_hilfsraster_vorsorgeanalyse_alter_tod_invalidit_t_87: 'd_VO_Alter_IV_Tod_Hilfsraster.docx',
  vbv_l_sungsraster_tod_invalidit_t_alter_88: 'd_VO_Tod_IV_Alter_Loesungsraster.docx',
  vbv_budgetvorlage_89: 'd_VO_Budget.docx',
  vbv_anlegerprofil_90: 'd_VO_Anlegerprofil.docx',
  vbv_vollmacht_ahv_iv_91: 'd_VO_Vollmacht_AHV_IK-Auszug.docx',
  vbv_patientenverf_gung_92: 'd_VO_Patientenverfuegung.docx',
  vbv_vorsorgeauftrag_beispiel_93: 'd_VO_Muster-Vorsorgeauftrag.docx',
  vbv_testament_beispiel_94: 'd_VO_Muster-Testament.docx',
  vbv_tragbarkeitsrechner_wohneigentum_95: 'd_VO_Wohneigentum_Tragbarkeitsrechnung.docx',
  vbv_checkliste_lenkernachweis_96: 'd_VO_Checkliste_Lenker_Nachweis.docx',
  vbv_hausrat_versicherungssumme_ermitteln_97: 'd_VO_Ermittlung_Versicherungssumme_Hausrat.docx',
  vbv_bedarfsbogen_kmu_98: 'd_VO_Bedarfsbogen_KMU.docx',
  vbv_kmu_versicherungssumme_ermitteln_99: 'd_VO_Ermittlung_Versicherungssumme_KMU.docx',
  vbv_suva_uvg_leistungs_bersicht_100: 'd_UVG-Leistungsuebersicht.docx',
  vbv_bedarfsbogen_und_beratungsprotokoll_krankenversich_101: 'd_VO_Bedarfsbogen_Beratungsprotokoll_Krankenversicherung.docx'
};

let html = fs.readFileSync(APP, 'utf8');
const MODULES = extract(html, 'MODULES').arr;

// --- Inject viz into NL/Leben by theme keyword ---
const VIZ_RULES = [
  {
    match: (m) => m.fach === 'nichtleben' && /Haftpflicht/i.test(m.thema || m.title) && /Garantiesumme|Schäden|Obligatorium/i.test(m.title),
    html: vizBox(
      'Mindest-Garantiesummen',
      bars([
        { label: 'PW / Motorrad', value: 5 },
        { label: 'Bus 10–50', value: 10 },
        { label: 'Gefährl. Ladung', value: 15 },
        { label: 'Bus >50', value: 20 },
        { label: 'Marktüblich max.', value: 100 }
      ], 'Garantiesummen Motorfahrzeughaftpflicht', ' Mio.'),
      '<strong>Balken:</strong> Gesetzliche Mindest-Garantiesummen in Mio. CHF — Markt oft bis 100 Mio.'
    )
  },
  {
    match: (m) => m.fach === 'nichtleben' && /Kasko/i.test(m.thema || '') && /Zweck|Gefahren|Teil|Voll|Vertragsprämie/i.test(m.title),
    html: vizBox(
      'Teilkasko vs. Vollkasko',
      donut([
        { label: 'Feuer / Elementar', value: 22 },
        { label: 'Diebstahl / Glas', value: 28 },
        { label: 'Tier / Vandalismus', value: 18 },
        { label: 'Kollision (nur Voll)', value: 32 }
      ], 'Gefahrenanteile Kasko (illustrativ)'),
      '<strong>Donut:</strong> Typische Gefahrengruppen — Kollision nur in der Vollkasko.'
    )
  },
  {
    match: (m) => m.fach === 'nichtleben' && /Rechtsschutz/i.test(m.thema || m.title),
    html: vizBox(
      'Rechtsschutz-Bereiche',
      donut([
        { label: 'Privat', value: 40 },
        { label: 'Verkehr', value: 35 },
        { label: 'Betrieb', value: 25 }
      ], 'Hauptbereiche Rechtsschutz'),
      '<strong>Donut:</strong> Drei Hauptbereiche — oft flexibel kombinierbar.'
    )
  },
  {
    match: (m) => m.fach === 'nichtleben' && /Hausrat/i.test(m.thema || '') && /Gefahren|Halter|Leistung/i.test(m.title),
    html: vizBox(
      'Risiko-Heatmap Haushalt',
      heatmap(
        ['Feuer', 'Wasser', 'Diebstahl', 'Elementar'],
        ['Wohnung', 'EFH', 'EG'],
        [0.9, 0.7, 0.8, 0.75, 0.85, 0.55, 0.7, 0.5, 0.65, 0.8, 0.9, 0.7],
        'Relative Risikointensität (illustrativ)'
      ),
      '<strong>Heatmap:</strong> Je dunkler, desto höher die typische Risikointensität — immer AVB prüfen.'
    )
  },
  {
    match: (m) => m.fach === 'leben' && /AHV|1\.\s*Säule/i.test(m.thema || m.title),
    html: vizBox(
      'Drei-Säulen-Mix (illustrativ)',
      donut([
        { label: '1. Säule AHV/IV', value: 40 },
        { label: '2. Säule BVG', value: 35 },
        { label: '3. Säule', value: 25 }
      ], 'Vorsorgeanteile'),
      '<strong>Donut:</strong> Typische Gewichtung der drei Säulen — individuell stark unterschiedlich.'
    )
  },
  {
    match: (m) => m.fach === 'leben' && /BVG|2\.\s*Säule|UVG/i.test(m.thema || m.title),
    html: vizBox(
      'Leistungsarten 2. Säule',
      bars([
        { label: 'Altersrente', value: 70 },
        { label: 'Invalidität', value: 55 },
        { label: 'Hinterlassene', value: 45 },
        { label: 'Kapitaloption', value: 35 }
      ], 'Relative Bedeutung (illustrativ)', ''),
      '<strong>Balken:</strong> Orientierungsbild zu Leistungsfeldern — Details in BVG/UVG und Reglement.'
    )
  },
  {
    match: (m) => m.fach === 'nichtleben' && /Gebäude/i.test(m.thema || ''),
    html: vizBox(
      'Gebäude: Gefahr × Deckung',
      heatmap(
        ['Feuer', 'Elementar', 'Haftpflicht'],
        ['Grund', 'Zusatz', 'Kantonal'],
        [1, 0.6, 0.9, 0.85, 0.7, 0.95, 0.5, 0.4, 0.3],
        'Deckungsmatrix Gebäude'
      ),
      '<strong>Heatmap:</strong> Welche Gefahren typischerweise wo abgedeckt sind — kantonal unterschiedlich.'
    )
  },
  {
    match: (m) => m.fach === 'nichtleben' && /Reise/i.test(m.thema || ''),
    html: vizBox(
      'Reiseversicherung Bausteine',
      donut([
        { label: 'Annullation', value: 35 },
        { label: 'Personenassistance', value: 30 },
        { label: 'Gepäck', value: 20 },
        { label: 'Fahrzeugassistance', value: 15 }
      ], 'Reise-Bausteine'),
      '<strong>Donut:</strong> Häufige Bausteine einer Reiseversicherung.'
    )
  }
];

let injected = 0;
MODULES.forEach((m) => {
  if (!['nichtleben', 'leben', 'allfinanz'].includes(m.fach)) return;
  if ((m.html || '').includes('vizbox')) return;
  for (const rule of VIZ_RULES) {
    if (rule.match(m)) {
      m.html = injectAfterH1(m.html, rule.html);
      injected++;
      break;
    }
  }
});
console.log('Injected viz into', injected, 'lessons');

html = replace(html, 'MODULES', MODULES);

// --- CSS extras for dl buttons + viz gallery ---
if (!html.includes('.ckp-dl-file')) {
  html = html.replace(
    '.ckp-dl-go{font-size:12px;font-weight:700;color:var(--c-smaragd-text);margin-top:auto}',
    `.ckp-dl-go{font-size:12px;font-weight:700;color:var(--c-smaragd-text);margin-top:auto}
.ckp-dl-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.ckp-dl-file,.ckp-dl-lek{
  display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;
  border-radius:8px;padding:7px 10px;text-decoration:none;border:1px solid var(--c-line);cursor:pointer;
}
.ckp-dl-file{background:var(--c-smaragd);color:#fff;border-color:var(--c-smaragd)}
.ckp-dl-lek{background:#fff;color:var(--c-smaragd-text)}
.ckp-dl-badge{font-family:var(--f-mono);font-size:10px;letter-spacing:.03em;text-transform:uppercase;color:var(--c-cyan-text);background:#EAF7FF;border:1px solid #CFEBFC;border-radius:5px;padding:2px 6px;width:fit-content}
.ckp-viz-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;margin:14px 0 22px}
.ckp-viz-card{background:#fff;border:1px solid var(--c-line);border-radius:var(--c-r);padding:12px}
.ckp-viz-card h3{margin:0 0 6px;font-size:14px}
.ckp-viz-card p{margin:0;font-size:12.5px;color:var(--c-muted);line-height:1.45}`
  );
}

// --- Replace downloads renderer ---
const oldFnStart = html.indexOf('function ckpRenderDownloads(body){');
if (oldFnStart < 0) throw new Error('ckpRenderDownloads not found');
const nextFn = html.indexOf('\nfunction ckp', oldFnStart + 10);
const nextVar = html.indexOf('\nvar CKP_GL', oldFnStart + 10);
const end = Math.min(
  nextFn > 0 ? nextFn : Infinity,
  nextVar > 0 ? nextVar : Infinity,
  html.indexOf('\n/* ================================================================', oldFnStart + 10)
);
if (!isFinite(end)) throw new Error('end of ckpRenderDownloads not found');

const newDownloads = `function ckpRenderDownloads(body){
  var items=ckpWerkzeugkasten();
  var byKat={};
  items.forEach(function(it){
    var kat=CKP_WZ_KAT[it.m.id]||'Weitere';
    byKat[kat]=byKat[kat]||[];
    byKat[kat].push(it);
  });
  var gallery='<div class="ckp-viz-gallery">'
    +'<div class="ckp-viz-card"><h3>Donut / Torus</h3><p>Anteile und Bausteine — z.&nbsp;B. Teil- vs. Vollkasko, Säulenmix, Reisebausteine.</p></div>'
    +'<div class="ckp-viz-card"><h3>Balkendiagramm</h3><p>Vergleiche und Summen — z.&nbsp;B. Garantiesummen, Leistungsarten der 2.&nbsp;Säule.</p></div>'
    +'<div class="ckp-viz-card"><h3>Heatmap</h3><p>Zwei Dimensionen gleichzeitig — z.&nbsp;B. Gefahr × Wohnsituation oder Gebäude-Deckung.</p></div>'
    +'<div class="ckp-viz-card"><h3>Prozesskette</h3><p>Abläufe Schritt für Schritt — bereits im Krankenzusatz stark genutzt.</p></div>'
    +'</div>';
  var groups=CKP_WZ_ORDER.filter(function(k){ return byKat[k] && byKat[k].length; }).map(function(kat){
    var cards=byKat[kat].map(function(it){
      var text=ckpExcerpt(it.m);
      var file=CKP_WZ_FILE[it.m.id];
      var fileBtn=file
        ? ('<a class="ckp-dl-file" href="/downloads/vorlagen/'+encodeURIComponent(file)+'" download onclick="event.stopPropagation()">Word-Vorlage ↓</a>')
        : '';
      return '<div class="ckp-dl-card">'
        +'<span class="ckp-dl-badge">Testvorlage · bearbeitbar</span>'
        +'<div class="ckp-dl-t">'+ckpEsc(it.m.title)+'</div>'
        +'<div class="ckp-dl-x">'+ckpEsc(text)+(text.length>=140?'…':'')+'</div>'
        +'<div class="ckp-dl-actions">'
          +fileBtn
          +'<button type="button" class="ckp-dl-lek" onclick="ckpGo(\\'module/'+it.i+'\\')">Lektion öffnen →</button>'
        +'</div>'
        +'</div>';
    }).join('');
    return '<div class="ckp-dl-group"><div class="ckp-dl-title">'+ckpEsc(kat)+' <span class="ckp-dl-count">'+byKat[kat].length+'</span></div>'
      +'<div class="ckp-dl-grid">'+cards+'</div></div>';
  }).join('');
  body.innerHTML =
    '<h2 class="ckp-sec-h">Downloads &amp; Hilfsmittel</h2>'
    +'<p class="ckp-sec-sub">Word-Vorlagen (.docx) zum Bearbeiten und Ausdrucken — Teststand aus dem Neutral-Ordner. Zusätzlich: Lektion mit Erklärung öffnen.</p>'
    +'<h3 style="font-size:15px;margin:18px 0 6px">Grafische Darstellungen im Lehrgang</h3>'
    +'<p class="ckp-sec-sub" style="margin-top:0">In den Lektionen findest du Donuts, Balken, Heatmaps und Prozessketten — hier die Überblickstypen:</p>'
    +gallery
    +(groups || '<p class="ckp-kpi-hint">Keine Vorlagen gefunden.</p>');
}
`;

// Fix escaped quotes for embedding in file
const newDownloadsFixed = newDownloads.replace(/ckpGo\(\\'module\//g, "ckpGo('module/").replace(/\\'\)/g, "')");

// Actually my escape was messy - write clean version
const cleanDownloads = `function ckpRenderDownloads(body){
  var items=ckpWerkzeugkasten();
  var byKat={};
  items.forEach(function(it){
    var kat=CKP_WZ_KAT[it.m.id]||'Weitere';
    byKat[kat]=byKat[kat]||[];
    byKat[kat].push(it);
  });
  var gallery='<div class="ckp-viz-gallery">'
    +'<div class="ckp-viz-card"><h3>Donut / Torus</h3><p>Anteile und Bausteine — z.&nbsp;B. Teil- vs. Vollkasko, Säulenmix, Reisebausteine.</p></div>'
    +'<div class="ckp-viz-card"><h3>Balkendiagramm</h3><p>Vergleiche und Summen — z.&nbsp;B. Garantiesummen, Leistungsarten der 2.&nbsp;Säule.</p></div>'
    +'<div class="ckp-viz-card"><h3>Heatmap</h3><p>Zwei Dimensionen gleichzeitig — z.&nbsp;B. Gefahr × Wohnsituation oder Gebäude-Deckung.</p></div>'
    +'<div class="ckp-viz-card"><h3>Prozesskette</h3><p>Abläufe Schritt für Schritt — bereits im Krankenzusatz stark genutzt.</p></div>'
    +'</div>';
  var groups=CKP_WZ_ORDER.filter(function(k){ return byKat[k] && byKat[k].length; }).map(function(kat){
    var cards=byKat[kat].map(function(it){
      var text=ckpExcerpt(it.m);
      var file=CKP_WZ_FILE[it.m.id];
      var fileBtn=file
        ? ('<a class="ckp-dl-file" href="/downloads/vorlagen/'+encodeURIComponent(file)+'" download onclick="event.stopPropagation()">Word-Vorlage \\u2193</a>')
        : '';
      return '<div class="ckp-dl-card">'
        +'<span class="ckp-dl-badge">Testvorlage \\u00b7 bearbeitbar</span>'
        +'<div class="ckp-dl-t">'+ckpEsc(it.m.title)+'</div>'
        +'<div class="ckp-dl-x">'+ckpEsc(text)+(text.length>=140?'\\u2026':'')+'</div>'
        +'<div class="ckp-dl-actions">'
          +fileBtn
          +'<button type="button" class="ckp-dl-lek" onclick="ckpGo(\\x27module/'+it.i+'\\x27)">Lektion \\u00f6ffnen \\u2192</button>'
        +'</div>'
        +'</div>';
    }).join('');
    return '<div class="ckp-dl-group"><div class="ckp-dl-title">'+ckpEsc(kat)+' <span class="ckp-dl-count">'+byKat[kat].length+'</span></div>'
      +'<div class="ckp-dl-grid">'+cards+'</div></div>';
  }).join('');
  body.innerHTML =
    '<h2 class="ckp-sec-h">Downloads &amp; Hilfsmittel</h2>'
    +'<p class="ckp-sec-sub">Word-Vorlagen (.docx) zum Bearbeiten und Ausdrucken \\u2014 Teststand aus dem Neutral-Ordner. Zus\\u00e4tzlich: Lektion mit Erkl\\u00e4rung \\u00f6ffnen.</p>'
    +'<h3 style="font-size:15px;margin:18px 0 6px">Grafische Darstellungen im Lehrgang</h3>'
    +'<p class="ckp-sec-sub" style="margin-top:0">In den Lektionen findest du Donuts, Balken, Heatmaps und Prozessketten \\u2014 hier die \\u00dcberblickstypen:</p>'
    +gallery
    +(groups || '<p class="ckp-kpi-hint">Keine Vorlagen gefunden.</p>');
}
`;

// Simpler: write function to external snippet file and insert without unicode escapes mess
const snip = String.raw`function ckpRenderDownloads(body){
  var items=ckpWerkzeugkasten();
  var byKat={};
  items.forEach(function(it){
    var kat=CKP_WZ_KAT[it.m.id]||'Weitere';
    byKat[kat]=byKat[kat]||[];
    byKat[kat].push(it);
  });
  var gallery='<div class="ckp-viz-gallery">'
    +'<div class="ckp-viz-card"><h3>Donut / Torus</h3><p>Anteile und Bausteine — z.&nbsp;B. Teil- vs. Vollkasko, Säulenmix, Reisebausteine.</p></div>'
    +'<div class="ckp-viz-card"><h3>Balkendiagramm</h3><p>Vergleiche und Summen — z.&nbsp;B. Garantiesummen, Leistungsarten der 2.&nbsp;Säule.</p></div>'
    +'<div class="ckp-viz-card"><h3>Heatmap</h3><p>Zwei Dimensionen gleichzeitig — z.&nbsp;B. Gefahr × Wohnsituation oder Gebäude-Deckung.</p></div>'
    +'<div class="ckp-viz-card"><h3>Prozesskette</h3><p>Abläufe Schritt für Schritt — bereits im Krankenzusatz stark genutzt.</p></div>'
    +'</div>';
  var groups=CKP_WZ_ORDER.filter(function(k){ return byKat[k] && byKat[k].length; }).map(function(kat){
    var cards=byKat[kat].map(function(it){
      var text=ckpExcerpt(it.m);
      var file=CKP_WZ_FILE[it.m.id];
      var fileBtn=file
        ? ('<a class="ckp-dl-file" href="/downloads/vorlagen/'+encodeURIComponent(file)+'" download onclick="event.stopPropagation()">Word-Vorlage ↓</a>')
        : '';
      return '<div class="ckp-dl-card">'
        +'<span class="ckp-dl-badge">Testvorlage · bearbeitbar</span>'
        +'<div class="ckp-dl-t">'+ckpEsc(it.m.title)+'</div>'
        +'<div class="ckp-dl-x">'+ckpEsc(text)+(text.length>=140?'…':'')+'</div>'
        +'<div class="ckp-dl-actions">'
          +fileBtn
          +'<button type="button" class="ckp-dl-lek" onclick="ckpGo(\'module/'+it.i+'\')">Lektion öffnen →</button>'
        +'</div>'
        +'</div>';
    }).join('');
    return '<div class="ckp-dl-group"><div class="ckp-dl-title">'+ckpEsc(kat)+' <span class="ckp-dl-count">'+byKat[kat].length+'</span></div>'
      +'<div class="ckp-dl-grid">'+cards+'</div></div>';
  }).join('');
  body.innerHTML =
    '<h2 class="ckp-sec-h">Downloads &amp; Hilfsmittel</h2>'
    +'<p class="ckp-sec-sub">Word-Vorlagen (.docx) zum Bearbeiten und Ausdrucken — Teststand aus dem Neutral-Ordner. Zusätzlich: Lektion mit Erklärung öffnen.</p>'
    +'<h3 style="font-size:15px;margin:18px 0 6px">Grafische Darstellungen im Lehrgang</h3>'
    +'<p class="ckp-sec-sub" style="margin-top:0">In den Lektionen findest du Donuts, Balken, Heatmaps und Prozessketten — hier die Überblickstypen:</p>'
    +gallery
    +(groups || '<p class="ckp-kpi-hint">Keine Vorlagen gefunden.</p>');
}
`;

html = html.slice(0, oldFnStart) + snip + html.slice(end);

// Insert CKP_WZ_FILE map before CKP_WZ_ORDER
const fileMap = 'var CKP_WZ_FILE=' + JSON.stringify(FILE_BY_ID) + ';\n';
if (!html.includes('var CKP_WZ_FILE=')) {
  html = html.replace('var CKP_WZ_ORDER=', fileMap + 'var CKP_WZ_ORDER=');
}

fs.writeFileSync(APP, html);
console.log('Updated app.html');

// README for vorlagen
fs.writeFileSync(
  path.join(__dirname, 'public', 'downloads', 'vorlagen', 'LIESMICH.txt'),
  'VBV Testvorlagen (Neutral)\n' +
    'Quelle: G:\\...\\VBV App\\Downloads\\Neutral\\*.docx\n' +
    'Format: Word .docx — bearbeitbar und ausdruckbar.\n' +
    'Stand: Testversion für die Akademie-App.\n'
);
console.log('Done');
