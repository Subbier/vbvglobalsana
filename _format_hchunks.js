/**
 * Format-Engine v2: H1–H4, Absätze, section.lesson-Häppchen.
 * Charts/vizbox bleiben. Zeitachse unverändert.
 * Inhaltsschutz: Klartext >= 95%.
 */
const fs = require("fs");
const path = require("path");
const APP = path.join(__dirname, "protected", "app.html");

const TARGET_CHARS_PER_LESSON = 1600;
const MAX_P_CHARS = 300;
const WALL_CHUNK = 520;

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

function plainLen(html) {
  return (html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

function maxPlainChunk(html) {
  const plain = (html || "")
    .replace(/<div class="vizbox[\s\S]*?<\/div>/g, "\n")
    .replace(/<[^>]+>/g, "\n");
  return Math.max(0, ...plain.split(/\n+/).map((s) => s.trim().length), 0);
}

function headingCount(html) {
  return ((html || "").match(/<h[2-4][\s>]/g) || []).length;
}

function needsFormat(m) {
  const html = m.html || "";
  if (/<section[^>]*class=["']lesson["']/.test(html) && maxPlainChunk(html) < WALL_CHUNK) return false;
  if (maxPlainChunk(html) >= WALL_CHUNK) return true;
  if (headingCount(html) === 0 && plainLen(html) > 900) return true;
  const maxP = Math.max(
    0,
    ...[...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((x) =>
      x[1].replace(/<[^>]+>/g, "").length
    ),
    0
  );
  return maxP >= 700;
}

function protect(html) {
  const blocks = [];
  let out = html;
  const pats = [
    /<div class="vizbox[\s\S]*?<\/div>/gi,
    /<table[\s\S]*?<\/table>/gi,
    /<div class="wflips?[\s\S]*?<\/div>/gi,
    /<div class="wtabs[\s\S]*?<\/div>/gi,
    /<div class="wuv[\s\S]*?<\/div>/gi,
    /<details[\s\S]*?<\/details>/gi,
    /<blockquote[\s\S]*?<\/blockquote>/gi,
  ];
  for (const re of pats) {
    out = out.replace(re, (m) => {
      blocks.push(m);
      return `\n%%BLOCK${blocks.length - 1}%%\n`;
    });
  }
  return { out, blocks };
}

function restore(html, blocks) {
  return html.replace(/%%BLOCK(\d+)%%/g, (_, n) => blocks[Number(n)] || "");
}

function decodeEntities(s) {
  return String(s)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripToText(html) {
  return decodeEntities(
    (html || "")
      .replace(/%%BLOCK\d+%%/g, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

function splitSentences(text) {
  return text
    .split(/(?<=[.!?…])\s+(?=[A-ZÄÖÜ0-9„"«])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parasFromText(text) {
  const sents = splitSentences(text.replace(/\s+/g, " ").trim());
  if (!sents.length) return [];
  const paras = [];
  let buf = [];
  let len = 0;
  for (const s of sents) {
    if (len + s.length > MAX_P_CHARS && buf.length) {
      paras.push(buf.join(" "));
      buf = [s];
      len = s.length;
    } else {
      buf.push(s);
      len += s.length + 1;
    }
  }
  if (buf.length) paras.push(buf.join(" "));
  return paras;
}

const SENTENCE_STARTERS = new Set(
  "Eine Ein Einer Eines Der Die Das Dem Den Des Bei Nach Für Mit Wenn Wird Ist Sind Alle Auch Sobald Durch Vom Zur Zum Obligatorisch Freiwillig Nicht Prämien Diejenigen Weitere Zudem Jedoch Damit".split(
    " "
  )
);

function isBadSectionNum(num, title) {
  const n = Number(num);
  if (!(n >= 1 && n <= 12)) return true; // echte Kapitel 1–12; nicht "20. Lebensjahr"
  const t = (title || "").trim();
  if (/^Säule\b/i.test(t)) return true;
  if (/^(Art|Abs|lit|Ziff|Lebensjahr|Tag|Monat|Woche|Jahr|Absatz)\b/i.test(t)) return true;
  if (t.length < 3) return true;
  if (/^\d+$/.test(t)) return true;
  return false;
}

/**
 * Extract title after "N. " — capitalised / slash words, stop at sentence body.
 */
function extractNumberedTitle(rest) {
  const m = rest.match(/^(\d{1,2})\.\s+/);
  if (!m) return null;
  let i = m[0].length;
  const words = [];
  const connectors = new Set(["und", "oder", "der", "die", "das", "des", "von", "bei", "zur", "zum", "im", "in", "am", "für", "mit"]);
  while (i < rest.length && words.length < 10) {
    const slice = rest.slice(i);
    if (/^:\s*/.test(slice) && words.length) break;

    // Next token is a Label: ("Zweck: …") → body starts, do not eat it
    const labelAhead = slice.match(/^([A-ZÄÖÜ][A-Za-zÄÖÜäöü\-]{2,40}):\s/);
    if (labelAhead && words.length) break;

    const slash = slice.match(/^\/\s*/);
    if (slash) {
      words.push("/");
      i += slash[0].length;
      continue;
    }
    const w = slice.match(/^([A-Za-zÄÖÜäöüéèàâêîôûç][A-Za-zÄÖÜäöüéèàâêîôûç\-]*)/);
    if (!w) break;
    const word = w[1];
    const isCap = /^[A-ZÄÖÜ]/.test(word);
    const isConn = connectors.has(word.toLowerCase());
    const prevSlash = words.length && words[words.length - 1] === "/";

    if (!words.length) {
      if (!isCap) break;
      words.push(word);
    } else if (SENTENCE_STARTERS.has(word) && !prevSlash) {
      break;
    } else if (prevSlash && isCap) {
      words.push(word);
    } else if (isConn && words.length < 8) {
      words.push(word);
    } else if (isCap && words.length < 3) {
      // allow short multi-word titles: "Versicherter Personenkreis"
      words.push(word);
    } else if (isCap && /\//.test(words.join(" ")) && words.filter((x) => x !== "/").length < 6) {
      // allow more after slashes: "Zweck / Rechtliche Grundlagen / Definitionen"
      words.push(word);
    } else {
      break;
    }
    i += word.length;
    const sp = rest.slice(i).match(/^\s+/);
    if (sp) i += sp[0].length;
    else break;
  }
  let title = words.join(" ").replace(/\s*\/\s*/g, " / ").replace(/\s+/g, " ").trim();
  title = title.replace(/\s+(und|oder|der|die|das|des|von|bei|für|mit)$/i, "").trim();
  if (!title) return null;
  return { num: m[1], title, end: i };
}

function findNumberedSections(text) {
  const t = text.replace(/\s+/g, " ").trim();
  const marks = [];
  const re = /\s(\d{1,2})\.\s+(?=[A-ZÄÖÜ])/g;
  // also start of string
  const head = t.match(/^(\d{1,2})\.\s+(?=[A-ZÄÖÜ])/);
  const starts = [];
  if (head) starts.push(0);
  let m;
  while ((m = re.exec(t))) starts.push(m.index + 1);

  for (const start of starts) {
    const ex = extractNumberedTitle(t.slice(start));
    if (!ex) continue;
    if (isBadSectionNum(ex.num, ex.title)) continue;
    // Prefer titles that look like headings: slash, or multi-word caps, or single known topic words
    const good =
      titleLooksLikeHeading(ex.title) ||
      /\//.test(ex.title) ||
      ex.title.split(/\s+/).length >= 2;
    if (!good && ex.title.length < 8) continue;
    marks.push({ start, num: ex.num, title: ex.title, bodyAt: start + ex.end });
  }

  // dedupe close marks
  marks.sort((a, b) => a.start - b.start);
  const clean = [];
  for (const mk of marks) {
    if (clean.length && mk.start < clean[clean.length - 1].start + 10) continue;
    clean.push(mk);
  }
  return { text: t, marks: clean };
}

function titleLooksLikeHeading(title) {
  return /^(Zweck|Leistungen|Prämien|Definition|Beiträge|Ausschlüsse|Versicherter|Versicherte|Zusammenfassung|Organisation|Deckungsumfang|Annahmekriterien|Prämienberechnung|Übertrittsrecht|Auszahlung|Geldleistungen|Pflegeleistungen|Rechtliche|Grundlagen|Arbeitssicherheit|Unfallverhütung|Dauer|Einstieg|Rentenberechnung|Hinterlassenen|Invaliden|Taggeld|Selbstbehalt|Bonus|Malus|Garantiesumme|Zeitwert|Berufliche|Gebundene|Freie)\b/i.test(
    title
  );
}

function parseWallText(text) {
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/([A-Za-zÄÖÜäöü]{3,40}):(?=\S)/g, "$1: ");
  const { marks } = findNumberedSections(t);
  const sections = [];

  if (marks.length >= 2) {
    if (marks[0].start > 20) {
      const pre = t.slice(0, marks[0].start).trim();
      if (pre.length > 40) sections.push({ title: "Einstieg", body: pre });
    }
    for (let i = 0; i < marks.length; i++) {
      const from = marks[i].bodyAt;
      const to = i + 1 < marks.length ? marks[i + 1].start : t.length;
      const body = t.slice(from, to).trim();
      sections.push({ title: marks[i].title, body });
    }
    return sections;
  }

  // Keyword chapter splits (no reliable numbers)
  const keyRe =
    /\s(?=(?:Zweck|Leistungen|Prämien(?:berechnung)?|Beiträge|Ausschlüsse|Versicherter Personenkreis|Deckungsumfang|Annahmekriterien|Übertrittsrecht|Organisation|Rentenberechnung(?:\s+(?:BVG|UVG|AHV))?|Hinterlassenenleistungen|Invalidenrente|Taggeld|Geldleistungen|Pflegeleistungen|Zusammenfassung)\b)/g;
  const ks = [];
  let km;
  while ((km = keyRe.exec(t))) ks.push(km.index + 1);
  if (ks.length >= 2) {
    if (ks[0] > 20) {
      const pre = t.slice(0, ks[0]).trim();
      if (pre.length > 40) sections.push({ title: "Einstieg", body: pre });
    }
    for (let i = 0; i < ks.length; i++) {
      const from = ks[i];
      const to = i + 1 < ks.length ? ks[i + 1] : t.length;
      const chunk = t.slice(from, to).trim();
      const words = chunk.split(/\s+/);
      const titleWords = [];
      for (let w = 0; w < words.length && w < 8; w++) {
        const word = words[w];
        if (w > 0 && (SENTENCE_STARTERS.has(word) || /^[a-zäöü]/.test(word))) break;
        if (w > 0 && /:$/.test(word)) {
          titleWords.push(word.replace(/:$/, ""));
          break;
        }
        if (/^[A-ZÄÖÜ]/.test(word) || (w > 0 && /^(und|oder|der|die|des|von|bei|für|mit)$/i.test(word))) {
          titleWords.push(word.replace(/:$/, ""));
          if (/:$/.test(words[w])) break;
          continue;
        }
        break;
      }
      let title = titleWords.join(" ").trim() || words.slice(0, 3).join(" ");
      title = title.slice(0, 70);
      const body = chunk.slice(title.length).trim();
      sections.push({ title, body: body || chunk });
    }
    return sections;
  }

  sections.push({ title: "", body: t });
  return sections;
}

function bodyToHtml(body) {
  let t = (body || "").trim();
  if (!t) return "";

  if ((t.match(/• /g) || []).length >= 2) {
    const items = t
      .split(/\s*•\s+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (items.length >= 2) {
      return "<ul>" + items.map((x) => `<li>${esc(x)}</li>`).join("") + "</ul>";
    }
  }

  const labelRe = /(?:^|\s)([A-ZÄÖÜ][A-Za-zÄÖÜäöüéèàâêîôûç\-\/]{2,42}):\s+/g;
  const labels = [];
  let lm;
  while ((lm = labelRe.exec(t))) {
    const label = lm[1];
    // skip if looks like sentence ("Die:" no) — require meaningful label
    if (label.length < 4) continue;
    if (/^(Eine|Einer|Eines|Dieser|Diese|Dieses|Beim|Beim|Nach|Durch|Für|Mit|Ohne|Auch|Aber|Denn|Wenn|Weil)$/i.test(label))
      continue;
    labels.push({ i: lm.index + (lm[0][0] === " " ? 1 : 0), label, end: lm.index + lm[0].length });
  }

  const parts = [];
  if (labels.length >= 2) {
    if (labels[0].i > 0) {
      const pre = t.slice(0, labels[0].i).trim();
      if (pre) for (const p of parasFromText(pre)) parts.push({ type: "p", text: p });
    }
    for (let i = 0; i < labels.length; i++) {
      const from = labels[i].end;
      const to = i + 1 < labels.length ? labels[i + 1].i : t.length;
      const bit = t.slice(from, to).trim();
      parts.push({ type: "h3", text: labels[i].label });
      for (const p of parasFromText(bit)) parts.push({ type: "p", text: p });
    }
  } else {
    for (const p of parasFromText(t)) parts.push({ type: "p", text: p });
  }

  return parts
    .map((p) => {
      if (p.type === "h3") return `<h3>${esc(p.text)}</h3>`;
      if (p.type === "h4") return `<h4>${esc(p.text)}</h4>`;
      return `<p>${esc(p.text)}</p>`;
    })
    .join("\n");
}

function chunkIntoLessons(sections, moduleTitle) {
  const lessons = [];
  let cur = { title: "", parts: [], chars: 0 };

  function flush() {
    if (!cur.parts.length) return;
    lessons.push({
      title: (cur.title || moduleTitle || "Lektion").slice(0, 70),
      html: cur.parts.join("\n"),
    });
    cur = { title: "", parts: [], chars: 0 };
  }

  for (const sec of sections) {
    const block = (sec.title ? `<h2>${esc(sec.title)}</h2>\n` : "") + (sec.html || "");
    const len = plainLen(block);
    if (!len && !/%%BLOCK/.test(block)) continue;
    if (cur.chars && cur.chars + len > TARGET_CHARS_PER_LESSON && cur.parts.length) flush();
    if (!cur.title && sec.title) cur.title = sec.title;
    cur.parts.push(block);
    cur.chars += len || 80;
  }
  flush();

  if (lessons.length === 1 && plainLen(lessons[0].html) > TARGET_CHARS_PER_LESSON * 1.7) {
    const bits = lessons[0].html.split(/(?=<h2>)/).filter((b) => b.trim());
    if (bits.length > 1) {
      const out = [];
      let buf = [],
        c = 0,
        tit = lessons[0].title;
      for (const b of bits) {
        const tm = b.match(/<h2>([^<]+)<\/h2>/);
        const t = tm ? tm[1] : tit;
        const l = plainLen(b);
        if (c && c + l > TARGET_CHARS_PER_LESSON) {
          out.push({ title: tit, html: buf.join("\n") });
          buf = [];
          c = 0;
        }
        if (!c) tit = t;
        buf.push(b);
        c += l;
      }
      if (buf.length) out.push({ title: tit, html: buf.join("\n") });
      if (out.length > 1) return out;
    }
  }
  return lessons;
}

function formatHtml(m) {
  const raw = m.html || "";
  const before = plainLen(raw);
  const { out: protectedHtml, blocks } = protect(raw);

  let h1 = "";
  const h1m = protectedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1m) h1 = decodeEntities(h1m[1].replace(/<[^>]+>/g, "")).trim();
  if (!h1 || /^Teil\s*\d/i.test(h1) || h1.length < 4) {
    h1 = (m.thema && m.thema.length > 3 ? m.thema : m.title || "Lektion").trim();
  }

  const bodyHtml = protectedHtml.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, "");
  const tokens = bodyHtml.split(/(%%BLOCK\d+%%)/);
  const sections = [];
  let textBuf = [];

  function flushText() {
    const text = textBuf.join(" ").replace(/\s+/g, " ").trim();
    textBuf = [];
    if (!text) return;
    if (text.length < 20) {
      sections.push({ title: "", html: `<p>${esc(text)}</p>` });
      return;
    }
    for (const sec of parseWallText(text)) {
      sections.push({ title: sec.title, html: bodyToHtml(sec.body) });
    }
  }

  for (const tok of tokens) {
    if (!tok || !String(tok).trim()) continue;
    if (/^%%BLOCK\d+%%$/.test(tok.trim())) {
      if (textBuf.length) flushText();
      sections.push({ title: "", html: tok.trim() });
      continue;
    }
    if (/<h[2-4][\s>]/i.test(tok) && maxPlainChunk(tok) < WALL_CHUNK) {
      if (textBuf.length) flushText();
      let frag = tok.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => {
        const t = decodeEntities(inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
        if (t.length <= MAX_P_CHARS + 100) return `<p>${esc(t)}</p>`;
        return parasFromText(t)
          .map((p) => `<p>${esc(p)}</p>`)
          .join("\n");
      });
      sections.push({ title: "", html: frag.trim() });
      continue;
    }
    textBuf.push(stripToText(tok));
  }
  if (textBuf.length) flushText();

  const merged = sections.filter((s) => s.html && s.html.trim());
  const lessons = chunkIntoLessons(merged, h1);

  let result;
  if (lessons.length <= 1) {
    const inner = lessons[0]
      ? lessons[0].html
      : merged.map((s) => (s.title ? `<h2>${esc(s.title)}</h2>\n` : "") + s.html).join("\n");
    result = `<h1>${esc(h1)}</h1>\n${inner}`;
  } else {
    result = lessons
      .map((L, i) => {
        const head = i === 0 ? `<h1>${esc(h1)}</h1>\n` : "";
        return `<section class="lesson" data-title="${esc(L.title)}">${head}${L.html}</section>`;
      })
      .join("\n");
  }

  result = restore(result, blocks);
  const after = plainLen(result);
  if (after < before * 0.92) return { ok: false, reason: `loss ${before}->${after}`, html: raw };
  if (result.length > raw.length * 3 + 8000) return { ok: false, reason: "explode", html: raw };
  return { ok: true, html: result, before, after, lessons: lessons.length };
}

function ensureCss(html) {
  if (html.includes(".reader h4{") || html.includes(".reader h4 {")) return html;
  const css = `.reader h4{font-size:14.5px;margin-top:14px;color:var(--navy);font-weight:700}
.reader section.lesson{display:contents}
`;
  return html.replace(".reader h3{", css + ".reader h3{");
}

function main() {
  let html = fs.readFileSync(APP, "utf8");
  html = ensureCss(html);
  const { mods, start, end } = loadModules(html);
  const report = { ok: [], skip: [], fail: [] };

  for (const fach of ["leben", "nichtleben", "allfinanz", "krankenzusatz"]) {
    for (const m of mods) {
      if (m.fach !== fach) continue;
      if (!needsFormat(m)) {
        report.skip.push({ fach, title: m.title });
        continue;
      }
      const r = formatHtml(m);
      if (!r.ok) {
        report.fail.push({ fach, title: m.title, reason: r.reason });
        continue;
      }
      m.html = r.html;
      report.ok.push({ fach, title: m.title, thema: m.thema, lessons: r.lessons, before: r.before, after: r.after });
    }
  }

  fs.writeFileSync(APP, html.slice(0, start) + JSON.stringify(mods) + html.slice(end + 1), "utf8");
  fs.writeFileSync(path.join(__dirname, "_format_hchunks_report.json"), JSON.stringify(report, null, 2));
  console.log("OK", report.ok.length, "skip", report.skip.length, "fail", report.fail.length);
  console.log("multi", report.ok.filter((x) => x.lessons > 1).length);
  report.fail.slice(0, 10).forEach((f) => console.log("FAIL", f.fach, f.title, f.reason));

  // quick quality peek on UVG
  const uvg = mods.find((x) => x.fach === "leben" && /Gesetzliche Unfallversicherung \(UVG/i.test(x.thema) && x.title === "Teil 1");
  if (uvg) {
    const titles = [...uvg.html.matchAll(/data-title="([^"]+)"/g)].map((x) => x[1]);
    const h2 = [...uvg.html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((x) => x[1]);
    console.log("UVG sections:", titles);
    console.log("UVG h2:", h2);
  }
}

main();
