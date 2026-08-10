/**
 * Rebuild THEMES for leben/nichtleben/allfinanz like Krankenzusatz:
 * - label = Bereichsname (Fahrzeug, Haushalt, …)
 * - name  = Produktthema (Motorfahrzeughaftpflichtversicherung, …)
 * - several short lessons per theme
 * KZ themes stay untouched.
 */
const fs = require('fs');
const APP = 'C:/Users/sr/vbv-dev/protected/app.html';

const BEREICH_LABEL = {
  fahrzeug: 'Fahrzeug',
  haushalt: 'Haushalt',
  rechtsstreitigkeiten: 'Rechtsstreitigkeiten',
  reisen: 'Reisen',
  wohneigentum: 'Wohneigentum',
  selbststaendigkeit: 'Selbstständigkeit',
  kmu: 'KMU',
  einkommenssicherung: 'Einkommenssicherung',
  pensionierung: 'Pensionierung',
  erben_vererben: 'Erben/Vererben',
  sparen: 'Sparen',
  gesundheit: 'Gesundheit',
  grundwissen: 'Grundwissen',
  krankenzusatz: 'Krankenzusatz'
};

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

/** Theme name: only split on en-dash " – " (not ASCII hyphen inside "BVG - 2. Säule"). */
function themeNameFromTitle(title) {
  let t = (title || '').trim();
  const m = t.match(/^(.+?)\s+–\s+/); // en-dash only
  if (m) {
    return m[1].replace(/\s+–\s+Teil\s*\d+$/i, '').trim();
  }
  return t.replace(/\s*\(Fortsetzung\)\s*$/i, '').trim();
}

function buildProductThemes(MODULES, fach) {
  // Preserve module order: group consecutive same themeName within same bereich
  const themes = [];
  let cur = null;
  MODULES.forEach((m, i) => {
    if (m.fach !== fach) return;
    const name = themeNameFromTitle(m.title);
    const bereich = m.bereich;
    const label = BEREICH_LABEL[bereich] || m.thema || bereich;
    if (!cur || cur.fach !== fach || cur.bereich !== bereich || cur.name !== name) {
      cur = { name, bereich, fach, label, idx: [i] };
      themes.push(cur);
    } else {
      cur.idx.push(i);
    }
  });
  return themes;
}

let html = fs.readFileSync(APP, 'utf8');
const MODULES = extract(html, 'MODULES').arr;
const oldThemes = extract(html, 'THEMES').arr;

const kzThemes = oldThemes.filter((t) => (t.fach || 'krankenzusatz') === 'krankenzusatz');
const nlThemes = buildProductThemes(MODULES, 'nichtleben');
const lvThemes = buildProductThemes(MODULES, 'leben');
const afThemes = buildProductThemes(MODULES, 'allfinanz');
const newThemes = [...kzThemes, ...nlThemes, ...lvThemes, ...afThemes];

// Shorten lesson titles like KZ: "Produkt – Aspekt" -> "Aspekt"
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
MODULES.forEach((m) => {
  if (m.fach === 'krankenzusatz') return;
  const full = m.title || '';
  const theme = themeNameFromTitle(full);
  m.thema = theme;
  if (full.includes(' – ')) {
    let rest = full.slice(theme.length).replace(/^\s*–\s*/, '').trim();
    rest = rest.replace(/\s+–\s+Teil\s+(\d+)\s*$/i, ' (Teil $1)');
    if (rest) {
      m.title = rest;
      if (m.html && m.html.indexOf('<h1>') === 0) {
        m.html = m.html.replace(new RegExp('^<h1>' + escRe(full) + '</h1>'), '<h1>' + rest + '</h1>');
        // also if h1 still has product prefix
        m.html = m.html.replace(new RegExp('^<h1>' + escRe(theme) + '\\s*–\\s*'), '<h1>');
      }
    }
  }
});

// sanity: every non-KZ module in exactly one theme
const covered = new Set();
newThemes.forEach((t) => t.idx.forEach((i) => covered.add(i)));
const missing = [];
MODULES.forEach((m, i) => {
  if (m.fach === 'krankenzusatz') return;
  if (!covered.has(i)) missing.push(i + ' ' + m.title);
});
if (missing.length) {
  console.error('Missing modules in themes:', missing.slice(0, 20));
  process.exit(1);
}

html = replace(html, 'MODULES', MODULES);
html = replace(html, 'THEMES', newThemes);
fs.writeFileSync(APP, html);

console.log('KZ themes', kzThemes.length);
console.log('NL themes', nlThemes.length);
nlThemes.forEach((t) => console.log(' ', t.label, '|', t.name, '|', t.idx.length));
console.log('LV themes', lvThemes.length);
lvThemes.forEach((t) => console.log(' ', t.label, '|', t.name, '|', t.idx.length));
console.log('AF themes', afThemes.length);
console.log('Total THEMES', newThemes.length);

// Fahrzeug preview like KZ
console.log('\nFahrzeug (NL) wie KZ:');
nlThemes.filter((t) => t.bereich === 'fahrzeug').forEach((t, n) => {
  console.log('  ' + (n + 1) + '. ' + t.name + ' (' + t.idx.length + ' Lektionen)');
  t.idx.forEach((i) => console.log('      -', MODULES[i].title));
});
