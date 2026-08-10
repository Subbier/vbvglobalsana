const fs = require('fs');
const APP = 'C:/Users/sr/vbv-dev/protected/app.html';
let html = fs.readFileSync(APP, 'utf8');

function extract(name) {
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
  return { arr: eval(html.slice(bracket, end)), end: html[end] === ';' ? end + 1 : end, start };
}

function replace(name, arr) {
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
  html = html.slice(0, start) + 'const ' + name + '=' + JSON.stringify(arr) + ';' + html.slice(after);
}

function words(h) {
  return (h || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
}

function splitHtml(mod) {
  const h = mod.html;
  const parts = h.split(/(?=<h3>)/);
  const wflip = (h.match(/<div class="wflip"[\s\S]*?<\/div>/) || [''])[0];
  const merke = '<blockquote>Merke: Formulierungen und Zusatzdeckungen können je nach AVB abweichen – immer unternehmensspezifisch prüfen.</blockquote>';

  if (parts.length >= 3) {
    const mid = Math.ceil(parts.length / 2);
    const base = mod.title.replace(/\s*\(Fortsetzung\)\s*$/, '').replace(/\s*–\s*Teil\s*\d+\s*$/, '');
    return [
      {
        ...mod,
        title: base + ' – Teil 1',
        html: parts.slice(0, mid).join('') + (h.includes('wflip') ? '' : wflip) + (h.includes('Merke:') ? '' : merke)
      },
      {
        ...mod,
        id: mod.id + '_teil2',
        title: base + ' – Teil 2',
        html: '<h1>' + base.replace(/</g, '') + ' – Teil 2</h1>' + parts.slice(mid).join('').replace(/<h1>[\s\S]*?<\/h1>/, '')
      }
    ];
  }

  const blocks = [...h.matchAll(/<(?:p|blockquote|table|ul|div)[\s\S]*?<\/(?:p|blockquote|table|ul|div)>/g)].map((m) => m[0]);
  if (blocks.length < 4) return [mod];
  const mid = Math.ceil(blocks.length / 2);
  const h1 = (h.match(/<h1>[^<]+<\/h1>/) || ['<h1>' + mod.title + '</h1>'])[0];
  const base = mod.title.replace(/\s*\(Fortsetzung\)\s*$/, '');
  return [
    {
      ...mod,
      title: base + ' – Teil 1',
      html: h1 + blocks.slice(0, mid).filter((b) => !b.includes('wflip')).join('') + wflip + merke
    },
    {
      ...mod,
      id: mod.id + '_teil2',
      title: base + ' – Teil 2',
      html: h1.replace('</h1>', ' – Teil 2</h1>').replace(/ – Teil 1/, '') + blocks.slice(mid).filter((b) => !b.includes('wflip')).join('') + wflip + merke
    }
  ];
}

const MODULES = extract('MODULES').arr;
const THEMES = extract('THEMES').arr;
const kz = MODULES.filter((m) => m.fach === 'krankenzusatz');
const mid = [];
let splits = 0;
for (const m of MODULES) {
  if (m.fach !== 'nichtleben' && m.fach !== 'leben') continue;
  if (words(m.html) > 1050) {
    const s = splitHtml(m);
    if (s.length > 1) {
      splits++;
      console.log('split', words(m.html), '->', s.map((x) => words(x.html)), m.title);
    }
    mid.push(...s);
  } else mid.push(m);
}
const nlNew = mid.filter((m) => m.fach === 'nichtleben');
const lvNew = mid.filter((m) => m.fach === 'leben');
const gesundheit = MODULES.filter((m) => m.fach === 'allfinanz' && m.bereich === 'gesundheit');

const mirror = (src) => ({
  id: src.id.replace(/^vbv_(nichtleben|leben)_/, 'vbv_allfinanz_'),
  title: src.title,
  bereich: src.bereich,
  fach: 'allfinanz',
  thema: src.thema,
  html: src.html
});
const afNew = [];
for (const a of ['fahrzeug', 'haushalt', 'rechtsstreitigkeiten', 'reisen', 'wohneigentum', 'selbststaendigkeit', 'kmu']) {
  for (const m of nlNew.filter((x) => x.bereich === a)) afNew.push(mirror(m));
}
for (const a of ['einkommenssicherung', 'pensionierung', 'erben_vererben', 'sparen', 'selbststaendigkeit', 'kmu']) {
  for (const m of lvNew.filter((x) => x.bereich === a)) {
    if ((a === 'selbststaendigkeit' || a === 'kmu') && afNew.some((x) => x.title === m.title && x.bereich === a)) continue;
    afNew.push(mirror(m));
  }
}
afNew.push(...gesundheit);

const out = [...kz, ...nlNew, ...lvNew, ...afNew];

function idxs(fach, bereich) {
  const a = [];
  out.forEach((m, i) => { if (m.fach === fach && m.bereich === bereich) a.push(i); });
  return a;
}
const newThemes = THEMES.map((t) => (t.fach === 'krankenzusatz' ? t : { ...t, idx: idxs(t.fach, t.bereich) }));
replace('MODULES', out);
replace('THEMES', newThemes);
fs.writeFileSync(APP, html);
console.log('modules', out.length, 'splits', splits);
const long = out.filter((m) => ['leben', 'nichtleben'].includes(m.fach) && words(m.html) > 1100);
console.log('remaining long', long.length);
long.forEach((m) => console.log(words(m.html), m.title));
const fz = newThemes.find((t) => t.fach === 'nichtleben' && t.bereich === 'fahrzeug');
const af = newThemes.find((t) => t.fach === 'allfinanz' && t.bereich === 'fahrzeug');
console.log('NL fahrzeug', fz.idx.length, 'AF', af.idx.length);
console.log('AF sync', out[fz.idx[0]].html === out[af.idx[0]].html);
const kz0 = newThemes.find((t) => t.fach === 'krankenzusatz');
console.log('KZ ok', out[kz0.idx[0]].fach === 'krankenzusatz', out[kz0.idx[0]].title);
