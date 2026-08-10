/**
 * White-Label Brand-Pack: brand/brand.md + logo.* (oder tenants/<id>/)
 * Content-Updates dürfen brand/ / tenants/ nie überschreiben.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");
const BRAND_DIR = path.join(ROOT, "brand");
const LOCAL_OVERRIDES = path.join(ROOT, "data", "brand-local.json");

const DEFAULTS = {
  name: "vbv",
  claim: "Prüfungsvorbereitung",
  primary: "#141824",
  accent: "#8FE05A",
  ink: "#141824",
  muted: "#8A90A2",
  bg: "#F7F8FA",
  email: "",
  phone: "",
  domain: "",
  footer: "",
  tenant_id: "default",
  form_hint: "",
  signature_default: "",
  /* Login-Hero (optional, tenant-spezifisch) */
  login_eyebrow: "",
  login_title: "",
  login_emphasis: "",
  login_lead: "",
  login_h2_1: "",
  login_h2_2: "",
  login_h2_3: "",
  login_p1: "",
  login_p2: "",
  login_p3: "",
  login_points: "",
  login_wish: "",
};

function parseBrandMd(raw) {
  const out = { ...DEFAULTS };
  String(raw || "")
    .split(/\r?\n/)
    .forEach((line) => {
      const m = line.match(/^\s*([a-zA-Z0-9_]+)\s*:\s*(.+?)\s*$/);
      if (!m) return;
      const key = m[1].toLowerCase();
      let val = m[2].trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      val = val.replace(/\\n/g, "\n");
      if (key in DEFAULTS) out[key] = val;
    });
  return out;
}

function resolveBrandDir(brandDir) {
  if (!brandDir) return BRAND_DIR;
  const abs = path.isAbsolute(brandDir) ? brandDir : path.join(ROOT, brandDir);
  if (!abs.startsWith(ROOT)) return BRAND_DIR;
  return abs;
}

function findLogo(brandDir) {
  const dir = resolveBrandDir(brandDir);
  for (const name of ["logo.svg", "logo.png", "logo.webp", "logo.jpg", "logo.jpeg"]) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return { path: p, name, mime: mimeFor(name) };
  }
  return null;
}

function mimeFor(name) {
  if (/\.svg$/i.test(name)) return "image/svg+xml";
  if (/\.png$/i.test(name)) return "image/png";
  if (/\.webp$/i.test(name)) return "image/webp";
  return "image/jpeg";
}

function localOverridesPath(tenantId) {
  if (!tenantId || tenantId === "default" || tenantId === "agenticit-default" || tenantId === "agenticit") {
    return LOCAL_OVERRIDES;
  }
  return path.join(ROOT, "data", "brand-local-" + tenantId + ".json");
}

function loadLocalOverrides(tenantId) {
  try {
    return JSON.parse(fs.readFileSync(localOverridesPath(tenantId), "utf8"));
  } catch {
    return {};
  }
}

function saveLocalOverrides(obj, tenantId) {
  const p = localOverridesPath(tenantId);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2), "utf8");
}

function brandVersion(pack, brandDir) {
  const logo = findLogo(brandDir);
  const h = crypto.createHash("sha256");
  h.update(JSON.stringify(pack));
  if (logo) h.update(fs.readFileSync(logo.path));
  return h.digest("hex").slice(0, 12);
}

function loadBrand(brandDir) {
  const dir = resolveBrandDir(brandDir);
  fs.mkdirSync(dir, { recursive: true });
  const mdPath = path.join(dir, "brand.md");
  let base = { ...DEFAULTS };
  if (fs.existsSync(mdPath)) {
    base = parseBrandMd(fs.readFileSync(mdPath, "utf8"));
  }
  const local = loadLocalOverrides(base.tenant_id);
  const pack = { ...base, ...pickLocal(local) };
  const logo = findLogo(dir);
  const ver = brandVersion(pack, dir);
  return {
    ...pack,
    logoUrl: logo ? "/api/brand/logo?v=" + ver : null,
    hasLogo: !!logo,
    version: ver,
    brandDir: path.relative(ROOT, dir).replace(/\\/g, "/") || "brand",
    cssVars: {
      "--brand": pack.primary,
      "--c-carbon": pack.primary,
      "--navy": pack.primary,
      "--grad-deep": pack.primary,
      "--lime": pack.accent,
      "--accent": pack.accent,
      "--c-lime": pack.accent,
      "--c-smaragd": pack.accent,
      "--c-smaragd-text": pack.accent,
      "--ink": pack.ink,
      "--muted": pack.muted,
      "--bg": pack.bg,
      "--c-ink": pack.ink,
      "--c-muted": pack.muted,
      "--lime-ink": "#122400",
      "--c-lime-ink": "#122400",
      "--grad": "linear-gradient(135deg," + pack.accent + ",color-mix(in srgb," + pack.accent + " 72%," + pack.primary + "))",
      "--accent-soft": "color-mix(in srgb," + pack.accent + " 16%, white)",
      "--accent-hover": pack.primary,
      "--ok": pack.accent,
      "--ok-soft": "color-mix(in srgb," + pack.accent + " 14%, white)",
    },
  };
}

function pickLocal(local) {
  const allow = [
    "name",
    "form_hint",
    "signature_default",
    "phone",
    "email",
    "footer",
    "claim",
  ];
  const out = {};
  allow.forEach((k) => {
    if (local[k] != null && String(local[k]).trim() !== "") out[k] = String(local[k]).trim();
  });
  return out;
}

/** Super-Admin: schreibt brand.md (+ optional Logo-Buffer). */
function writeBrandPack(fields, logoFile, brandDir) {
  const dir = resolveBrandDir(brandDir);
  fs.mkdirSync(dir, { recursive: true });
  const cur = loadBrand(dir);
  const next = { ...DEFAULTS };
  Object.keys(DEFAULTS).forEach((k) => {
    if (fields[k] != null) next[k] = String(fields[k]).trim();
    else next[k] = cur[k] != null ? cur[k] : DEFAULTS[k];
  });
  const lines = [
    "# Brand Pack — White-Label Tenant",
    "",
    ...Object.keys(DEFAULTS).map((k) => k + ": " + (next[k] || "")),
    "",
  ];
  fs.writeFileSync(path.join(dir, "brand.md"), lines.join("\n"), "utf8");
  if (logoFile && logoFile.buffer && logoFile.filename) {
    const ext = path.extname(logoFile.filename).toLowerCase() || ".png";
    const safe = [".svg", ".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".png";
    for (const name of ["logo.svg", "logo.png", "logo.webp", "logo.jpg", "logo.jpeg"]) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    fs.writeFileSync(path.join(dir, "logo" + safe), logoFile.buffer);
  }
  return loadBrand(dir);
}

/** Admin / VL / VKL: nur lokale Overrides. */
function writeLocalBrand(fields, tenantId) {
  const cur = loadLocalOverrides(tenantId);
  const next = { ...cur, ...pickLocal(fields || {}) };
  saveLocalOverrides(next, tenantId);
  return loadBrand(fields && fields.brandDir);
}

function logoBuffer(brandDir) {
  const logo = findLogo(brandDir);
  if (!logo) return null;
  return { buffer: fs.readFileSync(logo.path), mime: logo.mime, name: logo.name };
}

module.exports = {
  BRAND_DIR,
  loadBrand,
  writeBrandPack,
  writeLocalBrand,
  logoBuffer,
  DEFAULTS,
  resolveBrandDir,
};
