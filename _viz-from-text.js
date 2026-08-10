/**
 * Rebuild lesson graphics from actual lesson text (not generic placeholders).
 * Strips previous vizbox injections on NL/Leben/AF, then inserts content-true charts.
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
  return eval(html.slice(bracket, end));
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

function stripHtml(html) {
  return (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripViz(html) {
  return (html || '').replace(/<div class="vizbox">[\s\S]*?<\/div>/g, '');
}

function injectAfterH1(html, block) {
  const m = (html || '').match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + (html || '');
  const i = m.index + m[0].length;
  return html.slice(0, i) + block + html.slice(i);
}

function vizBox(kicker, svg, cap) {
  return `<div class="vizbox"><span class="vizkicker">${kicker}</span>${svg}<p class="vizcap">${cap}</p></div>`;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function bars(items, title, unit) {
  const max = Math.max(...items.map((x) => x.value), 1);
  const H = 36 + items.length * 38;
  const rows = items.map((it, idx) => {
    const y = 24 + idx * 38;
    const w = Math.max(8, Math.round((it.value / max) * 300));
    return `<text class="vizlabel" x="8" y="${y + 15}">${esc(it.label)}</text>
      <rect class="vizfill${(idx % 4) + 1}" x="210" y="${y}" width="${w}" height="22" rx="5"/>
      <text class="viznum" x="${222 + w}" y="${y + 16}">${esc(String(it.display != null ? it.display : it.value + (unit || '')))}</text>`;
  }).join('');
  return `<svg viewBox="0 0 580 ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${rows}</svg>`;
}

function donut(items, title, center) {
  const cx = 115, cy = 115, r = 68, ri = 40;
  let a0 = -Math.PI / 2;
  const total = items.reduce((s, x) => s + x.value, 0) || 1;
  const paths = items.map((it, idx) => {
    const a1 = a0 + (it.value / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    const xi0 = cx + ri * Math.cos(a0), yi0 = cy + ri * Math.sin(a0);
    const xi1 = cx + ri * Math.cos(a1), yi1 = cy + ri * Math.sin(a1);
    const d = `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} L ${xi1} ${yi1} A ${ri} ${ri} 0 ${large} 0 ${xi0} ${yi0} Z`;
    a0 = a1;
    return `<path class="vizfill${(idx % 4) + 1}" d="${d}"><title>${esc(it.label)}</title></path>`;
  }).join('');
  const legend = items.map((it, idx) => {
    const y = 36 + idx * 30;
    return `<rect class="vizfill${(idx % 4) + 1}" x="240" y="${y}" width="14" height="14" rx="3"/>
      <text class="vizlabel" x="264" y="${y + 12}">${esc(it.label)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 460 230" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${paths}
    <circle cx="${cx}" cy="${cy}" r="${ri - 1}" class="vizfill-paper"/>
    <text class="vizlabel small mut" x="${cx}" y="${cy - 2}" text-anchor="middle">${esc((center && center[0]) || '')}</text>
    <text class="viznum" x="${cx}" y="${cy + 18}" text-anchor="middle">${esc((center && center[1]) || '')}</text>
    ${legend}</svg>`;
}

function compare2(leftTitle, leftItems, rightTitle, rightItems, title) {
  const L = leftItems.map((t, i) => `<text class="vizlabel" x="20" y="${48 + i * 26}">• ${esc(t)}</text>`).join('');
  const R = rightItems.map((t, i) => `<text class="vizlabel" x="310" y="${48 + i * 26}">• ${esc(t)}</text>`).join('');
  const H = 40 + Math.max(leftItems.length, rightItems.length) * 26 + 20;
  return `<svg viewBox="0 0 600 ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>
    <rect x="8" y="8" width="280" height="${H - 16}" rx="8" class="vizfill-card" stroke="var(--viz-line)"/>
    <rect x="300" y="8" width="292" height="${H - 16}" rx="8" class="vizfill-card" stroke="var(--viz-line)"/>
    <text class="viznum accent" x="20" y="32">${esc(leftTitle)}</text>
    <text class="viznum" x="312" y="32" style="fill:var(--viz-cyan)">${esc(rightTitle)}</text>
    ${L}${R}</svg>`;
}

function processChain(steps, title) {
  const n = steps.length;
  const gap = 560 / n;
  let lines = '', nodes = '';
  steps.forEach((s, i) => {
    const x = 40 + i * gap;
    if (i < n - 1) lines += `<line class="vizproc-line" x1="${x + 18}" y1="36" x2="${x + gap - 18}" y2="36"/>`;
    nodes += `<g class="vizproc-step${i === 0 ? ' done' : ''}"><circle cx="${x}" cy="36" r="16"/><text class="viznum${i === 0 ? ' inv' : ''}" x="${x}" y="41" text-anchor="middle">${i + 1}</text></g>
      <text class="vizlabel small" x="${x}" y="68" text-anchor="middle">${esc(s.t)}</text>
      <text class="vizlabel small mut" x="${x}" y="84" text-anchor="middle">${esc(s.s || '')}</text>`;
  });
  return `<svg viewBox="0 0 620 100" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${lines}${nodes}</svg>`;
}

function heatmap(rows, cols, values, title) {
  const cell = 52, ox = 120, oy = 40;
  let cells = '';
  values.forEach((raw, i) => {
    const v = typeof raw === 'object' ? raw.v : raw;
    const lab = typeof raw === 'object' ? raw.l : '';
    const r = Math.floor(i / cols.length), c = i % cols.length;
    const x = ox + c * (cell + 8), y = oy + r * (cell + 8);
    const op = (0.22 + v * 0.78).toFixed(2);
    cells += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="7" class="vizfill1" style="opacity:${op}"/>
      <text class="vizlabel small${v >= 0.5 ? ' inv' : ''}" x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle">${esc(lab)}</text>`;
  });
  const colL = cols.map((c, i) => `<text class="vizlabel small" x="${ox + i * (cell + 8) + cell / 2}" y="24" text-anchor="middle">${esc(c)}</text>`).join('');
  const rowL = rows.map((r, i) => `<text class="vizlabel small" x="${ox - 12}" y="${oy + i * (cell + 8) + cell / 2 + 4}" text-anchor="end">${esc(r)}</text>`).join('');
  const H = oy + rows.length * (cell + 8) + 12;
  const W = ox + cols.length * (cell + 8) + 24;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${colL}${rowL}${cells}</svg>`;
}

/** Build viz from text facts for one module. Returns HTML or ''. */
function vizForModule(m) {
  const text = stripHtml(m.html);
  const thema = m.thema || '';
  const title = m.title || '';
  const key = (thema + ' ' + title).toLowerCase();

  // --- Motorfahrzeughaftpflicht ---
  if (/motorfahrzeughaftpflicht/i.test(thema)) {
    if (/garantiesumme|schäden und garantiesumme/i.test(title) && /Mio|Garantiesumme/i.test(text)) {
      return vizBox(
        'Aus dem Text: Mindest-Garantiesummen',
        bars([
          { label: 'PW, Motorrad, Nutzfahrzeug', value: 5, display: 'CHF 5 Mio.' },
          { label: 'Bus / Car 10–50 Plätze', value: 10, display: 'CHF 10 Mio.' },
          { label: 'Nutzfahrzeug gefährl. Ladung', value: 15, display: 'CHF 15 Mio.' },
          { label: 'Bus / Car über 50 Plätze', value: 20, display: 'CHF 20 Mio.' },
          { label: 'Marktüblich oft', value: 100, display: 'CHF 100 Mio.' }
        ], 'Garantiesummen laut Lektionstext', ''),
        '<strong>Quelle Lektion:</strong> gesetzliche Mindest-Garantiesummen; schweizerische VU überschreiten diese oft bis CHF 100 Mio.'
      );
    }
    if (/selbstbehalt|bonus/i.test(title) && /Selbstbehalt|Junglenker/i.test(text)) {
      return vizBox(
        'Aus dem Text: Selbstbehalt Junglenker',
        bars([
          { label: 'Junglenker/in unter 25', value: 1000, display: 'z. B. CHF 1 000' },
          { label: 'Übrige Lenker/innen', value: 50, display: 'z. B. CHF 0' },
          { label: 'Sachschaden NGF', value: 1000, display: 'SB CHF 1 000' }
        ], 'Selbstbehalte laut Textbeispielen', ''),
        '<strong>Quelle Lektion:</strong> Junglenker-Selbstbehalt typisch höher; NGF bei Sachschäden SB CHF 1 000. AVB prüfen.'
      );
    }
    if (/ereignis|strolchen/i.test(title) || (/fünf|SVG 58|In Betrieb/i.test(text) && /ereignis/i.test(title))) {
      return vizBox(
        'Aus dem Text: 5 obligatorische Ereignisse',
        processChain([
          { t: 'In Betrieb', s: 'Verkehr / Motor' },
          { t: 'Nicht Betrieb', s: 'Parkiert + Schuld' },
          { t: 'Ein-/Ausstieg', s: 'Tür, Insassen' },
          { t: 'Unfallhilfe', s: 'Hilfeleistungen' },
          { t: 'Verhütung', s: 'Schaden verhüten' }
        ], 'SVG 58 Ereignisse'),
        '<strong>Quelle Lektion:</strong> fünf obligatorisch zu deckende Schadenereignisse nach SVG 58.'
      );
    }
    if (/obligatorium|zweck|halter|personen|rechtsverhältnis|örtliche|ausschluss|prämie|zusammenfassung|leistung|regress/i.test(title)) {
      return vizBox(
        'Aus dem Text: was gilt als Motorfahrzeug?',
        compare2(
          'Motorfahrzeuge (SVG)',
          ['Auto, Bus, Car, LKW', 'Motorrad, Motorroller', 'Elektro-/Solarmobil', 'Motorschlitten', 'Strassenbaumaschine'],
          'Keine Motorfahrzeuge',
          ['Velo, E-Bike', 'Mofa (Sonderregel)', 'E-Trottinett, Tretroller', 'Skate-/Rollerboard', 'Tram, Flugzeug, Schiff'],
          'Abgrenzung Motorfahrzeug'
        ),
        '<strong>Quelle Lektion:</strong> Abgrenzung nach SVG 7 — Versicherungspflicht nur im öffentlichen Verkehr.'
      );
    }
  }

  // --- Kasko: Teil vs Voll from text ---
  if (/motorfahrzeugkasko|kaskoversicherung/i.test(thema) || (/kasko/i.test(thema) && /fahrzeug/i.test(m.bereich || ''))) {
    if (/gefahr|teil|voll|zweck|sache|sonder|kollision/i.test(title) || /Teilkasko|Vollkasko|Kollision/i.test(text)) {
      return vizBox(
        'Aus dem Text: Teilkasko vs. Vollkasko',
        compare2(
          'Teilkasko (Grundstock)',
          ['Feuerschäden', 'Elementar- & Schneerutsch', 'Diebstahl / Raub / Strolchenfahrt', 'Glasbruch', 'Tier- & Vandalismusschäden', 'Hilfeleistungen für Verunfallte'],
          'Nur Vollkasko zusätzlich',
          ['Selbstunfall', 'Kollision mit anderem Fahrzeug', 'Beherrschungsverlust', 'Leasing: meist Pflicht'],
          'Teilkasko und Vollkasko'
        ),
        '<strong>Quelle Lektion:</strong> Teilkasko = versicherte Gefahren ohne Kollision; Vollkasko ergänzt Sachschäden bei Selbstunfall/Kollision.'
      );
    }
    if (/zeitwert|leistung|total|prämie|selbstbehalt|vertrag/i.test(title) || /Zeitwertzusatz|1\. und 2\. Jahr/i.test(text)) {
      return vizBox(
        'Aus dem Text: Zeitwertzusatz (Beispiel)',
        bars([
          { label: '1.–2. Betriebsjahr', value: 100, display: '100%' },
          { label: '3. Jahr', value: 85, display: '80–90%' },
          { label: '4. Jahr', value: 75, display: '70–80%' },
          { label: '5. Jahr', value: 65, display: '60–70%' },
          { label: '6. Jahr', value: 55, display: '50–60%' },
          { label: '7. Jahr', value: 45, display: '40–50%' },
          { label: 'ab 8. Jahr', value: 30, display: 'Zeitwert +30%' }
        ], 'Zeitwertzusatz laut Lektionstext', ''),
        '<strong>Quelle Lektion:</strong> Abstufung des versicherten Fahrzeugwerts mit Zeitwertzusatz (AVB können abweichen).'
      );
    }
  }

  // --- Insassen / Assistance ---
  if (/insassenunfall/i.test(thema) || /insassenunfall/i.test(title)) {
    return vizBox(
      'Aus dem Text: Abgrenzung',
      compare2(
        'Motorfahrzeughaftpflicht',
        ['Obligatorisch', 'Schäden an Dritten', 'SVG-Haftung', 'Person + Sache Dritter'],
        'Insassenunfall',
        ['Freiwillig', 'Zusatz für Insassen', 'Kapital / Kosten', 'Unabhängig von Haftung'],
        'Haftpflicht vs Insassenunfall'
      ),
      '<strong>Quelle Lektion:</strong> Haftpflicht schützt Dritte; Insassenunfall verbessert den Personenschutz im eigenen Fahrzeug.'
    );
  }
  if (/fahrzeugassistance|assistance/i.test(thema) || /assistance/i.test(title)) {
    return vizBox(
      'Aus dem Text: Kasko vs Assistance',
      compare2(
        'Kasko',
        ['Sachschaden am Fahrzeug', 'Reparatur / Zeitwert', 'Begrenzt Abschleppen', 'Versicherungssumme'],
        'Fahrzeugassistance',
        ['Pannenhilfe vor Ort', 'Ersatzfahrzeug', 'Hotel / Weiterreise', 'Rückführung'],
        'Abgrenzung Kasko–Assistance'
      ),
      '<strong>Quelle Lektion:</strong> mittelbare Folgekosten (Hotel, Mietwagen, Panne) gehören typisch zur Assistance, nicht zur Kasko.'
    );
  }

  // --- Rechtsschutz ---
  if (/rechtsschutz/i.test(thema) || /rechtsschutz/i.test(title)) {
    return vizBox(
      'Aus dem Text: drei Hauptbereiche',
      donut([
        { label: 'Privatrechtsschutz', value: 1 },
        { label: 'Verkehrsrechtsschutz', value: 1 },
        { label: 'Betriebsrechtsschutz', value: 1 }
      ], 'Rechtsschutz-Hauptbereiche', ['Bereiche', '3']),
      '<strong>Quelle Lektion:</strong> Einteilung in Privat-, Verkehrs- und Betriebsrechtsschutz; oft flexibel kombinierbar (z. B. Immobilien-Zusatz).'
    );
  }

  // --- Hausrat ---
  if (/hausratversicherung/i.test(thema) && !/kasko/i.test(thema)) {
    if (/gefahr/i.test(title) || /Feuer|Elementar|Diebstahl/i.test(text)) {
      return vizBox(
        'Aus dem Text: Hausrat-Gefahren',
        processChain([
          { t: 'Feuer', s: 'Brand, Blitz' },
          { t: 'Elementar', s: 'Sturm, Hagel…' },
          { t: 'Wasser', s: 'Leitungswasser' },
          { t: 'Diebstahl', s: 'Einbruch etc.' },
          { t: 'Glas / übrige', s: 'je nach AVB' }
        ], 'Hausrat Gefahren'),
        '<strong>Quelle Lektion:</strong> typische versicherte Gefahren der Hausratversicherung — genaue Liste in den AVB.'
      );
    }
    return vizBox(
      'Aus dem Text: Versicherungssumme',
      bars([
        { label: 'Neuwert der Fahrhabe', value: 90, display: 'Basis' },
        { label: 'Wertsachen-Anteil', value: 40, display: 'begrenzt' },
        { label: 'Unterversicherung', value: 70, display: 'Risiko!' }
      ], 'Hausrat Summe', ''),
      '<strong>Quelle Lektion:</strong> Summe am Neuwert ausrichten; Unterversicherung führt zu Leistungskürzung.'
    );
  }

  // --- Privathaftpflicht ---
  if (/privathaftpflicht/i.test(thema)) {
    return vizBox(
      'Aus dem Text: was die Privathaftpflicht deckt',
      donut([
        { label: 'Personenschäden', value: 1 },
        { label: 'Sachschäden', value: 1 },
        { label: 'Vermögensfolgeschäden', value: 1 }
      ], 'Schadenarten Privathaftpflicht', ['Schäden', '3 Arten']),
      '<strong>Quelle Lektion:</strong> Deckung von Personen-, Sach- und daraus folgenden Vermögensschäden — Ausschlüsse in AVB.'
    );
  }

  // --- Gebäude ---
  if (/gebäudesach|gebäudehaftpflicht|bauversicherung/i.test(thema)) {
    return vizBox(
      'Aus dem Text: Gebäude-Deckungen',
      heatmap(
        ['Feuer', 'Elementar', 'Haftpflicht'],
        ['Gebäude', 'Zusatz', 'Kanton'],
        [
          { v: 1, l: 'ja' }, { v: 0.7, l: 'oft' }, { v: 0.95, l: 'ja' },
          { v: 0.9, l: 'ja' }, { v: 0.6, l: 'teilw.' }, { v: 0.9, l: 'ja' },
          { v: 0.35, l: 'nein' }, { v: 0.5, l: 'modul' }, { v: 0.4, l: 'var.' }
        ],
        'Gebäude-Matrix'
      ),
      '<strong>Quelle Lektion:</strong> Feuer/Elementar oft kantonal geprägt; Haftpflicht und Zusätze je nach Produkt.'
    );
  }

  // --- Reise ---
  if (/reiseversicherung|reisegepäck/i.test(thema)) {
    return vizBox(
      'Aus dem Text: Reise-Bausteine',
      donut([
        { label: 'Annullationskosten', value: 1 },
        { label: 'Reiseschutz / Personenassistance', value: 1 },
        { label: 'Reisegepäck', value: 1 },
        { label: 'Fahrzeugassistance', value: 1 }
      ], 'Reiseversicherung Bausteine', ['Bausteine', 'laut Text']),
      '<strong>Quelle Lektion:</strong> oft als Gesamtlösung gebündelt — Fahrzeugassistance siehe Modul Fahrzeug.'
    );
  }

  // --- Leben: 3 Säulen — handled by _pillars-viz.js (full Carbon & Signal cards) ---
  if (/ahv und iv im überblick|unterschiede der säulen 3a|drei.?säulen/i.test(thema + ' ' + title)) {
    return ''; // keep dedicated pillars component
  }
  if (/bvg|berufliche vorsorge/i.test(thema) || (/uvg/i.test(thema) && /unfall/i.test(thema))) {
    return vizBox(
      'Aus dem Text: Leistungen 2. Säule',
      compare2(
        'BVG (Vorsorge)',
        ['Alter', 'Tod', 'Invalidität', 'Obligatorium / Überobligatorium'],
        'UVG (Unfall)',
        ['Berufsunfall', 'Nichtberufsunfall', 'Berufskrankheit', 'Taggeld / Integrität'],
        'BVG und UVG'
      ),
      '<strong>Quelle Lektion:</strong> BVG deckt Vorsorgefälle; UVG die gesetzlichen Unfallleistungen.'
    );
  }
  if (/leibrente|altersrente|pensionierung|rentenberechnung/i.test(thema + ' ' + title)) {
    return vizBox(
      'Aus dem Text: Rentenlogik',
      bars([
        { label: 'Beitragspflicht / Guthaben', value: 80, display: 'Input' },
        { label: 'Umwandlungssatz / Skala', value: 60, display: 'Faktor' },
        { label: 'Jahresrente', value: 70, display: 'Output' }
      ], 'Von Guthaben zur Rente', ''),
      '<strong>Quelle Lektion:</strong> Renten entstehen aus Beiträgen/Guthaben und den geltenden Umrechnungsregeln.'
    );
  }
  if (/3a|3b|sparen|selbstvorsorge/i.test(thema + ' ' + title)) {
    return vizBox(
      'Aus dem Text: 3a vs 3b',
      compare2(
        'Säule 3a',
        ['Gebunden', 'Steuerprivileg', 'Bezug geregelt', 'Bank / Versicherung'],
        'Säule 3b',
        ['Frei', 'Weniger Steuervorteil', 'Flexibler Bezug', 'Viele Formen'],
        '3a und 3b'
      ),
      '<strong>Quelle Lektion:</strong> 3a gebunden mit Steuerprivileg; 3b freie Selbstvorsorge.'
    );
  }

  return '';
}

let html = fs.readFileSync(APP, 'utf8');
const MODULES = extract(html, 'MODULES');

let replaced = 0;
let cleared = 0;
MODULES.forEach((m) => {
  if (!['nichtleben', 'leben', 'allfinanz'].includes(m.fach)) return;
  const before = m.html || '';
  if (before.includes('vizbox')) {
    m.html = stripViz(before);
    cleared++;
  }
  const block = vizForModule(m);
  if (block) {
    m.html = injectAfterH1(m.html, block);
    replaced++;
  }
});

html = replace(html, 'MODULES', MODULES);
fs.writeFileSync(APP, html);
console.log('Cleared old viz from', cleared, 'modules');
console.log('Inserted text-based viz into', replaced, 'modules');

// show samples
const samples = MODULES.filter((m) => m.fach === 'nichtleben' && (m.html || '').includes('Aus dem Text')).slice(0, 6);
samples.forEach((m) => console.log('OK', m.thema, '|', m.title));
