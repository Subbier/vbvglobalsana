/**
 * Unified AgenticIT «Carbon & Signal» three-pillars viz:
 * 1 / 2 / 3 — each column lists what is inside.
 * Replaces any existing Drei-Säulen / AHV-overview vizboxes.
 */
const fs = require('fs');
const path = require('path');
const APP = path.join(__dirname, 'protected', 'app.html');

const PILLARS_CSS = `
/* ---------- Drei Säulen (Carbon & Signal) ---------- */
.vizpillars{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:10px;
  margin:4px 0 2px;
}
.vizpillar{
  border:1px solid var(--viz-line);
  border-radius:8px;
  background:#fff;
  overflow:hidden;
  min-width:0;
}
.vizpillar-h{
  background:var(--viz-carbon);
  color:#fff;
  padding:12px 12px 11px;
  display:flex;
  flex-direction:column;
  gap:3px;
}
.vizpillar-n{
  font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:11px;
  font-weight:700;
  letter-spacing:.06em;
  text-transform:uppercase;
  color:var(--viz-signal);
}
.vizpillar-t{
  font-size:15px;
  font-weight:800;
  line-height:1.25;
  color:#fff;
}
.vizpillar-s{
  font-size:12px;
  color:rgba(255,255,255,.62);
  line-height:1.35;
}
.vizpillar-b{padding:12px}
.vizpillar-b ul{
  list-style:none;
  margin:0;
  padding:0;
  display:flex;
  flex-direction:column;
  gap:8px;
}
.vizpillar-b li{
  display:flex;
  gap:8px;
  align-items:flex-start;
  font-size:13px;
  line-height:1.35;
  color:var(--viz-ink);
}
.vizpillar-b li::before{
  content:"";
  width:6px;height:6px;border-radius:99px;
  background:var(--viz-emerald);
  margin-top:6px;
  flex:0 0 auto;
}
.vizpillar-tag{
  display:inline-block;
  margin-top:10px;
  font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace;
  font-size:10.5px;
  font-weight:700;
  letter-spacing:.04em;
  text-transform:uppercase;
  color:var(--viz-emerald);
  background:#E3F5EA;
  border:1px solid #C6E9D4;
  border-radius:5px;
  padding:3px 7px;
}
@media (max-width:720px){
  .vizpillars{grid-template-columns:1fr}
}
`;

const PILLARS_HTML = `<div class="vizbox vizbox-pillars">
<span class="vizkicker">Drei-Säulen-System</span>
<div class="vizpillars" role="img" aria-label="Die drei Säulen der Vorsorge und was darin enthalten ist">
  <article class="vizpillar">
    <div class="vizpillar-h">
      <span class="vizpillar-n">Säule 1</span>
      <span class="vizpillar-t">Staatliche Vorsorge</span>
      <span class="vizpillar-s">Existenzsicherung für die ganze Bevölkerung</span>
    </div>
    <div class="vizpillar-b">
      <ul>
        <li><b>AHV</b> — Alters- und Hinterlassenenversicherung</li>
        <li><b>IV</b> — Invalidenversicherung</li>
        <li><b>EO / MSE</b> — Erwerbsersatz (u. a. Mutterschaft)</li>
        <li>ergänzend oft mit <b>EL</b> (Ergänzungsleistungen)</li>
      </ul>
      <span class="vizpillar-tag">Obligatorisch · Umlageverfahren</span>
    </div>
  </article>
  <article class="vizpillar">
    <div class="vizpillar-h">
      <span class="vizpillar-n">Säule 2</span>
      <span class="vizpillar-t">Berufliche Vorsorge</span>
      <span class="vizpillar-s">Fortsetzung des Lebensstandards im Erwerbsleben</span>
    </div>
    <div class="vizpillar-b">
      <ul>
        <li><b>BVG</b> — berufliche Vorsorge (Alter, Tod, Invalidität)</li>
        <li><b>UVG</b> — gesetzliche Unfallversicherung</li>
        <li>Obligatorium und Überobligatorium</li>
        <li>Kapitaldeckung über die Pensionskasse</li>
      </ul>
      <span class="vizpillar-tag">Obligatorisch für Arbeitnehmende</span>
    </div>
  </article>
  <article class="vizpillar">
    <div class="vizpillar-h">
      <span class="vizpillar-n">Säule 3</span>
      <span class="vizpillar-t">Private Vorsorge</span>
      <span class="vizpillar-s">Individuelle Ergänzung und Lückenschluss</span>
    </div>
    <div class="vizpillar-b">
      <ul>
        <li><b>3a</b> — gebundene Selbstvorsorge (Steuerprivileg)</li>
        <li><b>3b</b> — freie Selbstvorsorge (flexibel)</li>
        <li>Banklösungen, Versicherungen, Kapitalisationsgeschäfte</li>
        <li>Freiwillig — Bedarf und Ziele entscheiden</li>
      </ul>
      <span class="vizpillar-tag">Freiwillig · 3a gebunden / 3b frei</span>
    </div>
  </article>
</div>
<p class="vizcap"><strong>Die drei Säulen:</strong> In jeder Säule steht, was dazugehört — staatlich (1), beruflich (2), privat (3a/3b). Sie greifen ineinander und sichern Alter, Tod und Invalidität ab.</p>
</div>`;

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
function replaceArr(html, name, arr) {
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

function wantsPillars(m) {
  if (!['leben', 'allfinanz'].includes(m.fach)) return false;
  const t = ((m.thema || '') + ' ' + (m.title || '')).toLowerCase();
  const html = m.html || '';
  if (/ahv|1\.\s*säule|drei.?säulen|einkommenssicherung|säule 3|3a|3b|bvg|pensionierung|sparen/i.test(t)) {
    // Prefer overview / comparison lessons, not every tiny stub
    if (/ahv und iv|1\.\s*säule|überblick|unterschied|3a und 3b|zusammenfassung|drei/i.test(t)) return true;
    if (html.includes('Drei-Säulen') || html.includes('Drei Säulen') || html.includes('vizpillars')) return true;
    if (/ahv und iv im überblick/i.test(m.thema || '')) return true;
    if (/unterschiede der säulen 3a und 3b/i.test(m.thema || m.title || '')) return true;
    if (/berufliche vorsorge \(bvg/i.test(m.thema || '')) return true;
  }
  return false;
}

function stripOldPillarViz(html) {
  // Remove vizboxes that are our old three-pillar chains / "Drei-Säulen" kickers
  return (html || '').replace(
    /<div class="vizbox[^"]*">\s*<span class="vizkicker">[^<]*(Drei-Säulen|Drei Säulen|Säulen)[^<]*<\/span>[\s\S]*?<\/div>/gi,
    ''
  );
}

function injectAfterH1(html, block) {
  const m = (html || '').match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return block + (html || '');
  return html.slice(0, m.index + m[0].length) + block + html.slice(m.index + m[0].length);
}

let html = fs.readFileSync(APP, 'utf8');

// CSS once
if (!html.includes('.vizpillars{')) {
  html = html.replace(
    '/* ---------- Prozesskette ---------- */',
    PILLARS_CSS + '\n/* ---------- Prozesskette ---------- */'
  );
}

const MODULES = extract(html, 'MODULES');
let n = 0;
MODULES.forEach((m) => {
  if (!wantsPillars(m)) return;
  let h = stripOldPillarViz(m.html || '');
  // also remove generic processChain pillars if kicker was "Aus dem Text: Drei-Säulen-System"
  h = h.replace(
    /<div class="vizbox">\s*<span class="vizkicker">Aus dem Text: Drei-Säulen-System<\/span>[\s\S]*?<\/div>/gi,
    ''
  );
  if (h.includes('vizpillars')) {
    // replace existing new component with latest
    h = h.replace(/<div class="vizbox vizbox-pillars">[\s\S]*?<\/div>\s*(?=<p|<h|<blockquote|<table|<ul|<div class="wflip"|$)/i, '');
    // safer: strip any vizbox-pillars block including nested
    h = h.replace(/<div class="vizbox vizbox-pillars">[\s\S]*?<p class="vizcap">[\s\S]*?<\/p>\s*<\/div>/gi, '');
  }
  m.html = injectAfterH1(h, PILLARS_HTML);
  n++;
});

html = replaceArr(html, 'MODULES', MODULES);
fs.writeFileSync(APP, html);
console.log('Pillars viz applied to', n, 'modules');
