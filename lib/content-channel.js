/**
 * Signierter Content-Pull: ersetzt nur content/ (und optional content/forms, content/zahlen),
 * nie brand/ oder data/.
 *
 * Erwartetes Manifest (JSON) unter CONTENT_CHANNEL_URL:
 * {
 *   "version": "2026.08.07",
 *   "files": [
 *     { "path": "forms/foo.json", "sha256": "...", "url": "https://..." }
 *   ],
 *   "signature": "<base64 ed25519 über canonical JSON ohne signature>"
 * }
 *
 * Env:
 *   CONTENT_CHANNEL_URL  — Manifest-URL
 *   CONTENT_PUBKEY       — Ed25519 public key (base64 oder hex)
 *   TENANT_ID            — optional, erscheint im Health
 */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const https = require("https");
const http = require("http");

const ROOT = path.join(__dirname, "..");
const CONTENT_DIR = path.join(ROOT, "content");
const VERSION_FILE = path.join(CONTENT_DIR, ".content-version");
const BRAND_DIR = path.join(ROOT, "brand");
const DATA_DIR = path.join(ROOT, "data");

function readContentVersion() {
  try {
    return fs.readFileSync(VERSION_FILE, "utf8").trim();
  } catch {
    return "0";
  }
}

function readAppVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    return pkg.version || "0";
  } catch {
    return "0";
  }
}

function readBrandVersion() {
  try {
    const md = fs.readFileSync(path.join(BRAND_DIR, "brand.md"), "utf8");
    const m = md.match(/^version:\s*(.+)$/m);
    if (m) return m[1].trim();
    const st = fs.statSync(path.join(BRAND_DIR, "brand.md"));
    return String(Math.floor(st.mtimeMs));
  } catch {
    return "0";
  }
}

function healthMeta() {
  return {
    tenant_id: process.env.TENANT_ID || "default",
    contentVersion: readContentVersion(),
    appVersion: readAppVersion(),
    brandVersion: readBrandVersion(),
    contentChannelConfigured: !!(process.env.CONTENT_CHANNEL_URL && process.env.CONTENT_PUBKEY),
  };
}

function fetchUrl(url, redirectLeft) {
  redirectLeft = redirectLeft == null ? 5 : redirectLeft;
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("https") ? https : http;
    const req = lib.get(url, { timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        if (redirectLeft <= 0) return reject(new Error("too many redirects"));
        res.resume();
        return resolve(fetchUrl(res.headers.location, redirectLeft - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error("HTTP " + res.statusCode + " for " + url));
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout " + url));
    });
  });
}

function sha256hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function verifyManifest(manifest, pubkeyRaw) {
  if (!manifest || typeof manifest !== "object") throw new Error("invalid manifest");
  const sig = manifest.signature;
  if (!sig) throw new Error("manifest missing signature");
  const clone = { ...manifest };
  delete clone.signature;
  const payload = Buffer.from(JSON.stringify(clone), "utf8");
  const raw = String(pubkeyRaw || "").trim();
  let key;
  if (raw.includes("BEGIN PUBLIC KEY")) {
    key = crypto.createPublicKey(raw);
  } else {
    let keyBuf;
    if (/^[0-9a-fA-F]+$/.test(raw) && raw.length === 64) keyBuf = Buffer.from(raw, "hex");
    else keyBuf = Buffer.from(raw, "base64");
    if (keyBuf.length !== 32) throw new Error("CONTENT_PUBKEY muss 32-Byte Ed25519 (base64/hex) oder PEM sein");
    key = crypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from("302a300506032b6570032100", "hex"),
        keyBuf,
      ]),
      format: "der",
      type: "spki",
    });
  }
  const ok = crypto.verify(null, payload, key, Buffer.from(sig, "base64"));
  if (!ok) throw new Error("invalid content signature");
  return clone;
}

function safeContentPath(rel) {
  const clean = String(rel || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\.\./g, "");
  if (!clean || clean.startsWith("brand/") || clean.startsWith("data/")) {
    throw new Error("forbidden path: " + rel);
  }
  const abs = path.join(CONTENT_DIR, clean);
  if (!abs.startsWith(CONTENT_DIR)) throw new Error("path escape: " + rel);
  return { abs, clean };
}

async function pullContent(opts) {
  opts = opts || {};
  const url = opts.url || process.env.CONTENT_CHANNEL_URL;
  const pubkey = opts.pubkey || process.env.CONTENT_PUBKEY;
  if (!url) throw new Error("CONTENT_CHANNEL_URL nicht gesetzt");
  if (!pubkey) throw new Error("CONTENT_PUBKEY nicht gesetzt");

  // Guard: never touch brand/data
  if (!fs.existsSync(BRAND_DIR)) fs.mkdirSync(BRAND_DIR, { recursive: true });
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(CONTENT_DIR, { recursive: true });

  const raw = await fetchUrl(url);
  let manifest;
  try {
    manifest = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new Error("Manifest ist kein gültiges JSON");
  }
  const body = verifyManifest(manifest, pubkey);
  const files = Array.isArray(body.files) ? body.files : [];
  if (!files.length) throw new Error("Manifest enthält keine Dateien");

  const staging = path.join(CONTENT_DIR, ".staging-" + Date.now());
  fs.mkdirSync(staging, { recursive: true });

  try {
    for (const f of files) {
      if (!f.path || !f.url || !f.sha256) throw new Error("file entry incomplete");
      const { abs: finalAbs, clean } = safeContentPath(f.path);
      const buf = await fetchUrl(f.url);
      const hash = sha256hex(buf);
      if (hash !== String(f.sha256).toLowerCase()) {
        throw new Error("Hash-Mismatch: " + clean);
      }
      const stageAbs = path.join(staging, clean);
      fs.mkdirSync(path.dirname(stageAbs), { recursive: true });
      fs.writeFileSync(stageAbs, buf);
      // remember final
      f._finalAbs = finalAbs;
      f._stageAbs = stageAbs;
    }

    // Atomic-ish swap: write each file from staging
    for (const f of files) {
      fs.mkdirSync(path.dirname(f._finalAbs), { recursive: true });
      fs.copyFileSync(f._stageAbs, f._finalAbs);
    }

    const version = String(body.version || Date.now());
    fs.writeFileSync(VERSION_FILE, version, "utf8");

    return {
      ok: true,
      version,
      files: files.length,
      contentVersion: version,
    };
  } finally {
    try {
      fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

module.exports = {
  CONTENT_DIR,
  healthMeta,
  readContentVersion,
  pullContent,
  verifyManifest,
};
