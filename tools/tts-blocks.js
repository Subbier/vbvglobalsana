/**
 * Segmentierung wie in protected/app.html (TTS.prepare / _buildBlocks).
 * Für Node-Batch-Generierung — ohne Browser-DOM (jsdom).
 */
"use strict";

const MAX_BLOCK_CHARS = 4700;

const LAW_ABBR = {
  VVG: "Versicherungsvertragsgesetz",
  VAG: "Versicherungsaufsichtsgesetz",
  KVG: "Krankenversicherungsgesetz",
  UVG: "Unfallversicherungsgesetz",
  BVG: "Berufsvorsorgegesetz",
  OR: "Obligationenrecht",
  DSG: "Datenschutzgesetz",
  GwG: "Geldwäschereigesetz",
  UWG: "Gesetz gegen den unlauteren Wettbewerb",
  KAG: "Kollektivanlagengesetz",
  AVO: "Aufsichtsverordnung",
};
const LAW_RE = new RegExp("\\b(" + Object.keys(LAW_ABBR).join("|") + ")\\b", "g");
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}•·→←✓✗★☆]/gu;

const ZW_ONES = [
  "null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn",
  "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn",
];
const ZW_TENS = ["", "", "zwanzig", "dreissig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];

function zahlWort(n) {
  n = Math.round(n);
  if (n < 0) return "minus " + zahlWort(-n);
  if (n < 20) return ZW_ONES[n];
  if (n < 100) {
    const t = Math.floor(n / 10),
      r = n % 10;
    return (r ? ZW_ONES[r] + "und" : "") + ZW_TENS[t];
  }
  if (n < 1000) {
    const h = Math.floor(n / 100),
      r2 = n % 100;
    return (h === 1 ? "ein" : ZW_ONES[h]) + "hundert" + (r2 ? zahlWort(r2) : "");
  }
  if (n < 1000000) {
    const th = Math.floor(n / 1000),
      r3 = n % 1000;
    return (th === 1 ? "ein" : zahlWort(th)) + "tausend" + (r3 ? zahlWort(r3) : "");
  }
  return String(n);
}

function ttsNormalize(t) {
  let s = String(t || "");
  s = s.replace(EMOJI_RE, " ");
  s = s.replace(/\s*\(\s*[A-ZÄÖÜ]{2,8}\s*\)/g, "");
  s = s.replace(/(\d)['’](\d)/g, "$1$2");
  s = s.replace(/\bArt\.\s*(\d+)([a-z])?\b/g, (_, num, letter) =>
    "Artikel " + zahlWort(+num) + (letter ? " " + letter : "")
  );
  s = s.replace(/\bAbs\.\s*(\d+)\b/g, (_, num) => "Absatz " + zahlWort(+num));
  s = s.replace(/\bAbs\./g, "Absatz");
  s = s.replace(/\blit\.\s*([a-z])\b/gi, (_, l) => "Buchstabe " + l);
  s = s.replace(/\blit\./g, "Buchstabe");
  s = s.replace(LAW_RE, (_, code) => LAW_ABBR[code]);
  s = s.replace(/\bCHF\s*(\d+)(?:[.,](\d+))?/g, (_, intPart, dec) => {
    if (dec && /^0+$/.test(dec)) dec = null;
    return intPart + (dec ? " Komma " + dec : "") + " Franken";
  });
  s = s.replace(/%/g, " Prozent");
  s = s
    .replace(/\bz\.\s?B\./g, "zum Beispiel")
    .replace(/\bu\.\s?a\./g, "unter anderem")
    .replace(/\binkl\./g, "inklusive")
    .replace(/\bevtl\./g, "eventuell")
    .replace(/\bggf\./g, "gegebenenfalls")
    .replace(/\bbzw\./g, "beziehungsweise")
    .replace(/\bca\./g, "zirka")
    .replace(/\bd\.\s?h\./g, "das heisst")
    .replace(/\busw\./g, "und so weiter");
  s = s.replace(/(\p{L})-(\p{L})/gu, "$1 $2");
  s = s.replace(/\s[·•]\s/g, ", ");
  s = s.replace(/\s{2,}/g, " ").replace(/\s+([.!?:;,])/g, "$1").trim();
  return s;
}

function endWithStop(t) {
  t = (t || "").trim();
  if (!t) return t;
  if (!/[.!?:;]$/.test(t)) t += ".";
  return t;
}
function cleanText(t) {
  return endWithStop(String(t || "").replace(/\s+/g, " ").trim());
}
function cleanCell(t) {
  return String(t || "").replace(/\s+/g, " ").trim();
}

function splitForLength(text, max) {
  if (text.length <= max) return [text];
  const out = [];
  let cur = "";
  const sentences = text.split(/(?<=[.!?:;])\s+/);
  sentences.forEach((sn) => {
    if ((cur + " " + sn).trim().length > max) {
      if (cur) out.push(cur.trim());
      cur = sn;
    } else {
      cur = cur ? cur + " " + sn : sn;
    }
  });
  if (cur) out.push(cur.trim());
  return out.length ? out : [text.slice(0, max)];
}

function gapBefore(kind) {
  if (kind === "heading") return "\n\n\n";
  return "\n\n";
}

/** Sehr einfache Segmentierung aus Lesson-HTML (ohne Viz/Buttons). */
function segmentsFromHtml(html) {
  const segs = [];
  // Viz und Scripts raus
  let h = String(html || "")
    .replace(/<figure[\s\S]*?<\/figure>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "")
    .replace(/<button[\s\S]*?<\/button>/gi, "");

  // Tabellen → Zeilen
  h = h.replace(/<table[\s\S]*?<\/table>/gi, (table) => {
    const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
    if (!rows.length) return "";
    let headers = [];
    let start = 0;
    const firstCells = [...rows[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
      cleanCell(c[1].replace(/<[^>]+>/g, ""))
    );
    const allTh = /<th[\s>]/i.test(rows[0]) && !/<td[\s>]/i.test(rows[0]);
    if (allTh) {
      headers = firstCells;
      start = 1;
    }
    for (let r = start; r < rows.length; r++) {
      const cells = [...rows[r].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
        cleanCell(c[1].replace(/<[^>]+>/g, ""))
      );
      if (!cells.join("").trim()) continue;
      let text;
      if (headers.length && headers.length === cells.length) {
        const parts = [];
        for (let k = 0; k < cells.length; k++) {
          if (!cells[k]) continue;
          parts.push((headers[k] ? headers[k] + ": " : "") + cells[k]);
        }
        text = parts.join(". ");
      } else {
        text = cells.filter(Boolean).join(", ");
      }
      text = cleanText(text);
      if (text) segs.push({ kind: "tablerow", text });
    }
    return "";
  });

  // Callouts / blockquotes
  h = h.replace(/<blockquote[\s\S]*?<\/blockquote>/gi, (bq) => {
    const kicker = ((bq.match(/class="co-k"[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || "")
      .replace(/<[^>]+>/g, "")
      .trim();
    const body = cleanCell(
      bq
        .replace(/<span[^>]*class="co-k"[^>]*>[\s\S]*?<\/span>/gi, "")
        .replace(/<span[^>]*class="co-i"[^>]*>[\s\S]*?<\/span>/gi, "")
        .replace(/<[^>]+>/g, " ")
    );
    if (body) segs.push({ kind: "quote", text: kicker ? cleanText(kicker + " " + body) : cleanText(body) });
    return "";
  });

  // Headings, paragraphs, list items in document order
  const re = /<(h[1-4]|p|li)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(h))) {
    const tag = m[1].toLowerCase();
    let raw = m[3]
      .replace(/<(ul|ol|table|blockquote|details)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ");
    const text = tag === "li" ? cleanText(raw) : cleanText(raw);
    if (!text) continue;
    const kind = /^h[1-4]$/.test(tag) ? "heading" : tag === "li" ? "item" : "para";
    segs.push({ kind, text });
  }
  return segs;
}

function buildBlocks(segs) {
  const blocks = [];
  let cur = { text: "", segs: [] };
  for (let i = 0; i < segs.length; i++) {
    const pieces = splitForLength(segs[i].text, MAX_BLOCK_CHARS);
    for (let p = 0; p < pieces.length; p++) {
      const piece = pieces[p];
      let gap = cur.text.length ? gapBefore(p === 0 ? segs[i].kind : "para") : "";
      const addLen = gap.length + piece.length;
      if (cur.text.length && cur.text.length + addLen > MAX_BLOCK_CHARS) {
        blocks.push(cur);
        cur = { text: "", segs: [] };
        gap = "";
      }
      const start = cur.text.length + gap.length;
      cur.text += gap + piece;
      cur.segs.push({ i, start, end: cur.text.length });
    }
  }
  if (cur.text) blocks.push(cur);
  return blocks.map((b) => ({ text: ttsNormalize(b.text), chars: ttsNormalize(b.text).length }));
}

function lessonBlocks(html) {
  return buildBlocks(segmentsFromHtml(html));
}

module.exports = { ttsNormalize, lessonBlocks, MAX_BLOCK_CHARS };
