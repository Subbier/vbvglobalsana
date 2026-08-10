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
  return eval(html.slice(bracket, end));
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

const words = (h) => (h || '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

const MODULES = extract('MODULES');
const THEMES = extract('THEMES');
const out = [];

for (const m of MODULES) {
  if (['leben', 'nichtleben'].includes(m.fach) && words(m.html) > 1100) {
    const blocks = [...m.html.matchAll(/<(?:p|blockquote|table|ul)[\s\S]*?<\/(?:p|blockquote|table|ul)>/g)].map((x) => x[0]);
    const wflip = (m.html.match(/<div class="wflip"[\s\S]*?<\/div>/) || [''])[0];
    const h1 = (m.html.match(/<h1>[^<]+<\/h1>/) || ['<h1>' + m.title + '</h1>'])[0];
    const mid = Math.ceil(blocks.length / 2);
    if (blocks.length >= 4) {
      const base = m.title.replace(/ – Teil \d+$/, '').replace(/ \(Fortsetzung\)$/, '');
      out.push({
        ...m,
        title: base + ' – Teil 1',
        html: h1 + blocks.slice(0, mid).join('') + wflip + '<blockquote>Merke: AVB deines Unternehmens gegenprüfen.</blockquote>'
      });
      out.push({
        ...m,
        id: m.id + '_x2',
        title: base + ' – Teil 2',
        html: h1.replace('</h1>', ' – Teil 2</h1>').replace(' – Teil 1', '') + blocks.slice(mid).join('') + wflip + '<blockquote>Merke: AVB deines Unternehmens gegenprüfen.</blockquote>'
      });
      console.log('forced', m.title, blocks.length, words(m.html));
      continue;
    }
  }
  if (m.fach !== 'allfinanz') out.push(m);
}

const kz = out.filter((m) => m.fach === 'krankenzusatz');
const nl = out.filter((m) => m.fach === 'nichtleben');
const lv = out.filter((m) => m.fach === 'leben');
const ges = MODULES.filter((m) => m.fach === 'allfinanz' && m.bereich === 'gesundheit');
const mirror = (s) => ({
  id: s.id.replace(/^vbv_(nichtleben|leben)_/, 'vbv_allfinanz_'),
  title: s.title,
  bereich: s.bereich,
  fach: 'allfinanz',
  thema: s.thema,
  html: s.html
});
const af = [];
for (const a of ['fahrzeug', 'haushalt', 'rechtsstreitigkeiten', 'reisen', 'wohneigentum', 'selbststaendigkeit', 'kmu']) {
  for (const m of nl.filter((x) => x.bereich === a)) af.push(mirror(m));
}
for (const a of ['einkommenssicherung', 'pensionierung', 'erben_vererben', 'sparen', 'selbststaendigkeit', 'kmu']) {
  for (const m of lv.filter((x) => x.bereich === a)) {
    if ((a === 'selbststaendigkeit' || a === 'kmu') && af.some((x) => x.title === m.title && x.bereich === a)) continue;
    af.push(mirror(m));
  }
}
af.push(...ges);
const final = [...kz, ...nl, ...lv, ...af];
const idxs = (f, b) => {
  const a = [];
  final.forEach((m, i) => { if (m.fach === f && m.bereich === b) a.push(i); });
  return a;
};
const newThemes = THEMES.map((t) => (t.fach === 'krankenzusatz' ? t : { ...t, idx: idxs(t.fach, t.bereich) }));
replace('MODULES', final);
replace('THEMES', newThemes);
fs.writeFileSync(APP, html);
console.log('done', final.length);
console.log('long', final.filter((m) => ['leben', 'nichtleben'].includes(m.fach) && words(m.html) > 1100).map((m) => words(m.html) + ' ' + m.title));
const fz = newThemes.find((t) => t.fach === 'nichtleben' && t.bereich === 'fahrzeug');
console.log('fahrzeug', fz.idx.length, fz.idx.map((i) => final[i].title).join(' | '));
