/**
 * Poliert importierte Lektionen 0..N:
 * - SVG viewBox/height mismatch
 * - callout → merke
 * - doppelte vizbox entfernen
 * - Reader-CSS gegen Abschneiden
 * - Import-Skript: kein Doppel-Wrap
 *
 *   node tools/polish-imported-lessons.js
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "protected", "app.html");
const IMPORT = path.join(ROOT, "tools", "import-chatgpt-lessons.js");

function loadModules(html) {
  const a = html.indexOf("const MODULES=");
  if (a < 0) throw new Error("const MODULES= nicht gefunden — Abbruch (keine stille Fehl-Parse)");
  const i = html.indexOf("[", a);
  if (i < 0) throw new Error("MODULES-Array nicht gefunden");
  let depth = 0, end = -1;
  for (let k = i; k < html.length; k++) {
    if (html[k] === "[") depth++;
    else if (html[k] === "]") {
      depth--;
      if (!depth) { end = k; break; }
    }
  }
  if (end < 0) throw new Error("MODULES-Array Ende nicht gefunden");
  return { mods: JSON.parse(html.slice(i, end + 1)), start: i, end };
}

function polishHtml(html) {
  let h = String(html || "");
  let changes = 0;

  // SVG: bg height 480 bei viewBox 420 → 420
  const h1 = h.replace(
    /(viewBox=["']0 0 (\d+) 420["'][\s\S]{0,400}?<rect[^>]*class=["']bg["'][^>]*height=["'])480(["'])/gi,
    "$1420$3"
  );
  if (h1 !== h) { h = h1; changes++; }

  // Alternativ: viewBox Höhe auf 480 anheben wenn bg 480
  const h2 = h.replace(
    /viewBox=["']0 0 (720) 420["']/gi,
    (m, w, offset, str) => {
      const slice = str.slice(offset, offset + 800);
      if (/height=["']480["']/.test(slice)) return `viewBox="0 0 ${w} 480"`;
      return m;
    }
  );
  if (h2 !== h) { h = h2; changes++; }

  // Callouts
  const h3 = h
    .replace(/<blockquote class="callout">/gi, '<blockquote class="callout merke">')
    .replace(/<blockquote class="callout merke merke">/gi, '<blockquote class="callout merke">');
  if (h3 !== h) { h = h3; changes++; }

  // Pro Figure: wenn zwei verschachtelte vizbox → innere behalten
  h = h.replace(/<figure([^>]*)>([\s\S]*?)<\/figure>/gi, (full, attrs, inner) => {
    let inn = inner;
    if (/<div class="vizbox">[\s\S]*<div class="vizbox">/i.test(inn)) {
      inn = inn.replace(
        /<div class="vizbox">(\s*(?:<span class="vizkicker">[\s\S]*?<\/span>\s*)?)<div class="vizbox">([\s\S]*?)<\/div>(\s*(?:<figcaption>[\s\S]*?<\/figcaption>)?\s*)<\/div>/i,
        '<div class="vizbox">$1$2</div>$3'
      );
      changes++;
    }
    // figcaption nach vizbox ziehen wenn innerhalb falsch
    return `<figure${attrs}>${inn}</figure>`;
  });

  // Font sizes in SVG styles slightly smaller for mobile
  const h4 = h
    .replace(/\.t\{font-size:24px/g, ".t{font-size:20px")
    .replace(/\.h\{font-size:17px/g, ".h{font-size:15px");
  if (h4 !== h) { h = h4; changes++; }

  return { html: h, changes };
}

function ensureReaderCss(appHtml) {
  if (appHtml.includes("Reader: kein Abschneiden")) return { html: appHtml, added: false };
  const css = `
/* —— Reader: kein Abschneiden + eine Visual-Karte —— */
.reader{overflow:visible!important;max-width:100%!important;word-wrap:break-word;overflow-wrap:anywhere}
.reader .twrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:14px 0;border-radius:14px;max-width:100%}
.reader table{width:100%!important;min-width:0!important;table-layout:auto}
.reader .twrap table{min-width:0!important}
.reader th,.reader td{white-space:normal!important;word-break:break-word;overflow-wrap:anywhere;vertical-align:top}
.reader .callout,.reader blockquote.callout{
  overflow:visible!important;white-space:normal!important;
  padding:14px 16px 14px 54px!important;max-width:100%;
}
.reader figure.viz{
  margin:16px 0!important;padding:0!important;border:0!important;
  background:transparent!important;box-shadow:none!important;
}
.reader figure.viz .vizbox{
  margin:0!important;padding:14px!important;
  border-radius:18px!important;box-shadow:var(--shadow-sm)!important;
  background:var(--card)!important;
}
.reader figure.viz figcaption{
  margin:8px 4px 0;font-size:13px;color:var(--muted);line-height:1.45;
}
.reader .vizbox svg{width:100%;height:auto;max-width:100%;display:block}
@media(max-width:640px){
  .reader{padding:16px 14px!important}
  .reader table{font-size:13px}
  .reader th,.reader td{padding:8px 9px}
}
`;
  const marker = "/* —— Footer —— */";
  if (!appHtml.includes(marker)) throw new Error("soft footer marker missing");
  return { html: appHtml.replace(marker, css + "\n" + marker), added: true };
}

function patchEnhanceReader(appHtml) {
  if (appHtml.includes("ChatGPT liefert oft schon class")) return { html: appHtml, patched: false };
  const needle = "if(b.classList.contains('callout'))return;";
  if (!appHtml.includes(needle)) return { html: appHtml, patched: false };
  const rep = `if(b.classList.contains('callout')){
      if(!b.classList.contains('merke')&&!b.classList.contains('tipp')&&!b.classList.contains('exam')) b.classList.add('merke');
      if(!b.querySelector('.co-i')){
        var ic0=document.createElement('span');ic0.className='co-i';ic0.textContent='💡';
        b.insertBefore(ic0,b.firstChild);
      }
      return;
    }`;
  return { html: appHtml.replace(needle, rep), patched: true };
}

function patchImportScript() {
  let s = fs.readFileSync(IMPORT, "utf8");
  if (s.includes("alreadyHasVizbox")) return false;
  // When injecting, if figure already has vizbox/svg, just replace inner; avoid wrapping vizbox in vizbox
  const old = `    const inner = \`<div class="vizbox"><span class="vizkicker">\${escapeHtml(
      v.title || v.type || "Visual"
    )}</span>\${svg}\${cap}</div>\`;`;
  const neu = `    const alreadyHasVizbox = /class=["']vizbox["']/.test(svg);
    const inner = alreadyHasVizbox
      ? (v.title ? \`<span class="vizkicker">\${escapeHtml(v.title)}</span>\` : "") + svg + cap
      : \`<div class="vizbox"><span class="vizkicker">\${escapeHtml(
      v.title || v.type || "Visual"
    )}</span>\${svg}\${cap}</div>\`;`;
  if (!s.includes(old)) {
    console.warn("import script inject pattern not found — skip");
    return false;
  }
  fs.writeFileSync(IMPORT, s.replace(old, neu));
  return true;
}

function main() {
  let app = fs.readFileSync(APP, "utf8");
  const nl = app.includes("\r\n") ? "\r\n" : "\n";
  app = app.replace(/\r\n/g, "\n");

  const { mods, start, end } = loadModules(app);
  const TO = 37;
  let lessonsTouched = 0;
  let changeUnits = 0;
  for (let i = 0; i <= TO && i < mods.length; i++) {
    const { html, changes } = polishHtml(mods[i].html || "");
    if (changes) {
      mods[i].html = html;
      lessonsTouched++;
      changeUnits += changes;
    }
  }

  let css = ensureReaderCss(app);
  app = css.html;
  let enh = patchEnhanceReader(app);
  app = enh.html;

  app = app.slice(0, start) + JSON.stringify(mods) + app.slice(end + 1);
  // table min-width
  app = app.replace(
    ".reader .twrap table{margin:0;min-width:460px}",
    ".reader .twrap table{margin:0;min-width:0}"
  );

  const bak = APP + ".bak-polish-" + Date.now();
  fs.writeFileSync(bak, fs.readFileSync(APP));
  fs.writeFileSync(APP, app.replace(/\n/g, nl));

  let sw = fs.readFileSync(path.join(ROOT, "public", "sw.js"), "utf8");
  sw = sw.replace(/const CACHE = "[^"]+"/, 'const CACHE = "vbvapp-v34-import-polish"');
  fs.writeFileSync(path.join(ROOT, "public", "sw.js"), sw);

  const imp = patchImportScript();

  console.log(JSON.stringify({
    lessonsTouched,
    changeUnits,
    cssAdded: css.added,
    enhancePatched: enh.patched,
    importPatched: imp,
    backup: bak,
    sw: "vbvapp-v34-import-polish",
  }, null, 2));
}

main();
