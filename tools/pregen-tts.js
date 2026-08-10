/**
 * Alle Lektions-Blöcke einmal mit ElevenLabs erzeugen und unter audio/<hash>.mp3 speichern.
 *
 * Aufruf (auf dem VPS im App-Ordner, mit .env):
 *   node tools/pregen-tts.js              # generieren
 *   node tools/pregen-tts.js --dry-run    # nur zählen / Kosten schätzen
 *   node tools/pregen-tts.js --limit=20   # erste 20 fehlende Blöcke
 *
 * Cache-Key identisch zu server.js: sha256("v1|"+voice+"|"+model+"|"+text)
 */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { lessonBlocks } = require("./tts-blocks");

const ROOT = path.resolve(__dirname, "..");
const APP = path.join(ROOT, "protected", "app.html");
const AUDIO = path.join(ROOT, "audio");
const KARTE = path.join(AUDIO, "_karte.json");

// .env laden (ohne dotenv-Pflicht)
(function loadEnv() {
  const p = path.join(ROOT, ".env");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    if (process.env[m[1]]) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
      v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
})();

const TTS_KEY = process.env.ELEVENLABS_API_KEY || "";
const TTS_VOICE = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
const TTS_MODEL = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
const DRY = process.argv.includes("--dry-run");
const LIMIT = (() => {
  const a = process.argv.find((x) => x.startsWith("--limit="));
  return a ? parseInt(a.split("=")[1], 10) : 0;
})();
const CONCURRENCY = 2;
const DELAY_MS = 350;

function hashFor(model, text) {
  return crypto
    .createHash("sha256")
    .update("v1|" + TTS_VOICE + "|" + model + "|" + text, "utf8")
    .digest("hex");
}
function hashText(text) {
  return hashFor(TTS_MODEL, text);
}
/** Bereits bezahlt (aktuelles Modell, Multilingual oder Legacy) → nicht nochmal. */
function existingPath(text) {
  const candidates = [
    hashText(text),
    hashFor("eleven_multilingual_v2", text),
    crypto.createHash("sha256").update(text, "utf8").digest("hex"),
  ];
  for (const h of candidates) {
    const p = path.join(AUDIO, h + ".mp3");
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function loadModules() {
  const html = fs.readFileSync(APP, "utf8");
  const a = html.indexOf("const MODULES=");
  const i = html.indexOf("[", a);
  let depth = 0,
    end = -1;
  for (let k = i; k < html.length; k++) {
    if (html[k] === "[") depth++;
    else if (html[k] === "]") {
      depth--;
      if (!depth) {
        end = k;
        break;
      }
    }
  }
  return JSON.parse(html.slice(i, end + 1));
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function synthesize(text) {
  const r = await fetch(
    "https://api.elevenlabs.io/v1/text-to-speech/" +
      TTS_VOICE +
      "?output_format=mp3_44100_128",
    {
      method: "POST",
      headers: { "xi-api-key": TTS_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: TTS_MODEL,
        voice_settings: { stability: 0.55, similarity_boost: 0.75 },
      }),
    }
  );
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error("ElevenLabs " + r.status + " " + t.slice(0, 180));
  }
  return Buffer.from(await r.arrayBuffer());
}

async function main() {
  if (!DRY && !TTS_KEY) {
    console.error("ELEVENLABS_API_KEY fehlt in .env");
    process.exit(1);
  }
  if (!fs.existsSync(AUDIO)) fs.mkdirSync(AUDIO, { recursive: true });

  const mods = loadModules();
  const karte = fs.existsSync(KARTE) ? JSON.parse(fs.readFileSync(KARTE, "utf8")) : {};
  const jobs = [];
  let totalChars = 0;
  let have = 0;

  for (let i = 0; i < mods.length; i++) {
    const L = mods[i];
    const blocks = lessonBlocks(L.html || "");
    blocks.forEach((b, bi) => {
      if (!b.text || b.chars < 20) return;
      const h = hashText(b.text);
      const file = path.join(AUDIO, h + ".mp3");
      const prior = existingPath(b.text);
      if (prior) have++;
      else {
        totalChars += b.chars;
        jobs.push({
          index: i,
          block: bi,
          id: L.id || String(i),
          title: L.title || "",
          hash: h,
          text: b.text,
          chars: b.chars,
          file,
        });
      }
      karte[h] = {
        lektion: String(i),
        id: L.id || null,
        block: bi,
        titel: L.title || "",
        zeichen: b.chars,
        voice: TTS_VOICE,
        model: TTS_MODEL,
        reused: prior && prior !== file ? path.basename(prior) : null,
      };
    });
  }

  console.log("modules", mods.length);
  console.log("already_cached", have);
  console.log("to_generate", jobs.length);
  console.log("chars_missing", totalChars);
  console.log("est_credits_approx", Math.round(totalChars)); // 1 credit ≈ 1 char typical
  console.log("voice", TTS_VOICE, "model", TTS_MODEL);

  fs.writeFileSync(KARTE, JSON.stringify(karte, null, 1), "utf8");

  if (DRY) {
    console.log("DRY-RUN — nichts generiert.");
    return;
  }

  const queue = LIMIT > 0 ? jobs.slice(0, LIMIT) : jobs;
  let ok = 0,
    fail = 0;
  let cursor = 0;

  async function worker(wid) {
    while (cursor < queue.length) {
      const j = queue[cursor++];
      const n = ok + fail + 1;
      process.stdout.write(
        `[${n}/${queue.length}] w${wid} L${j.index}/b${j.block} ${j.chars}c ${j.title.slice(0, 40)}… `
      );
      try {
        const buf = await synthesize(j.text);
        fs.writeFileSync(j.file, buf);
        ok++;
        console.log("ok", buf.length, "bytes");
      } catch (e) {
        fail++;
        console.log("FAIL", e.message);
        await sleep(2000);
      }
      await sleep(DELAY_MS);
    }
  }

  const workers = [];
  for (let w = 0; w < CONCURRENCY; w++) workers.push(worker(w));
  await Promise.all(workers);

  console.log("DONE ok=", ok, "fail=", fail, "mp3_total=", fs.readdirSync(AUDIO).filter((f) => f.endsWith(".mp3")).length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
