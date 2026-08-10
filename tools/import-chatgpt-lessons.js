/**
 * Importiert ChatGPT-Batches aus imports/chatgpt/inbox/*.json
 * in protected/app.html (MODULES) und speichert TTS-Skripte.
 *
 *   node tools/import-chatgpt-lessons.js
 *   node tools/import-chatgpt-lessons.js --dry
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const APP = path.join(ROOT, "protected", "app.html");
const INBOX = path.join(ROOT, "imports", "chatgpt", "inbox");
const DONE = path.join(ROOT, "imports", "chatgpt", "done");
const TTS_DIR = path.join(ROOT, "imports", "chatgpt", "tts");
const AUDIO_LESSONS = path.join(ROOT, "audio", "lessons");
const DRY = process.argv.includes("--dry");

function ensureDirs() {
  [INBOX, DONE, TTS_DIR, AUDIO_LESSONS].forEach((d) =>
    fs.mkdirSync(d, { recursive: true })
  );
}

function loadModules(html) {
  const a = html.indexOf("const MODULES=");
  if (a < 0) throw new Error("const MODULES= nicht gefunden");
  const i = html.indexOf("[", a);
  let depth = 0;
  let end = -1;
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
  if (end < 0) throw new Error("MODULES-Array Ende nicht gefunden");
  return {
    mods: JSON.parse(html.slice(i, end + 1)),
    start: i,
    end,
  };
}

function normalizeLessons(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.lessons)) return raw.lessons;
  if (raw && typeof raw === "object" && raw.id) return [raw];
  throw new Error("Unerwartetes JSON-Format (Array oder {lessons:[…]} erwartet)");
}

function injectVisuals(html, visuals) {
  let out = String(html || "");
  const list = Array.isArray(visuals) ? visuals : [];
  for (const v of list) {
    if (!v || !v.id || !v.svg) continue;
    const svg = String(v.svg).trim();
    if (!/^<svg[\s>]/i.test(svg)) {
      console.warn("  skip visual (kein <svg>):", v.id);
      continue;
    }
    const re = new RegExp(
      `<figure([^>]*data-viz=["']${v.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*)>([\\s\\S]*?)<\\/figure>`,
      "i"
    );
    const cap =
      v.caption || v.title
        ? `<figcaption>${escapeHtml(v.caption || v.title)}</figcaption>`
        : "";
    const alreadyHasVizbox = /class=["']vizbox["']/.test(svg);
    const inner = alreadyHasVizbox
      ? (v.title ? `<span class="vizkicker">${escapeHtml(v.title)}</span>` : "") + svg + cap
      : `<div class="vizbox"><span class="vizkicker">${escapeHtml(
      v.title || v.type || "Visual"
    )}</span>${svg}${cap}</div>`;
    if (re.test(out)) {
      out = out.replace(re, `<figure$1>${inner}</figure>`);
    } else {
      // Kein Platzhalter → Visual vor Prüfungs-Check oder am Ende einfügen
      const block = `<figure class="viz" data-viz="${escapeAttr(v.id)}">${inner}</figure>\n`;
      if (/<h2>\s*Prüfungs-Check/i.test(out)) {
        out = out.replace(/<h2>\s*Prüfungs-Check/i, block + "<h2>Prüfungs-Check");
      } else {
        out += "\n" + block;
      }
    }
  }
  return out;
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function escapeAttr(s) {
  return String(s || "").replace(/"/g, "&quot;");
}

function findIndex(mods, lesson) {
  if (lesson.id) {
    const byId = mods.findIndex((m) => m.id === lesson.id);
    if (byId >= 0) return byId;
  }
  if (lesson.title) {
    const t = String(lesson.title).trim().toLowerCase();
    const byTitle = mods.findIndex(
      (m) => String(m.title || "").trim().toLowerCase() === t
    );
    if (byTitle >= 0) return byTitle;
  }
  if (typeof lesson.index === "number" && mods[lesson.index]) return lesson.index;
  return -1;
}

function safeId(id) {
  return String(id || "unknown").replace(/[^\w\-]+/g, "_").slice(0, 120);
}

function main() {
  ensureDirs();
  const files = fs
    .readdirSync(INBOX)
    .filter((f) => f.toLowerCase().endsWith(".json"))
    .sort();
  if (!files.length) {
    console.log("Keine Dateien in imports/chatgpt/inbox/");
    console.log("Lege batch-001.json usw. dort ab und starte erneut.");
    return;
  }

  let html = fs.readFileSync(APP, "utf8");
  const { mods, start, end } = loadModules(html);
  const bak = APP + ".bak-import-" + Date.now();
  if (!DRY) fs.writeFileSync(bak, html);
  console.log(DRY ? "DRY-RUN" : "Backup:", bak);

  let updated = 0;
  let skipped = 0;
  const report = [];

  for (const file of files) {
    const full = path.join(INBOX, file);
    console.log("\nBatch:", file);
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(full, "utf8"));
    } catch (e) {
      console.error("  JSON kaputt:", e.message);
      skipped++;
      continue;
    }
    let lessons;
    try {
      lessons = normalizeLessons(raw);
    } catch (e) {
      console.error("  ", e.message);
      skipped++;
      continue;
    }

    for (const lesson of lessons) {
      const idx = findIndex(mods, lesson);
      if (idx < 0) {
        console.warn("  NICHT GEFUNDEN:", lesson.id || lesson.title);
        report.push({ file, id: lesson.id, status: "missing" });
        skipped++;
        continue;
      }
      const htmlNew = injectVisuals(lesson.html || mods[idx].html, lesson.visuals);
      if (!htmlNew || htmlNew.length < 40) {
        console.warn("  leeres html:", lesson.id || idx);
        report.push({ file, id: lesson.id, status: "empty_html" });
        skipped++;
        continue;
      }
      mods[idx].html = htmlNew;
      if (lesson.title) mods[idx].title = lesson.title;
      if (lesson.bereich) mods[idx].bereich = lesson.bereich;
      if (lesson.fach) mods[idx].fach = lesson.fach;
      if (lesson.thema) mods[idx].thema = lesson.thema;

      const sid = safeId(mods[idx].id || lesson.id || String(idx));
      if (lesson.tts_script) {
        const ttsPath = path.join(TTS_DIR, sid + ".txt");
        if (!DRY) fs.writeFileSync(ttsPath, String(lesson.tts_script).trim() + "\n", "utf8");
        // Hash-Datei für bestehenden /api/tts-Cache-Pfad (wenn Skript = Blocktext)
        const hash = crypto
          .createHash("sha256")
          .update(String(lesson.tts_script).trim(), "utf8")
          .digest("hex");
        mods[idx].ttsScriptHash = hash;
        mods[idx].ttsScript = true;
      }

      // MP3 aus Inbox mitziehen, falls neben der JSON liegt
      const candidates = [
        lesson.tts_filename,
        `lektion-${sid}.mp3`,
        `${sid}.mp3`,
      ].filter(Boolean);
      for (const name of candidates) {
        const src = path.join(INBOX, path.basename(String(name)));
        const dest = path.join(AUDIO_LESSONS, sid + ".mp3");
        if (fs.existsSync(src)) {
          if (!DRY) fs.copyFileSync(src, dest);
          console.log("  audio:", path.basename(src), "→", dest);
          break;
        }
      }

      updated++;
      report.push({ file, id: mods[idx].id, index: idx, status: "ok" });
      console.log("  OK", idx, mods[idx].id);
    }

    if (!DRY) {
      const destDone = path.join(DONE, file);
      fs.renameSync(full, destDone);
      console.log("  → done/", file);
    }
  }

  const json = JSON.stringify(mods);
  const next = html.slice(0, start) + json + html.slice(end + 1);
  if (!DRY) {
    fs.writeFileSync(APP, next, "utf8");
    fs.writeFileSync(
      path.join(ROOT, "imports", "chatgpt", "last-import-report.json"),
      JSON.stringify(
        { at: new Date().toISOString(), updated, skipped, report },
        null,
        2
      ),
      "utf8"
    );
  }
  console.log("\nFertig:", { updated, skipped, dry: DRY });
}

main();
