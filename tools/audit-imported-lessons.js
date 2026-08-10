/**
 * Audit MODULES[from..to] for import quality issues.
 *   node tools/audit-imported-lessons.js
 *   node tools/audit-imported-lessons.js --fix
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "protected", "app.html");
const FIX = process.argv.includes("--fix");

function loadModules(html) {
  const a = html.indexOf("const MODULES=");
  if (a < 0) throw new Error("const MODULES= nicht gefunden — Abbruch");
  const i = html.indexOf("[", a);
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

function count(re, s) {
  return (String(s).match(re) || []).length;
}

function audit(m, idx) {
  const html = m.html || "";
  const issues = [];
  if (!/<h1[\s>]/i.test(html)) issues.push("kein h1");
  if (count(/<h2[\s>]/gi, html) < 2) issues.push("<2 h2");
  if (!/Prüfungs-Check/i.test(html)) issues.push("kein Prüfungs-Check");
  if (count(/<svg[\s>]/gi, html) < 1) issues.push("kein svg");
  if (count(/<figure[\s>]/gi, html) < 1) issues.push("kein figure");
  // nested vizbox inside figure (double chrome)
  if (/<figure[^>]*>[\s\S]*?<div class="vizbox">[\s\S]*?<div class="vizbox">/i.test(html))
    issues.push("doppeltes vizbox");
  // SVG taller rect than viewBox → clipping
  const vb = [...html.matchAll(/viewBox=["']0 0 (\d+) (\d+)["']/gi)];
  for (const x of vb) {
    const H = +x[2];
    const rectHs = [...html.matchAll(/<rect[^>]*\bheight=["'](\d+)["']/gi)].map(r => +r[1]);
    // crude: big bg rect taller than viewBox
  }
  if (/height="480"/i.test(html) && /viewBox="0 0 720 420"/i.test(html))
    issues.push("svg viewBox/height mismatch 420/480");
  // callout without merke class styling help
  if (/class="callout"/i.test(html) && !/class="callout merke"|callout tipp|callout exam/i.test(html))
    issues.push("callout ohne merke/tipp/exam");
  // empty figure placeholders
  if (/<figure[^>]*data-viz="[^"]*"[^>]*>\s*<figcaption/i.test(html) && !/<svg/i.test(html))
    issues.push("figure ohne svg");
  // very long unbroken strings in svg text that may overflow (labels > 40 chars at high x)
  if (/Frank\.\.\.|vereinba\.\.\./i.test(html)) issues.push("ellipsis im html");
  // duplicate h1 title vs module title mismatch ok
  if (html.length < 400) issues.push("html zu kurz");
  // table without twrap is ok (enhanced at runtime)
  // figcaption outside vizbox weirdness
  if (/<\/svg>\s*<figcaption/i.test(html) && !/<\/div>\s*<figcaption|<\/svg>\s*<\/div>\s*<figcaption/i.test(html.replace(/<\/svg>(\s*<figcaption)/i, "</svg></div>$1"))) {
    // ignore
  }
  return issues;
}

function fixHtml(html) {
  let h = html;
  // Fix SVG bg taller than viewBox 720x420 with height 480
  h = h.replace(
    /(<svg[^>]*viewBox=["']0 0 720 420["'][^>]*>[\s\S]*?<rect class="bg" width="720" )height="480"/gi,
    '$1height="420"'
  );
  // Also fix viewBox if height 480 intended
  h = h.replace(
    /viewBox=["']0 0 720 420["']([^>]*>[\s\S]*?<rect class="bg" width="720" height="480")/gi,
    (m) => m // already handled above
  );
  // Ensure callout has merke
  h = h.replace(
    /<blockquote class="callout">/gi,
    '<blockquote class="callout merke">'
  );
  h = h.replace(
    /<blockquote class="callout merke merke">/gi,
    '<blockquote class="callout merke">'
  );
  // Unwrap double vizbox: <figure>...<div class="vizbox">...<div class="vizbox">
  // Simpler: remove outer empty figure wrappers that only wrap vizbox that already has everything
  // Collapse nested vizbox
  h = h.replace(
    /<div class="vizbox">(\s*<span class="vizkicker">[\s\S]*?<\/span>\s*)?<div class="vizbox">/gi,
    '<div class="vizbox">$1'
  );
  // Fix figcaption stuck inside svg wrongly - rare
  // Ensure tables use full "Franken" - already do
  // Soften giant SVG titles on mobile by lowering font in style blocks - optional
  h = h.replace(/\.t\{font-size:24px/g, ".t{font-size:20px");
  h = h.replace(/\.h\{font-size:17px/g, ".h{font-size:15px");
  // Remove duplicate figcaption if vizkicker says same
  return h;
}

function main() {
  let html = fs.readFileSync(APP, "utf8");
  const { mods, start, end } = loadModules(html);
  const from = 0, to = 37;
  const report = [];
  let fixed = 0;
  for (let i = from; i <= to && i < mods.length; i++) {
    const before = audit(mods[i], i);
    if (FIX) {
      const next = fixHtml(mods[i].html || "");
      if (next !== mods[i].html) {
        mods[i].html = next;
        fixed++;
      }
    }
    const after = audit(mods[i], i);
    if (before.length || after.length) {
      report.push({ i, title: mods[i].title, before, after: FIX ? after : before });
    }
  }
  console.log(JSON.stringify({
    range: [from, to],
    withIssues: report.length,
    fixedHtml: fixed,
    sample: report.slice(0, 25),
    remainingIssues: report.filter(r => (FIX ? r.after : r.before).length).length,
  }, null, 2));

  if (FIX) {
    const bak = APP + ".bak-audit-" + Date.now();
    fs.writeFileSync(bak, html);
    const out = html.slice(0, start) + JSON.stringify(mods) + html.slice(end + 1);
    fs.writeFileSync(APP, out);
    console.log("saved", bak);
  }
}

main();
