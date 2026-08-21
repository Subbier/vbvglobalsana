// vbv.gs-academy.ch — Lernplattform Global Sana: Login + Stripe-Abo + Zugangsschranke
// Ein Container, kein Postgres/Redis. Nutzerdaten in data/users.json (Volume).
// Keys/Secrets NUR aus .env. Keine Klartext-Passwörter gespeichert (bcrypt-Hash).
require("dotenv").config();
const express = require("express");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookie = require("cookie");
const Stripe = require("stripe");
const brandLib = require("./lib/brand");
const formsLib = require("./lib/forms");
const contentChannel = require("./lib/content-channel");
const tenantsLib = require("./lib/tenants");

const stripe = Stripe(process.env.STRIPE_SECRET_KEY || "");
const app = express();
const DOMAIN = process.env.PUBLIC_URL || "https://vbv.gs-academy.ch";
const JWT_SECRET = process.env.JWT_SECRET || "bitte-in-env-setzen";

try {
  tenantsLib.ensure();
  tenantsLib.writeTraefikDynamic();
} catch (e) { console.warn("tenants seed", e.message); }

function reqHost(req) {
  return String((req && req.headers && req.headers.host) || "")
    .split(":")[0]
    .toLowerCase()
    .trim();
}
function publicUrlFor(req) {
  const host = reqHost(req);
  if (!host || host === "localhost" || host === "127.0.0.1") return DOMAIN;
  return "https://" + host;
}
function tenantFor(req) {
  return tenantsLib.tenantByHost(reqHost(req));
}
function brandFor(req) {
  const t = tenantFor(req);
  return brandLib.loadBrand(tenantsLib.brandDirForTenant(t));
}

/** HTML escapen für Attribute. */
function escAttr(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Brand serverseitig in HTML injizieren — verhindert Flash des Default-Logos
 * (vbv/AgenticIT), bevor /api/brand im Browser läuft.
 */
function injectBrandIntoHtml(html, brand, kind) {
  if (!html || !brand) return html;
  const json = JSON.stringify(brand).replace(/</g, "\\u003c");
  const primary = brand.primary || "#141824";
  const accent = brand.accent || "#8FE05A";
  const ink = brand.ink || "#141824";
  const muted = brand.muted || "#8A90A2";
  const bg = brand.bg || "#F7F8FA";
  const boot =
    "<style id=\"brand-boot\">:root{" +
    "--navy:" + primary + ";--brand:" + primary + ";--grad-deep:" + primary + ";" +
    "--c-carbon:" + primary + ";--accent-hover:" + primary + ";" +
    "--lime:" + accent + ";--accent:" + accent + ";--c-lime:" + accent + ";" +
    "--c-smaragd:" + accent + ";--c-smaragd-text:" + accent + ";--ok:" + accent + ";" +
    "--lime-ink:#122400;--c-lime-ink:#122400;" +
    "--grad:linear-gradient(135deg," + accent + ",color-mix(in srgb," + accent + " 72%," + primary + "));" +
    "--accent-soft:color-mix(in srgb," + accent + " 16%,white);" +
    "--ok-soft:color-mix(in srgb," + accent + " 14%,white);" +
    "--ink:" + ink + ";--muted:" + muted + ";--bg:" + bg + ";--c-ink:" + ink + ";--c-muted:" + muted +
    "}" +
    /* Cockpit/Nullserie-Tokens an Kundenfarben binden */
    ".ckp{--c-lime:var(--lime);--c-lime-ink:var(--lime-ink);--c-smaragd:var(--accent);--c-smaragd-text:var(--accent);--c-carbon:var(--navy);--c-panel:color-mix(in srgb,var(--navy) 88%,black);--c-ink:var(--ink);--c-muted:var(--muted)}" +
    ".nswrap{--lime:var(--lime);--accent:var(--accent);--navy:var(--navy)}" +
    "</style>" +
    "<script>window.__BRAND__=" + json + ";</script>";
  if (html.includes("</head>")) html = html.replace("</head>", boot + "</head>");
  else html = boot + html;

  if (brand.name) {
    if (kind === "login") {
      html = html.replace(/<title>[^<]*<\/title>/i, "<title>Anmelden — " + escAttr(brand.name) + "</title>");
    } else {
      html = html.replace(/<title>[^<]*<\/title>/i, "<title>" + escAttr(brand.name) + " — Prüfungsvorbereitung</title>");
    }
  }

  if (kind === "app" && brand.logoUrl) {
    html = html.replace(
      /<a class="brand" id="topBrand"[^>]*>[\s\S]*?<\/a>/,
      '<a class="brand has-wordmark brand-ready" id="topBrand" onclick="go(\'cockpit\');closeNav()" title="Zum Cockpit">' +
        '<span class="logo has-img" id="topBrandLogo" aria-hidden="false">' +
        '<img src="' + escAttr(brand.logoUrl) + '" alt="' + escAttr(brand.name || "Logo") + '">' +
        "</span>" +
        '<div><b id="topBrandName"></b><small id="topBrandClaim"></small></div></a>'
    );
  } else if (kind === "login" && brand.logoUrl) {
    html = html.replace(
      /<a class="brand" id="topBrand"[^>]*>[\s\S]*?<\/a>/,
      '<a class="brand has-logo brand-ready" id="topBrand" href="/login.html">' +
        '<img class="brand-logo" id="topBrandLogo" src="' + escAttr(brand.logoUrl) + '" alt="' + escAttr(brand.name || "Logo") + '" style="display:block">' +
        '<span class="brand-text" id="topBrandText" style="display:none">' +
        '<b id="topBrandName"></b><small id="topBrandClaim"></small></span></a>'
    );
  }
  return html;
}

function sendBrandedHtml(req, res, filePath, kind) {
  try {
    let html = fs.readFileSync(filePath, "utf8");
    html = injectBrandIntoHtml(html, brandFor(req), kind);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (e) {
    console.error("branded html", e.message);
    res.sendFile(filePath);
  }
}

// Cookies sind host-only (kein Domain=), damit Login auf Kunden-Subdomains
// (z. B. vbv.v3i.ch) funktioniert — nicht nur auf .agenticit.ch.
const IS_LOCAL = (() => {
  try {
    const u = new URL(DOMAIN);
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch (e) { return false; }
})();
function cookieOpts(req, extra) {
  const host = reqHost(req);
  const local = IS_LOCAL || host === "localhost" || host === "127.0.0.1";
  const basis = local
    ? { httpOnly: true, secure: false, sameSite: "lax", path: "/" }
    : { httpOnly: true, secure: true, sameSite: "lax", path: "/" };
  // Absichtlich keine cookie.domain — Browser bindet an den genauen Host.
  return Object.assign({}, basis, extra || {});
}
const DB = path.join(__dirname, "data", "users.json");

// ── Pakete & Preise ───────────────────────────────────────────────────────
// Vier Stripe-Preis-IDs aus deinem Stripe-Dashboard (je Paket ein Monats- und Jahrespreis).
const PRICES = {
  starter: { month: process.env.STRIPE_PRICE_STARTER_MONTH || "", year: process.env.STRIPE_PRICE_STARTER_YEAR || "" },
  pro:     { month: process.env.STRIPE_PRICE_PRO_MONTH || "",     year: process.env.STRIPE_PRICE_PRO_YEAR || "" },
};
// Rückwärts: Preis-ID -> {plan, interval}, damit der Webhook das Paket erkennt.
const PRICE_PLAN = {};
[["starter", "month"], ["starter", "year"], ["pro", "month"], ["pro", "year"]].forEach(([plan, interval]) => {
  const id = PRICES[plan][interval]; if (id) PRICE_PLAN[id] = { plan, interval };
});
function planFromSub(sub) {
  try { const id = sub.items.data[0].price.id; return PRICE_PLAN[id] || { plan: "starter", interval: "month" }; }
  catch (e) { return { plan: "starter", interval: "month" }; }
}
function planOf(u) { return isActive(u) ? (u.sub.plan || "starter") : "free"; }

// ── Mini-Datenbank (JSON) ─────────────────────────────────────────────────
function load() { try { return JSON.parse(fs.readFileSync(DB, "utf8")); } catch { return {}; } }
function save(d) { fs.mkdirSync(path.dirname(DB), { recursive: true }); fs.writeFileSync(DB, JSON.stringify(d, null, 2)); }
function getUser(email) { return load()[(email || "").toLowerCase()]; }
function setUser(email, obj) { const d = load(); d[email.toLowerCase()] = obj; save(d); }

// ── Auth-Helfer ───────────────────────────────────────────────────────────
function sign(email) { return jwt.sign({ email: email.toLowerCase() }, JWT_SECRET, { expiresIn: "30d" }); }
function authFromReq(req) {
  try {
    const c = cookie.parse(req.headers.cookie || "");
    if (!c.vbv_token) return null;
    return jwt.verify(c.vbv_token, JWT_SECRET).email;
  } catch { return null; }
}
function isActive(u) {
  if (!(u && u.sub && u.sub.active)) return false;
  if (u.sub.status === "trial" && u.sub.trialEnd && Date.now() > u.sub.trialEnd) return false;
  return true;
}
const TRIAL_MODE = process.env.TRIAL_MODE !== "0"; // Probemonat: jedes Paket 30 Tage gratis, keine Kreditkarte
const INVITE_ONLY = (process.env.INVITE_ONLY || "true").toLowerCase() !== "false";

// ── Rollen / Teams / Einladungen ──────────────────────────────────────────
const crypto = require("crypto");
const SUPERADMINS = (process.env.SUPERADMINS || "sr@agenticit.ch").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
const ROOT_ADMIN = (process.env.ROOT_ADMIN || "sr@agenticit.ch").toLowerCase();
const BRANCHES = ["Krankenzusatz", "Allbranche", "Leben", "Nichtleben"];

// ── Firmen-Hierarchie ─────────────────────────────────────────────────────
// Eine Firma ist am Firmen-Admin (role "admin") verankert: company = Name,
// alle Mitarbeitenden hängen über teamId am Admin. Neu trägt jedes Team-
// mitglied eine Position und einen Vorgesetzten (reportsTo):
//   Vertriebsleiter -> Firmen-Admin, Verkaufsleiter -> Vertriebsleiter,
//   Berater -> Verkaufsleiter.
const POSITIONS = ["vertriebsleiter", "verkaufsleiter", "berater"];
const POSITION_LABEL = { vertriebsleiter: "Vertriebsleiter", verkaufsleiter: "Verkaufsleiter", berater: "Berater" };
const POSITION_PARENT = { vertriebsleiter: null, verkaufsleiter: "vertriebsleiter", berater: "verkaufsleiter" };
const TEAM_LIMIT = parseInt(process.env.TEAM_LIMIT || "25", 10) || 25;
// Prüft Position und Vorgesetzten für ein Teammitglied. teamId = Login des
// Firmen-Admins. Liefert { position, reportsTo } oder { error }.
function checkHierarchy(users, teamId, position, reportsTo, selfLogin) {
  position = (position || "berater").toString().toLowerCase().trim();
  if (!POSITIONS.includes(position)) return { error: "Ungültige Position." };
  reportsTo = (reportsTo || "").toString().toLowerCase().trim();
  if (position === "vertriebsleiter") {
    reportsTo = teamId; // Vorgesetzter ist immer der Firmen-Admin
  } else {
    const need = POSITION_PARENT[position];
    if (!reportsTo) return { error: "Bitte den Vorgesetzten angeben (" + POSITION_LABEL[need] + ")." };
    if (selfLogin && reportsTo === selfLogin) return { error: "Man kann nicht sein eigener Vorgesetzter sein." };
    const chef = users[reportsTo];
    if (!chef || chef.role !== "employee" || chef.teamId !== teamId) return { error: "Vorgesetzter nicht im selben Team gefunden." };
    if ((chef.position || "berater") !== need) return { error: "Der Vorgesetzte muss die Position " + POSITION_LABEL[need] + " haben." };
  }
  return { position, reportsTo };
}
// VL/VKL dürfen im eigenen Team User verwalten (nicht Admin/Superadmin-Rechte).
function leadPositionOf(email, u) {
  u = u || getUser(email);
  if (!u || u.role !== "employee") return null;
  const p = (u.position || "").toString().toLowerCase().trim();
  return (p === "vertriebsleiter" || p === "verkaufsleiter") ? p : null;
}
function requireTeamManager(req, res) {
  const email = authFromReq(req);
  if (!email) { res.status(401).json({ error: "Bitte zuerst einloggen." }); return null; }
  const role = roleOf(email);
  if (role === "superadmin" || role === "admin") return { email, role, kind: "admin" };
  const pos = leadPositionOf(email);
  if (pos) {
    const u = getUser(email) || {};
    return { email, role: "employee", kind: "lead", position: pos, teamId: (u.teamId || "").toLowerCase() };
  }
  res.status(403).json({ error: "Keine Berechtigung." });
  return null;
}
// Darf ein VL/VKL Ziel-Login verwalten (Passwort/Bearbeiten/Löschen)?
function canLeadManage(callerLogin, callerPos, targetLogin, targetUser) {
  if (!targetUser || targetUser.role !== "employee") return false;
  if ((targetLogin || "").toLowerCase() === (callerLogin || "").toLowerCase()) return false;
  const caller = getUser(callerLogin);
  if (!caller || !caller.teamId || targetUser.teamId !== caller.teamId) return false;
  const tPos = (targetUser.position || "berater").toLowerCase();
  if (callerPos === "vertriebsleiter") return tPos === "verkaufsleiter" || tPos === "berater";
  if (callerPos === "verkaufsleiter") {
    return tPos === "berater" && (targetUser.reportsTo || "").toLowerCase() === callerLogin.toLowerCase();
  }
  return false;
}
// Alle Nachfahren unter rootLogin im Team (für die eingeschränkte Team-Liste).
function teamDescendants(users, rootLogin, teamId) {
  const byBoss = {};
  Object.keys(users).forEach(k => {
    const u = users[k];
    if (!u || u.role !== "employee" || u.teamId !== teamId) return;
    const b = (u.reportsTo || "").toLowerCase();
    (byBoss[b] = byBoss[b] || []).push(k);
  });
  const out = [];
  const seen = new Set();
  function walk(boss) {
    (byBoss[boss] || []).forEach(k => {
      if (seen.has(k)) return;
      seen.add(k);
      out.push(k);
      walk(k);
    });
  }
  walk((rootLogin || "").toLowerCase());
  return out;
}
const INV = path.join(__dirname, "data", "invites.json");
function loadInv() { try { return JSON.parse(fs.readFileSync(INV, "utf8")); } catch { return {}; } }
function saveInv(d) { fs.mkdirSync(path.dirname(INV), { recursive: true }); fs.writeFileSync(INV, JSON.stringify(d, null, 2)); }

// ── Lernfortschritt (data/progress.json) ──────────────────────────────────
// Schlanke Ablage je Login: gelesene Lektionsindizes, beste Nullserien-
// Ergebnisse je Serien-ID, Lerntage (für die Lernserie/"Streak") und der
// Zeitpunkt der letzten Aktivität. Keine Antwort-für-Antwort-Historie.
const PROGRESS_DB = path.join(__dirname, "data", "progress.json");
const TOTAL_LESSONS = parseInt(process.env.TOTAL_LESSONS || "132", 10) || 132;
const NS_PASS_PCT = parseInt(process.env.NS_PASS_PCT || "60", 10) || 60;
function loadProgress() { try { return JSON.parse(fs.readFileSync(PROGRESS_DB, "utf8")); } catch { return {}; } }
function saveProgress(d) { fs.mkdirSync(path.dirname(PROGRESS_DB), { recursive: true }); fs.writeFileSync(PROGRESS_DB, JSON.stringify(d, null, 2)); }
function getProgressRow(login) { const d = loadProgress(); return d[(login || "").toLowerCase()] || { read: [], nsbest: {}, days: [], lastActive: null }; }

// Nur ganze, plausible Lektionsindizes übernehmen (0 .. 1999), dedupliziert.
function sanitizeReadArr(arr) {
  if (!Array.isArray(arr)) return [];
  const out = new Set();
  arr.forEach(x => { const n = parseInt(x, 10); if (Number.isInteger(n) && n >= 0 && n < 2000) out.add(n); });
  return Array.from(out).sort((a, b) => a - b).slice(0, 2000);
}
// Nullserien-Ergebnisse: Serien-ID (kurzer String) -> Prozentwert 0..100.
function sanitizeNsbest(obj) {
  const out = {};
  if (!obj || typeof obj !== "object") return out;
  Object.keys(obj).slice(0, 300).forEach(k => {
    const id = String(k).slice(0, 80).trim(); if (!id) return;
    let v = Number(obj[k]); if (!Number.isFinite(v)) return;
    v = Math.max(0, Math.min(100, Math.round(v)));
    out[id] = v;
  });
  return out;
}
// Lernserie ("Streak"): läuft rückwärts ab heute (oder gestern, solange der
// heutige Tag noch nicht vorbei ist) durch die gespeicherten Lerntage, bis
// ein Tag fehlt. Datumsangaben als "YYYY-MM-DD" (UTC), wie sie beim
// Zusammenführen auch geschrieben werden.
function computeStreak(days) {
  if (!Array.isArray(days) || !days.length) return 0;
  const set = new Set(days);
  const DAY = 86400000;
  const dstr = d => d.toISOString().slice(0, 10);
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  let cursor;
  if (set.has(dstr(today))) cursor = today;
  else if (set.has(dstr(new Date(today.getTime() - DAY)))) cursor = new Date(today.getTime() - DAY);
  else return 0;
  let streak = 0;
  while (set.has(dstr(cursor))) { streak++; cursor = new Date(cursor.getTime() - DAY); }
  return streak;
}
// Abgeleitete Kennzahlen aus einer Fortschritts-Zeile — exakt die Feldnamen,
// die das Cockpit (cockpit.js) erwartet.
function progressStats(row) {
  row = row || {};
  const read = Array.isArray(row.read) ? row.read : [];
  const nsbest = (row.nsbest && typeof row.nsbest === "object") ? row.nsbest : {};
  const vals = Object.keys(nsbest).map(k => nsbest[k]).filter(v => typeof v === "number" && Number.isFinite(v));
  const best = vals.length ? Math.max.apply(null, vals) : null;
  const passed = vals.filter(v => v >= NS_PASS_PCT).length;
  const pct = TOTAL_LESSONS > 0 ? Math.min(100, Math.round(read.length / TOTAL_LESSONS * 100)) : 0;
  return {
    progressPct: pct,
    progressRead: read.length,
    bestNs: best,
    nsBestanden: passed,
    lastActive: row.lastActive || null,
    streak: computeStreak(row.days || [])
  };
}
// Zusammenführen, nie überschreiben: gelesene Lektionen werden vereinigt,
// bei Nullserien gewinnt der höhere Prozentwert. So geht nichts verloren,
// wenn dieselbe Person auf zwei Geräten lernt.
function mergeProgress(login, incomingRead, incomingNsbest) {
  const d = loadProgress();
  const key = login.toLowerCase();
  const cur = d[key] || { read: [], nsbest: {}, days: [], lastActive: null };
  const readSet = new Set(Array.isArray(cur.read) ? cur.read : []);
  sanitizeReadArr(incomingRead).forEach(n => readSet.add(n));
  const nsbest = Object.assign({}, (cur.nsbest && typeof cur.nsbest === "object") ? cur.nsbest : {});
  const inNs = sanitizeNsbest(incomingNsbest);
  Object.keys(inNs).forEach(k => { if (!(k in nsbest) || inNs[k] > nsbest[k]) nsbest[k] = inNs[k]; });
  const days = Array.isArray(cur.days) ? cur.days.slice() : [];
  const today = new Date().toISOString().slice(0, 10);
  if (!days.includes(today)) days.push(today);
  const trimmedDays = Array.from(new Set(days)).sort().slice(-400);
  const row = {
    read: Array.from(readSet).sort((a, b) => a - b),
    nsbest,
    days: trimmedDays,
    lastActive: new Date().toISOString(),
  };
  if (cur.resetAt) row.resetAt = cur.resetAt;
  d[key] = row;
  saveProgress(d);
  return row;
}
// isSuper: Superadmin ist, wer (a) in der Umgebungsvariable SUPERADMINS steht,
// (b) der fest verdrahtete ROOT_ADMIN ist (immer, unabhängig von allem anderen),
// oder (c) in der Benutzerdatei die Rolle "superadmin" trägt. Punkt (c) ist neu:
// vorher musste ein Superadmin zwingend aus der Umgebungsvariable kommen, was
// einen Neustart des Prozesses erforderte, um jemanden neu zu Superadmin zu
// machen. Jetzt reicht das händische Anlegen/Bearbeiten eines Kontos.
function isSuper(email, u) {
  email = (email || "").toLowerCase();
  if (!email) return false;
  if (email === ROOT_ADMIN) return true;
  if (SUPERADMINS.includes(email)) return true;
  if (u === undefined) u = getUser(email);
  return !!(u && u.role === "superadmin");
}
function roleOf(email, u) { email = (email || "").toLowerCase(); u = u !== undefined ? u : getUser(email); if (isSuper(email, u)) return "superadmin"; return (u && u.role) || "user"; }
function entitlementsFor(email, u) {
  email = (email || "").toLowerCase();
  u = u !== undefined ? u : (getUser(email) || {});
  if (isSuper(email, u)) return BRANCHES.slice();
  if (u.role === "admin") return Array.isArray(u.entitlements) ? u.entitlements.slice() : BRANCHES.slice();
  if (u.role === "employee") { const a = getUser(u.teamId); return (a && Array.isArray(a.entitlements)) ? a.entitlements.slice() : []; }
  return null; // null = keine Einschränkung (Selbstzahler)
}
function newToken() { return crypto.randomBytes(24).toString("hex"); }
function cleanTeamCfg(c) {
  c = c || {};
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  return {
    months: s(c.months, 10),
    window: s(c.window, 120),
    gam: c.gam !== false,
    coach: c.coach !== false,
    extras: (Array.isArray(c.extras) ? c.extras : []).filter(x => ["Verkaufstraining", "Telefonie-Training", "Refresher"].includes(x)),
    notes: s(c.notes, 300)
  };
}
let mailer = null;
(function () {
  try {
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD) {
      const nm = require("nodemailer");
      const port = +(process.env.SMTP_PORT || 587);
      mailer = nm.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } });
      console.log("Mailer aktiv über " + process.env.SMTP_HOST);
    } else { console.log("Mailer nicht konfiguriert – Einladungen nur als Kopier-Link."); }
  } catch (e) { console.error("Mailer init:", e.message); }
})();
const MAIL_FROM = process.env.MAIL_FROM || "Global Sana Lernplattform <info@globalsana.ch>";
function inviteLink(tok) { return DOMAIN + "/register.html?invite=" + tok; }
async function sendInvite(to, name, role, link) {
  if (!mailer) return false;
  const isAdmin = role === "admin";
  const subj = isAdmin ? "Ihre Admin-Einladung zu vbv.gs-academy.ch" : "Ihre Einladung zu vbv.gs-academy.ch";
  const html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#12162e;line-height:1.6">'
    + '<p>Hallo ' + (name || "") + ',</p>'
    + '<p>Sie wurden zu <b>vbv.gs-academy.ch</b> – der Vorbereitung auf die Schweizer VBV-Prüfung – eingeladen' + (isAdmin ? " (Rolle: Administrator)" : "") + '.</p>'
    + '<p>Bitte schliessen Sie Ihre Registrierung über folgenden Link ab:</p>'
    + '<p><a href="' + link + '" style="background:#0ea5e9;color:#fff;padding:11px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:700">Registrierung abschliessen</a></p>'
    + '<p style="font-size:13px;color:#64748b">Falls der Button nicht funktioniert, kopieren Sie diesen Link: ' + link + '</p>'
    + '<p style="font-size:12px;color:#94a3b8;margin-top:22px">Diese Einladung wurde von der Global Sana Lernplattform (vbv.gs-academy.ch) versendet. Wenn Sie sie nicht erwartet haben, ignorieren Sie diese E-Mail.</p></div>';
  try { await mailer.sendMail({ from: MAIL_FROM, to, subject: subj, html }); return true; }
  catch (e) { console.error("sendMail:", e.message); return false; }
}
function mailWrap(inner) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#12162e;line-height:1.6">'
    + inner
    + '<p style="font-size:12px;color:#94a3b8;margin-top:22px">Global Sana Lernplattform · vbv.gs-academy.ch</p></div>';
}
async function sendHtmlMail(to, subject, innerHtml) {
  if (!mailer) return false;
  try {
    await mailer.sendMail({ from: MAIL_FROM, to, subject, html: mailWrap(innerHtml) });
    return true;
  } catch (e) {
    console.error("sendMail:", e.message);
    return false;
  }
}
function escMail(s) {
  return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function sendWelcomeMail(email, firstName) {
  const hello = firstName ? ("Hallo " + escMail(firstName) + ",") : "Hallo,";
  return sendHtmlMail(
    email,
    "Dein Konto bei vbv.gs-academy.ch",
    "<p>" + hello + "</p>"
      + "<p>Dein Konto auf der Lernplattform der <b>Global Sana AG</b> ist eingerichtet.</p>"
      + "<p>Anmelden: <a href=\"" + DOMAIN + "/login.html\">" + DOMAIN + "/login.html</a></p>"
      + "<p>Passwort vergessen? Auf der Anmeldeseite kannst du es per E-Mail zurücksetzen.</p>"
  );
}
const RESET_DB = path.join(__dirname, "data", "password-resets.json");
const RESET_TTL_MS = 2 * 60 * 60 * 1000;
const resetHits = {};
function loadResets() { try { return JSON.parse(fs.readFileSync(RESET_DB, "utf8")); } catch { return {}; } }
function saveResets(d) { fs.mkdirSync(path.dirname(RESET_DB), { recursive: true }); fs.writeFileSync(RESET_DB, JSON.stringify(d, null, 2)); }
function resetKey(token) { return crypto.createHash("sha256").update(String(token || ""), "utf8").digest("hex"); }
function purgeResets(d) {
  const now = Date.now();
  Object.keys(d).forEach((k) => { if (!d[k] || !d[k].exp || d[k].exp < now) delete d[k]; });
  return d;
}
function requireRole(req, res, roles) {
  const email = authFromReq(req);
  if (!email) { res.status(401).json({ error: "Bitte zuerst einloggen." }); return null; }
  const role = roleOf(email);
  if (roles && !roles.includes(role)) { res.status(403).json({ error: "Keine Berechtigung." }); return null; }
  return { email, role };
}

// ── Stripe Webhook (RAW body, vor express.json) ───────────────────────────
app.post("/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) { return res.status(400).send("Webhook Error: " + err.message); }
  try {
    const setSub = (email, sub) => { const u = getUser(email) || { email: email.toLowerCase() }; const pp = planFromSub(sub); u.sub = { active: ["active", "trialing"].includes(sub.status), status: sub.status, plan: pp.plan, interval: pp.interval, customer: sub.customer, subscription: sub.id, current_period_end: sub.current_period_end }; setUser(email, u); };
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      const email = (s.customer_details && s.customer_details.email) || s.customer_email;
      if (s.subscription && email) setSub(email, await stripe.subscriptions.retrieve(s.subscription));
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      const cust = await stripe.customers.retrieve(sub.customer);
      if (cust && cust.email) {
        if (event.type === "customer.subscription.deleted") { const u = getUser(cust.email); if (u && u.sub) { u.sub.active = false; setUser(cust.email, u); } }
        else setSub(cust.email, sub);
      }
    }
    res.json({ received: true });
  } catch (e) { console.error(e); res.status(500).send("handler error"); }
});

app.use(express.json({ limit: "6mb" }));
app.use(express.urlencoded({ extended: true, limit: "6mb" }));

// CORS: Login-Maske auf vbv.app (Vercel) darf sich hier anmelden (mit Cookie)
const CORS_ORIGINS = (process.env.CORS_ORIGINS || "https://vbv.gs-academy.ch,https://globalsana.ch,https://www.globalsana.ch,https://agenticit.ch").split(",");
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && CORS_ORIGINS.includes(o)) {
    res.setHeader("Access-Control-Allow-Origin", o);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ── Registrierung ─────────────────────────────────────────────────────────
app.post("/api/register", async (req, res) => {
  const inv = req.body.invite ? loadInv()[req.body.invite] : null;
  // Zugang nur mit Einladung: ohne gültigen Token kein Konto.
  if (INVITE_ONLY && !inv) {
    return res.status(403).json({
      error: req.body.invite
        ? "Diese Einladung ist ungültig oder wurde bereits verwendet."
        : "Ein Konto kann nur über eine persönliche Einladung erstellt werden. Bitte wende dich an deine Ansprechperson."
    });
  }
  const email = inv ? inv.email.toLowerCase() : (req.body.email || "").trim().toLowerCase();
  const pw = req.body.password || "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "Ungültige E-Mail." });
  if (pw.length < 8) return res.status(400).json({ error: "Passwort mind. 8 Zeichen." });
  if (getUser(email)) return res.status(409).json({ error: "Konto existiert bereits. Bitte einloggen." });
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  const u = {
    email, passwordHash: await bcrypt.hash(pw, 10), createdAt: new Date().toISOString(),
    firstName: s(inv ? inv.firstName : req.body.firstName, 60), lastName: s(inv ? inv.lastName : req.body.lastName, 60),
    phone: s(req.body.phone, 40), company: s(req.body.company, 100),
    avatar: (req.body.avatar && /^data:image\//.test(req.body.avatar)) ? req.body.avatar.slice(0, 2500000) : "",
    sub: { active: false }
  };
  // Willkommens-Konfetti: neue Konten sehen beim ersten Einstieg ein
  // Willkommens-Overlay; Bestandskonten (ohne dieses Feld) nicht.
  u.welcomed = false;
  if (inv) {
    u.role = inv.role; u.invitedBy = inv.invitedBy;
    if (inv.role === "admin") { u.entitlements = Array.isArray(inv.entitlements) ? inv.entitlements : BRANCHES.slice(); if (inv.companyName) u.company = inv.companyName; if (inv.teamCfg) u.teamCfg = inv.teamCfg; }
    if (inv.role === "employee") {
      u.teamId = inv.teamId;
      if (inv.position) u.position = inv.position;
      if (inv.reportsTo) u.reportsTo = inv.reportsTo;
      const chef = getUser(inv.teamId);
      if (chef && chef.company && !u.company) u.company = chef.company;
    }
    u.sub = { active: true, status: "active", plan: "pro", interval: "company" };
  } else if (TRIAL_MODE) {
    const plan = ["free", "starter", "pro"].includes((req.body.plan || "").toLowerCase()) ? (req.body.plan || "").toLowerCase() : "pro";
    if (plan !== "free") u.sub = { active: true, status: "trial", plan, interval: "trial", trialEnd: Date.now() + 30 * 24 * 60 * 60 * 1000 };
  }
  setUser(email, u);
  if (inv) { const d = loadInv(); delete d[req.body.invite]; saveInv(d); }
  sendWelcomeMail(email, u.firstName).catch(() => {});
  res.setHeader("Set-Cookie", cookie.serialize("vbv_token", sign(email), cookieOpts(req, { maxAge: 60 * 60 * 24 * 30 })));
  res.json({ ok: true, invited: !!inv });
});

// ── Passwort vergessen / neu setzen ───────────────────────────────────────
app.post("/api/forgot-password", async (req, res) => {
  if (!mailer) {
    return res.status(503).json({ error: "E-Mail-Versand ist nicht eingerichtet. Bitte wende dich an deine Betreuung." });
  }
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").toString().split(",")[0].trim();
  const now = Date.now();
  resetHits[ip] = (resetHits[ip] || []).filter((t) => now - t < 3600000);
  if (resetHits[ip].length >= 8) {
    return res.status(429).json({ error: "Zu viele Anfragen. Bitte später erneut versuchen." });
  }
  resetHits[ip].push(now);
  const email = (req.body.email || req.body.login || "").toString().trim().toLowerCase().replace(/\s+/g, "");
  const generic = { ok: true, message: "Wenn ein Konto zu dieser Adresse existiert, haben wir eine E-Mail geschickt. Prüfe auch den Spam-Ordner." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.json(generic);
  const u = getUser(email);
  if (!u) return res.json(generic);
  const token = crypto.randomBytes(24).toString("hex");
  const d = purgeResets(loadResets());
  Object.keys(d).forEach((k) => { if (d[k] && d[k].email === email) delete d[k]; });
  d[resetKey(token)] = { email, exp: Date.now() + RESET_TTL_MS };
  saveResets(d);
  const link = publicUrlFor(req) + "/login.html?reset=" + encodeURIComponent(token);
  const hello = u.firstName ? ("Hallo " + escMail(u.firstName) + ",") : "Hallo,";
  await sendHtmlMail(
    email,
    "Passwort zurücksetzen — vbv.gs-academy.ch",
    "<p>" + hello + "</p>"
      + "<p>Du hast ein neues Passwort für die Lernplattform der Global Sana AG angefordert.</p>"
      + "<p><a href=\"" + link + "\" style=\"background:#1770B7;color:#fff;padding:11px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:700\">Neues Passwort setzen</a></p>"
      + "<p style=\"font-size:13px;color:#64748b\">Der Link gilt zwei Stunden. Falls der Button nicht funktioniert:<br>" + escMail(link) + "</p>"
      + "<p>Wenn du das nicht warst, ignoriere diese E-Mail — dein Passwort bleibt unverändert.</p>"
  );
  res.json(generic);
});

app.get("/api/reset-password", (req, res) => {
  const token = (req.query.token || "").toString();
  if (!token) return res.status(400).json({ ok: false });
  const d = purgeResets(loadResets());
  saveResets(d);
  const row = d[resetKey(token)];
  if (!row) return res.status(400).json({ ok: false, error: "Link ungültig oder abgelaufen." });
  res.json({ ok: true });
});

app.post("/api/reset-password", async (req, res) => {
  const token = (req.body.token || "").toString();
  const password = (req.body.password || "").toString();
  if (password.length < 8) return res.status(400).json({ error: "Passwort mind. 8 Zeichen." });
  const d = purgeResets(loadResets());
  const key = resetKey(token);
  const row = d[key];
  if (!row || !row.email) return res.status(400).json({ error: "Link ungültig oder abgelaufen. Bitte neu anfordern." });
  const u = getUser(row.email);
  if (!u) return res.status(400).json({ error: "Link ungültig oder abgelaufen. Bitte neu anfordern." });
  u.passwordHash = await bcrypt.hash(password, 10);
  setUser(row.email, u);
  delete d[key];
  saveResets(d);
  res.json({ ok: true });
});

// ── Login ─────────────────────────────────────────────────────────────────
// Login-Schlüssel ist Benutzername ODER E-Mail (wie beim Anlegen in der Admin-UI).
app.post("/api/login", async (req, res) => {
  const login = (req.body.login || req.body.email || "").toString().trim().toLowerCase().replace(/\s+/g, "");
  if (!login) return res.status(400).json({ error: "Bitte Benutzername oder E-Mail angeben." });
  const u = getUser(login);
  if (!u || !(await bcrypt.compare(req.body.password || "", u.passwordHash))) {
    return res.status(401).json({ error: "Benutzername/E-Mail oder Passwort falsch." });
  }
  res.setHeader("Set-Cookie", cookie.serialize("vbv_token", sign(login), cookieOpts(req, { maxAge: 60 * 60 * 24 * 30 })));
  res.json({ ok: true });
});

// ── Logout ────────────────────────────────────────────────────────────────
app.post("/api/logout", (req, res) => {
  res.setHeader("Set-Cookie", cookie.serialize("vbv_token", "", cookieOpts(req, { maxAge: 0 })));
  res.json({ ok: true });
});

// ── Status ────────────────────────────────────────────────────────────────
app.get("/api/me", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.json({ loggedIn: false });
  const u = getUser(email) || {};
  res.json({ loggedIn: true, email, active: isActive(u), plan: planOf(u), interval: (u.sub && u.sub.interval) || null,
    firstName: u.firstName || "", lastName: u.lastName || "", phone: u.phone || "", company: u.company || "", avatar: u.avatar || "", examDate: u.examDate || "", role: roleOf(email, u), entitlements: entitlementsFor(email, u), superadmin: isSuper(email), isRoot: (email === ROOT_ADMIN),
    position: u.position || "", teamId: u.teamId || "", welcome: u.welcomed === false,
    onboarding: normalizeOnboarding(u.onboarding),
    trialDaysLeft: (u.sub && u.sub.status === "trial" && u.sub.trialEnd) ? Math.max(0, Math.ceil((u.sub.trialEnd - Date.now()) / 86400000)) : null });
});

function normalizeOnboarding(ob) {
  const o = (ob && typeof ob === "object") ? ob : {};
  const ok = (v) => (v === "done" || v === "skipped") ? v : null;
  return {
    productTour: ok(o.productTour),
    learnTour: ok(o.learnTour),
    feedback: (o.feedback && typeof o.feedback === "object") ? o.feedback : null,
  };
}

// ── Willkommen gesehen: Konfetti nur beim allerersten Einstieg ────────────
app.post("/api/welcome-seen", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email);
  if (u) { u.welcomed = true; setUser(email, u); }
  res.json({ ok: true });
});

// ── Dual-Onboarding (App-Tour + Lerntipps) ─────────────────────────────────
app.get("/api/onboarding", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email) || {};
  res.json({ ok: true, onboarding: normalizeOnboarding(u.onboarding) });
});
app.post("/api/onboarding", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  const cur = normalizeOnboarding(u.onboarding);
  const body = req.body || {};
  const ok = (v) => (v === "done" || v === "skipped") ? v : null;
  if (body.productTour !== undefined) {
    const v = ok(body.productTour);
    if (!v) return res.status(400).json({ error: "productTour muss done oder skipped sein." });
    cur.productTour = v;
    u.welcomed = true;
  }
  if (body.learnTour !== undefined) {
    const v = ok(body.learnTour);
    if (!v) return res.status(400).json({ error: "learnTour muss done oder skipped sein." });
    cur.learnTour = v;
  }
  if (body.feedback !== undefined) {
    const fb = body.feedback && typeof body.feedback === "object" ? body.feedback : null;
    if (!fb || !Array.isArray(fb.answers)) return res.status(400).json({ error: "feedback.answers fehlt." });
    cur.feedback = {
      answers: fb.answers.slice(0, 12).map((a) => ({
        id: String(a.id || "").slice(0, 40),
        value: String(a.value || "").slice(0, 80),
      })),
      at: new Date().toISOString(),
    };
  }
  u.onboarding = cur;
  setUser(email, u);
  res.json({ ok: true, onboarding: cur });
});

// ── Support-Termine (generierte Slots, Zoho später austauschbar) ───────────
const SUPPORT_BOOKINGS = path.join(__dirname, "data", "support-bookings.json");
const SUPPORT_PHONE = process.env.SUPPORT_PHONE || "076 20 20 136";
const SUPPORT_TEL = process.env.SUPPORT_TEL || "+41762020136";
function loadSupportBookings() { try { return JSON.parse(fs.readFileSync(SUPPORT_BOOKINGS, "utf8")); } catch { return []; } }
function saveSupportBookings(arr) {
  fs.mkdirSync(path.dirname(SUPPORT_BOOKINGS), { recursive: true });
  fs.writeFileSync(SUPPORT_BOOKINGS, JSON.stringify(arr, null, 2));
}
function nextWorkdays(n) {
  const out = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1); // ab morgen
  let guard = 0;
  while (out.length < n && guard < 21) {
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 1);
    guard++;
  }
  return out;
}
function generateSupportSlots() {
  // 2–3 gemischte 30-Min-Slots/Tag zwischen 09:00 und 18:00
  const patterns = [
    ["09:00", "13:30", "16:00"],
    ["10:00", "14:30"],
    ["09:30", "11:30", "15:00"],
    ["10:30", "14:00", "17:00"],
    ["11:00", "15:30"],
  ];
  const booked = new Set(loadSupportBookings().map((b) => b.slotId));
  const days = nextWorkdays(5);
  const slots = [];
  days.forEach((day, i) => {
    const times = patterns[i % patterns.length];
    times.forEach((t) => {
      const slotId = day + "T" + t;
      if (booked.has(slotId)) return;
      slots.push({ id: slotId, day, time: t, minutes: 30, label: day + " · " + t });
    });
  });
  return slots;
}
app.get("/api/support-slots", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  res.json({
    ok: true,
    phone: SUPPORT_PHONE,
    tel: SUPPORT_TEL,
    slots: generateSupportSlots(),
  });
});
app.post("/api/support-booking", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const slotId = String((req.body && req.body.slotId) || "").slice(0, 32);
  const note = String((req.body && req.body.note) || "").slice(0, 400);
  const available = generateSupportSlots().find((s) => s.id === slotId);
  if (!available) return res.status(400).json({ error: "Slot nicht verfügbar." });
  const list = loadSupportBookings();
  if (list.some((b) => b.slotId === slotId)) return res.status(409).json({ error: "Slot bereits gebucht." });
  const u = getUser(email) || {};
  const entry = {
    id: crypto.randomBytes(6).toString("hex"),
    slotId,
    day: available.day,
    time: available.time,
    minutes: 30,
    email,
    name: [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || email,
    note,
    createdAt: new Date().toISOString(),
  };
  list.push(entry);
  saveSupportBookings(list);
  res.json({ ok: true, booking: entry });
});

// ── Profil bearbeiten ─────────────────────────────────────────────────────
app.post("/api/profile", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  if (req.body.firstName !== undefined) u.firstName = s(req.body.firstName, 60);
  if (req.body.lastName !== undefined) u.lastName = s(req.body.lastName, 60);
  if (req.body.phone !== undefined) u.phone = s(req.body.phone, 40);
  if (req.body.company !== undefined) u.company = s(req.body.company, 100);
  if (req.body.examDate !== undefined) u.examDate = s(req.body.examDate, 10);
  if (req.body.avatar !== undefined) u.avatar = (req.body.avatar && /^data:image\//.test(req.body.avatar)) ? req.body.avatar.slice(0, 2500000) : "";
  setUser(email, u);
  res.json({ ok: true });
});

// ── Stripe Checkout (Abo) — Kunde muss eingeloggt sein ────────────────────
app.post("/api/checkout", async (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const plan = (req.body.plan || "").toLowerCase();
  const interval = (req.body.interval || "month").toLowerCase();
  const price = PRICES[plan] && PRICES[plan][interval];
  if (!price) return res.status(400).json({ error: "Ungültiges Paket oder Preis noch nicht konfiguriert." });
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price, quantity: 1 }],
      customer_email: email,
      success_url: `${DOMAIN}/app`,
      cancel_url: `${DOMAIN}/preise.html`,
      allow_promotion_codes: true,
    });
    res.json({ url: session.url });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Kundenportal (kündigen/verwalten) ─────────────────────────────────────
app.post("/api/portal", async (req, res) => {
  const email = authFromReq(req);
  const u = getUser(email);
  if (!u || !u.sub || !u.sub.customer) return res.status(404).json({ error: "Kein Abo gefunden." });
  try {
    const s = await stripe.billingPortal.sessions.create({ customer: u.sub.customer, return_url: DOMAIN + "/app" });
    res.json({ url: s.url });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── KI-Hilfe (Infomaniak AI, OpenAI-kompatibel) ───────────────────────────
const AI_LIMIT = parseInt(process.env.AI_DAILY_LIMIT || "40", 10);
const AI_SYS = "Du bist der KI-Lernassistent von vbv.gs-academy.ch (Schweizer VBV-Prüfung). Antworte auf Deutsch, klar und knapp: maximal 5–8 kurze Sätze oder eine kurze Bullet-Liste. Keine langen Einleitungen, keine Wiederholung der Frage. Beziehe dich nur auf Versicherungs-/Vorsorgethemen der VBV-Prüfung. Keine verbindliche Rechts- oder Finanzberatung.";
app.post("/api/ask", async (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email);
  if (!isActive(u)) return res.status(403).json({ error: "Aktives Abo erforderlich." });
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Der KI-Coach ist im Pro-Paket enthalten." });
  const token = process.env.INFOMANIAK_TOKEN, product = process.env.INFOMANIAK_PRODUCT_ID;
  if (!token || !product) return res.status(500).json({ error: "KI ist noch nicht konfiguriert." });
  const question = (req.body.question || "").toString().trim().slice(0, 1500);
  const context = (req.body.context || "").toString().slice(0, 4000);
  if (!question) return res.status(400).json({ error: "Keine Frage übermittelt." });
  const today = new Date().toISOString().slice(0, 10);
  const ai = (u.ai && u.ai.date === today) ? u.ai : { date: today, count: 0 };
  if (ai.count >= AI_LIMIT) return res.status(429).json({ error: "Tageslimit für KI-Fragen erreicht. Morgen wieder verfügbar." });
  const messages = [{ role: "system", content: AI_SYS }];
  if (context) messages.push({ role: "system", content: "Kontext aus dem aktuellen Lernmodul (nur als Hintergrund):\n" + context });
  messages.push({ role: "user", content: question });
  try {
    const r = await fetch(`https://api.infomaniak.com/1/ai/${product}/openai/chat/completions`, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.INFOMANIAK_MODEL || "mixtral", messages, temperature: 0.3, max_tokens: 420 })
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      console.error("Infomaniak", r.status, t.slice(0, 300));
      const busy = r.status === 503 || r.status === 502 || r.status === 429;
      return res.status(502).json({
        error: busy
          ? "Der KI-Dienst ist gerade überlastet oder kurz offline. Bitte in ein bis zwei Minuten nochmals versuchen."
          : "KI-Dienst antwortet gerade nicht. Bitte später nochmals versuchen.",
      });
    }
    const data = await r.json();
    const answer = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!answer) return res.status(502).json({ error: "Keine Antwort erhalten." });
    ai.count++; u.ai = ai; setUser(email, u);
    res.json({ answer: answer.trim(), remaining: Math.max(0, AI_LIMIT - ai.count) });
  } catch (e) { console.error(e); res.status(500).json({ error: "Fehler bei der KI-Anfrage." }); }
});

// ── Persönliche Nullserien (vom Coach erzeugt) ────────────────────────────
app.get("/api/personal-ns", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email) || {};
  const list = Array.isArray(u.personalNs) ? u.personalNs : [];
  res.json({ ok: true, series: list });
});
/** Mind. 50 % der Katalog-Nullserien eines Fachs bestanden → persönliche NS erlaubt. */
const NS_TOTAL_BY_FACH = { krankenzusatz: 20, leben: 6, nichtleben: 6, allfinanz: 6 };
const NS_ID_RE_BY_FACH = {
  krankenzusatz: /^(A|B)\d+$/i,
  leben: /^L\d+$/i,
  nichtleben: /^N\d+$/i,
  allfinanz: /^AF\d+$/i,
};
function personalNsUnlocked(login, fach) {
  const f = NS_TOTAL_BY_FACH[fach] ? fach : "krankenzusatz";
  const total = NS_TOTAL_BY_FACH[f];
  const re = NS_ID_RE_BY_FACH[f];
  const nsbest = (getProgressRow(login).nsbest) || {};
  let passed = 0;
  Object.keys(nsbest).forEach((id) => {
    if (re.test(String(id)) && Number(nsbest[id]) >= NS_PASS_PCT) passed++;
  });
  const need = Math.ceil(total * 0.5);
  return { ok: passed >= need, fach: f, passed, total, need };
}

app.post("/api/personal-ns", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Pro erforderlich." });
  const fachHint = String((req.body && req.body.fach) || "").toLowerCase().slice(0, 40);
  const gate = personalNsUnlocked(email, fachHint);
  if (!gate.ok) {
    return res.status(403).json({
      error: "Persönliche Nullserien erst ab 50 % bestandener Nullserien in «"
        + gate.fach + "» (" + gate.passed + "/" + gate.need + " nötig).",
      gate,
    });
  }
  const s = req.body && req.body.series;
  if (!s || typeof s !== "object") return res.status(400).json({ error: "Serie fehlt." });
  const id = String(s.id || ("P-" + crypto.randomBytes(4).toString("hex"))).replace(/[^\w-]/g, "").slice(0, 40);
  const titel = String(s.titel || "Persönliche Nullserie").slice(0, 160);
  const minuten = Math.min(Math.max(parseInt(s.minuten || "20", 10) || 20, 10), 60);
  const teile = Array.isArray(s.teile) ? s.teile.slice(0, 4) : [];
  if (!teile.length) return res.status(400).json({ error: "Keine Teile/Fragen." });
  const cleanTeile = teile.map((t, ti) => {
    const fragen = (Array.isArray(t.fragen) ? t.fragen : []).slice(0, 20).map((q) => {
      const optionen = Array.isArray(q.optionen) ? q.optionen.map((o) => String(o).slice(0, 400)).filter(Boolean).slice(0, 6) : [];
      let richtig = Array.isArray(q.richtig) ? q.richtig.map((n) => +n).filter((n) => n >= 0 && n < optionen.length) : [];
      if (!richtig.length && optionen.length) richtig = [0];
      return {
        typ: q.typ === "multi" ? "multi" : "single",
        kat: String(q.kat || "Persönlich").slice(0, 80),
        frage: String(q.frage || "").slice(0, 800),
        optionen,
        richtig,
        punkte: Math.min(Math.max(+q.punkte || 1, 1), 5),
        erklaerung: String(q.erklaerung || "").slice(0, 900),
        lektion: String(q.lektion || "").slice(0, 120),
      };
    }).filter((q) => q.frage && q.optionen.length >= 2);
    const punkte = fragen.reduce((a, q) => a + q.punkte, 0);
    return { titel: String(t.titel || ("Teil " + (ti + 1))).slice(0, 120), punkte, fragen };
  }).filter((t) => t.fragen.length);
  if (!cleanTeile.length) return res.status(400).json({ error: "Keine gültigen Fragen." });
  const entry = {
    id,
    fach: "personal",
    pruefung: "Persönlich",
    titel,
    minuten,
    personal: true,
    createdAt: new Date().toISOString(),
    teile: cleanTeile,
  };
  const list = Array.isArray(u.personalNs) ? u.personalNs : [];
  const i = list.findIndex((x) => x.id === id);
  if (i >= 0) list[i] = entry; else list.push(entry);
  while (list.length > 30) list.shift();
  u.personalNs = list;
  setUser(email, u);
  res.json({ ok: true, series: entry });
});
app.post("/api/personal-ns/delete", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  const id = String((req.body && req.body.id) || "").slice(0, 40);
  u.personalNs = (Array.isArray(u.personalNs) ? u.personalNs : []).filter((x) => x.id !== id);
  setUser(email, u);
  res.json({ ok: true });
});

// ── Quiz-Statistik & Fehlerquiz (Pro) ─────────────────────────────────────
// Ergebnis eines Durchgangs speichern: falsch beantwortete Fragen sammeln,
// richtig beantwortete reduzieren den Fehlerzähler wieder.
app.post("/api/quiz-result", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email);
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Pro erforderlich." });
  const results = Array.isArray(req.body.results) ? req.body.results : [];
  const st = u.stats || { wrong: {}, answered: 0, correct: 0 };
  if (!st.wrong) st.wrong = {};
  results.forEach(r => {
    const id = String(r && r.id); if (!id || id === "undefined" || id === "null") return;
    st.answered = (st.answered || 0) + 1;
    if (r.correct) { st.correct = (st.correct || 0) + 1; if (st.wrong[id]) { st.wrong[id]--; if (st.wrong[id] <= 0) delete st.wrong[id]; } }
    else { st.wrong[id] = (st.wrong[id] || 0) + 1; }
  });
  st.updatedAt = new Date().toISOString();
  u.stats = st; setUser(email, u);
  res.json({ ok: true, wrongCount: Object.keys(st.wrong).length });
});
app.get("/api/stats", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email);
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Pro erforderlich." });
  const st = (u && u.stats) || { wrong: {}, answered: 0, correct: 0 };
  res.json({ wrong: Object.keys(st.wrong || {}), wrongMap: st.wrong || {}, answered: st.answered || 0, correct: st.correct || 0 });
});

// ── Lernfortschritt: melden (zusammenführen) & abholen ────────────────────
// Der Fortschritt liegt heute nur im Browser (localStorage). Diese beiden
// Endpunkte spiegeln ihn serverseitig, damit Admin/Superadmin echte Zahlen
// sehen und ein Nutzer beim Gerätewechsel seinen Stand mitnehmen kann.
// Datenschutz: Es gibt hier keinen Parameter für einen fremden Login — beide
// Endpunkte arbeiten ausschliesslich mit dem aus dem Cookie authentifizierten
// Nutzer. Wer den Fortschritt anderer sehen darf, regelt allein /api/admin/data.
app.post("/api/progress", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const row = mergeProgress(email, req.body && req.body.read, req.body && req.body.nsbest);
  const stats = progressStats(row);
  res.json(Object.assign({ ok: true, read: row.read, nsbest: row.nsbest }, stats));
});
app.get("/api/progress", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const row = getProgressRow(email);
  const stats = progressStats(row);
  res.json(Object.assign({
    ok: true,
    read: row.read || [],
    nsbest: row.nsbest || {},
    resetAt: row.resetAt || null,
  }, stats));
});

// ── Memos: Wünsche / Korrekturen der Testpersonen ─────────────────────────
const MEMOS_DB = path.join(__dirname, "data", "memos.json");
const MEMO_TYPES = ["wunsch", "korrektur", "fehler", "sonstiges"];
function loadMemos() {
  try { const d = JSON.parse(fs.readFileSync(MEMOS_DB, "utf8")); return Array.isArray(d) ? d : []; }
  catch { return []; }
}
function saveMemos(arr) {
  fs.mkdirSync(path.dirname(MEMOS_DB), { recursive: true });
  fs.writeFileSync(MEMOS_DB, JSON.stringify(arr, null, 2));
}
function canSeeAllMemos(email) {
  const role = roleOf(email);
  return role === "superadmin" || role === "admin" || email === ROOT_ADMIN;
}
app.get("/api/memos", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const all = loadMemos().filter((m) => !m.deleted);
  const list = canSeeAllMemos(email) ? all : all.filter((m) => m.email === email);
  list.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  res.json({ ok: true, all: canSeeAllMemos(email), memos: list.slice(0, 200) });
});
app.post("/api/memos", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email) || {};
  const text = String((req.body && req.body.text) || "").trim().slice(0, 4000);
  if (text.length < 3) return res.status(400).json({ error: "Bitte etwas ausführlicher schreiben." });
  let type = String((req.body && req.body.type) || "wunsch").toLowerCase().trim();
  if (!MEMO_TYPES.includes(type)) type = "wunsch";
  const page = String((req.body && req.body.page) || "").slice(0, 120);
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  const memo = {
    id: crypto.randomBytes(8).toString("hex"),
    email,
    name: name || email,
    type,
    text,
    page,
    status: "offen",
    createdAt: new Date().toISOString(),
  };
  const arr = loadMemos();
  arr.push(memo);
  while (arr.length > 2000) arr.shift();
  saveMemos(arr);
  res.json({ ok: true, memo });
});
app.post("/api/memos/status", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  if (!canSeeAllMemos(email)) return res.status(403).json({ error: "Keine Berechtigung." });
  const id = String((req.body && req.body.id) || "").slice(0, 40);
  let status = String((req.body && req.body.status) || "").toLowerCase().trim();
  if (!["offen", "erledigt", "geprueft"].includes(status)) status = "erledigt";
  const arr = loadMemos();
  const m = arr.find((x) => x.id === id);
  if (!m) return res.status(404).json({ error: "Memo nicht gefunden." });
  m.status = status;
  m.updatedAt = new Date().toISOString();
  m.updatedBy = email;
  saveMemos(arr);
  res.json({ ok: true, memo: m });
});
app.post("/api/memos/delete", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const id = String((req.body && req.body.id) || "").slice(0, 40);
  const arr = loadMemos();
  const m = arr.find((x) => x.id === id);
  if (!m) return res.status(404).json({ error: "Memo nicht gefunden." });
  if (m.email !== email && !canSeeAllMemos(email)) return res.status(403).json({ error: "Keine Berechtigung." });
  m.deleted = true;
  m.deletedAt = new Date().toISOString();
  saveMemos(arr);
  res.json({ ok: true });
});

// ── Coach-Chatverläufe: persistent speichern & abrufen ────────────────────
app.get("/api/chats", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email) || {};
  res.json({ chats: u.chats || [] });
});
app.post("/api/chats", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  const id = String(req.body.id || "").replace(/[^\w-]/g, "").slice(0, 40);
  if (!id) return res.status(400).json({ error: "Chat-ID fehlt." });
  const title = String(req.body.title || "Allgemein").slice(0, 140);
  let messages = Array.isArray(req.body.messages) ? req.body.messages : [];
  messages = messages.slice(-80).map(m => ({ w: m && m.w === "user" ? "user" : "bot", t: String((m && m.t) || "").slice(0, 6000) }));
  const chats = u.chats || [];
  const i = chats.findIndex(c => c.id === id);
  const entry = { id, title, updatedAt: new Date().toISOString(), messages };
  if (i >= 0) chats[i] = entry; else chats.push(entry);
  chats.sort((a, b) => String(a.updatedAt || "").localeCompare(String(b.updatedAt || "")));
  while (chats.length > 40) chats.shift();
  u.chats = chats; setUser(email, u);
  res.json({ ok: true });
});

// ── Coach-Lernplan (Berater-Onboarding) ───────────────────────────────────
app.get("/api/coach-plan", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email) || {};
  res.json({ ok: true, plan: u.coachPlan || null });
});
app.post("/api/coach-plan", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email); if (!u) return res.status(404).json({ error: "Konto nicht gefunden." });
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Pro erforderlich." });
  const p = req.body && req.body.plan;
  if (!p || typeof p !== "object") return res.status(400).json({ error: "Plan fehlt." });
  if (p.done === false) {
    delete u.coachPlan;
    setUser(email, u);
    return res.json({ ok: true, plan: null });
  }
  const scores = (p.scores && typeof p.scores === "object") ? p.scores : {};
  const cleanScores = {};
  Object.keys(scores).slice(0, 12).forEach((k) => {
    const n = Math.min(5, Math.max(1, parseInt(scores[k], 10) || 1));
    cleanScores[String(k).slice(0, 40)] = n;
  });
  const weeks = Array.isArray(p.weeks) ? p.weeks.slice(0, 16).map((w, i) => ({
    week: Math.min(Math.max(+w.week || (i + 1), 1), 52),
    focus: String(w.focus || "").slice(0, 160),
    tasks: (Array.isArray(w.tasks) ? w.tasks : []).slice(0, 8).map((t) => String(t).slice(0, 200)),
    hours: Math.min(Math.max(+w.hours || 0, 0), 40),
  })) : [];
  const tips = (Array.isArray(p.tips) ? p.tips : []).slice(0, 8).map((t) => String(t).slice(0, 400));
  u.coachPlan = {
    version: 2,
    done: true,
    exam: String(p.exam || "").slice(0, 120),
    examDate: String(p.examDate || "").slice(0, 10),
    hoursPerWeek: Math.min(Math.max(parseInt(p.hoursPerWeek || "4", 10) || 4, 1), 20),
    scores: cleanScores,
    weeks,
    tips,
    weakest: String(p.weakest || "").slice(0, 80),
    updatedAt: new Date().toISOString(),
  };
  if (u.coachPlan.examDate && /^\d{4}-\d{2}-\d{2}$/.test(u.coachPlan.examDate)) {
    u.examDate = u.coachPlan.examDate;
  }
  setUser(email, u);
  res.json({ ok: true, plan: u.coachPlan });
});

// ── KI-Generator: Prüfungsfragen & Fallstudien on demand (Pro) ────────────
const GEN_LIMIT = parseInt(process.env.AI_GEN_DAILY_LIMIT || "20", 10);
function extractJson(txt) {
  if (!txt) return null;
  let s = txt.replace(/```json/gi, "```").replace(/```/g, "").trim();
  const startA = s.indexOf("["), startO = s.indexOf("{");
  let start = -1, open = "[", close = "]";
  if (startA === -1 && startO === -1) return null;
  if (startA === -1 || (startO !== -1 && startO < startA)) { start = startO; open = "{"; close = "}"; }
  else { start = startA; open = "["; close = "]"; }
  const end = s.lastIndexOf(close);
  if (end <= start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch (e) { return null; }
}
app.post("/api/generate", async (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const u = getUser(email);
  if (planOf(u) !== "pro") return res.status(403).json({ error: "Der KI-Generator ist im Pro-Paket enthalten." });
  const token = process.env.INFOMANIAK_TOKEN, product = process.env.INFOMANIAK_PRODUCT_ID;
  if (!token || !product) return res.status(500).json({ error: "KI ist noch nicht konfiguriert." });
  const type = (req.body.type === "case") ? "case" : ((req.body.type === "nullserie") ? "nullserie" : "quiz");
  const topic = (req.body.topic || "").toString().slice(0, 140).trim();
  const focus = (req.body.focus || "").toString().slice(0, 900).trim();
  const count = Math.min(Math.max(parseInt(req.body.count || (type === "nullserie" ? "10" : "5"), 10) || 5, 1), type === "nullserie" ? 14 : 10);
  const today = new Date().toISOString().slice(0, 10);
  const g = (u.gen && u.gen.date === today) ? u.gen : { date: today, count: 0 };
  if (g.count >= GEN_LIMIT) return res.status(429).json({ error: "Tageslimit für KI-Generierung erreicht. Morgen wieder verfügbar." });
  let sys, userMsg;
  if (type === "case") {
    sys = "Du erstellst originale, realistische Beratungs-Fallstudien für die Schweizer VBV-Prüfung (Versicherungsvermittler/-in). Frei erfundene Personen. Antworte AUSSCHLIESSLICH mit gültigem JSON, ohne Markdown, ohne Text davor oder danach.";
    userMsg = `Erstelle eine Fallstudie${topic ? " zum Thema: " + topic : ""}${focus ? " mit Fokus: " + focus : ""}. JSON-Format exakt: {"title":"Kurztitel","situation":"2-4 Sätze Ausgangslage","aufgabe":"die Beratungsfrage","loesung":["Lösungspunkt 1","Lösungspunkt 2","Lösungspunkt 3","Merke: ..."]}`;
  } else if (type === "nullserie") {
    sys = "Du erstellst eine kompakte persönliche Probeprüfung (Nullserie) für die Schweizer VBV-Prüfung. Antworte AUSSCHLIESSLICH mit gültigem JSON, ohne Markdown.";
    userMsg = `Erstelle eine Nullserie mit genau ${count} Single-Choice-Fragen (genau eine richtige Antwort)${topic ? " zum Thema: " + topic : ""}${focus ? ". Fokus/Schwächen: " + focus : ""}. JSON exakt: {"titel":"Persönliche Nullserie – Kurztitel","minuten":20,"teile":[{"titel":"Teil 1 / Wissensfragen","fragen":[{"frage":"...","optionen":["A...","B...","C...","D..."],"richtig":0,"kat":"Thema","erklaerung":"kurz"}]}]}`;
  } else {
    sys = "Du erstellst originale, anspruchsvolle Multiple-Choice-Prüfungsfragen für die Schweizer VBV-Prüfung. Genau eine richtige Antwort pro Frage. Antworte AUSSCHLIESSLICH mit gültigem JSON-Array, ohne Markdown.";
    userMsg = `Erstelle ${count} Fragen${topic ? " zum Thema: " + topic : ""}${focus ? ". Orientiere dich an diesen Schwächen/Beispielen: " + focus : ""}. JSON-Format exakt: [{"question":"...","options":{"A":"...","B":"...","C":"...","D":"..."},"correct":"B","explanation":"kurze Begründung"}]`;
  }
  try {
    const r = await fetch(`https://api.infomaniak.com/1/ai/${product}/openai/chat/completions`, {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.INFOMANIAK_MODEL || "mistral24b", messages: [{ role: "system", content: sys }, { role: "user", content: userMsg }], temperature: 0.6, max_tokens: type === "nullserie" ? 3200 : 1800 })
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      console.error("Infomaniak gen", r.status, t.slice(0, 200));
      const busy = r.status === 503 || r.status === 502 || r.status === 429;
      return res.status(502).json({
        error: busy
          ? "Der KI-Dienst ist gerade überlastet oder kurz offline. Bitte in ein bis zwei Minuten nochmals versuchen."
          : "KI-Dienst antwortet gerade nicht. Bitte später nochmals versuchen.",
      });
    }
    const data = await r.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    const parsed = extractJson(content);
    if (!parsed) return res.status(502).json({ error: "Die KI-Antwort war nicht verwertbar. Bitte nochmals versuchen." });
    if (type === "quiz") {
      const arr = Array.isArray(parsed) ? parsed : (parsed.questions || []);
      const clean = arr.filter(q => q && q.question && q.options && q.correct).slice(0, 10);
      if (!clean.length) return res.status(502).json({ error: "Keine gültigen Fragen erhalten. Bitte nochmals versuchen." });
      g.count++; u.gen = g; setUser(email, u);
      return res.json({ type: "quiz", questions: clean });
    } else if (type === "nullserie") {
      const raw = Array.isArray(parsed) ? { titel: "Persönliche Nullserie", teile: [{ titel: "Teil 1", fragen: parsed }] } : parsed;
      const teileIn = Array.isArray(raw.teile) ? raw.teile : [];
      const teile = teileIn.map((t, ti) => {
        const fragen = (Array.isArray(t.fragen) ? t.fragen : []).map((q) => {
          let optionen = Array.isArray(q.optionen) ? q.optionen.map(String) : [];
          if (!optionen.length && q.options && typeof q.options === "object") {
            optionen = ["A", "B", "C", "D"].map((k) => q.options[k]).filter(Boolean);
          }
          let richtig = Array.isArray(q.richtig) ? q.richtig.map(Number) : [];
          if (!richtig.length && typeof q.richtig === "number") richtig = [q.richtig];
          if (!richtig.length && q.correct) {
            const letters = { A: 0, B: 1, C: 2, D: 3, a: 0, b: 1, c: 2, d: 3 };
            richtig = [letters[q.correct] != null ? letters[q.correct] : 0];
          }
          if (!richtig.length) richtig = [0];
          return {
            typ: "single",
            kat: String(q.kat || topic || "Persönlich").slice(0, 80),
            frage: String(q.frage || q.question || "").slice(0, 800),
            optionen: optionen.slice(0, 6),
            richtig,
            punkte: 1,
            erklaerung: String(q.erklaerung || q.explanation || "").slice(0, 900),
            lektion: "",
          };
        }).filter((q) => q.frage && q.optionen.length >= 2);
        return { titel: String(t.titel || ("Teil " + (ti + 1))).slice(0, 120), punkte: fragen.length, fragen };
      }).filter((t) => t.fragen.length);
      if (!teile.length) return res.status(502).json({ error: "Nullserie unvollständig. Bitte nochmals versuchen." });
      g.count++; u.gen = g; setUser(email, u);
      return res.json({
        type: "nullserie",
        series: {
          titel: String(raw.titel || ("Persönliche Nullserie" + (topic ? " – " + topic : ""))).slice(0, 160),
          minuten: Math.min(Math.max(parseInt(raw.minuten || "20", 10) || 20, 10), 60),
          teile,
        },
      });
    } else {
      const c = Array.isArray(parsed) ? parsed[0] : parsed;
      if (!c || !c.situation) return res.status(502).json({ error: "Fallstudie unvollständig. Bitte nochmals versuchen." });
      g.count++; u.gen = g; setUser(email, u);
      return res.json({ type: "case", cas: c });
    }
  } catch (e) { console.error(e); res.status(500).json({ error: "Fehler bei der KI-Generierung." }); }
});

// ── Einladung: öffentliche Vorschau (für register.html) ───────────────────
app.get("/api/config", (_req, res) => res.json({ inviteOnly: INVITE_ONLY }));

app.get("/api/invite", (req, res) => {
  const t = (req.query.token || req.query.invite || "").toString();
  const inv = loadInv()[t];
  if (!inv) return res.status(404).json({ error: "Einladung ungültig oder bereits verwendet." });
  res.json({ email: inv.email, firstName: inv.firstName || "", lastName: inv.lastName || "", role: inv.role });
});

// ── Admin-Kontext (rollenabhängig) ────────────────────────────────────────
// Liefert der Oberfläche (admin.js) alles, was sie für die Benutzerverwaltung
// braucht: je Benutzer Login, Vorname, Nachname, Rolle, Firma, Team,
// Berechtigungen, Anlagedatum. Superadmin sieht alle Konten, Admin nur das
// eigene Team (sich selbst + eigene Mitarbeitende).
// progressAll: einmal je Anfrage geladenes data/progress.json (statt je
// Benutzer erneut von der Platte zu lesen). Liefert zusätzlich die
// Fortschrittskennzahlen, die das Cockpit unter genau diesen Feldnamen
// erwartet: progressPct, progressRead, bestNs, nsBestanden, lastActive, streak.
function userRow(login, u, progressAll) {
  const stats = progressStats((progressAll && progressAll[login]) || null);
  return {
    login,
    firstName: u.firstName || "",
    lastName: u.lastName || "",
    role: roleOf(login, u),
    company: u.company || "",
    teamId: u.teamId || "",
    position: u.role === "employee" ? (u.position || "berater") : "",
    reportsTo: u.reportsTo || "",
    entitlements: u.role === "admin" ? (Array.isArray(u.entitlements) ? u.entitlements : []) : null,
    createdAt: u.createdAt || "",
    progressPct: stats.progressPct,
    progressRead: stats.progressRead,
    bestNs: stats.bestNs,
    nsBestanden: stats.nsBestanden,
    lastActive: stats.lastActive,
    streak: stats.streak
  };
}
app.get("/api/admin/data", (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email, role } = ctx; const users = load(); const invites = loadInv(); const progressAll = loadProgress();
  if (role === "superadmin") {
    const allUsers = Object.keys(users).map(login => userRow(login, users[login], progressAll)).sort((a, b) => a.login.localeCompare(b.login));
    const teams = allUsers.filter(u => u.role === "admin").map(a => a.login);
    const pend = Object.entries(invites).map(([tok, i]) => ({ token: tok, email: i.email, firstName: i.firstName || "", lastName: i.lastName || "", role: i.role, invitedBy: i.invitedBy, teamId: i.teamId || "", position: i.position || "", link: inviteLink(tok) }));
    return res.json({ role, branches: BRANCHES, positions: POSITIONS, isRoot: email === ROOT_ADMIN, rootAdmin: ROOT_ADMIN, users: allUsers, teams, invites: pend, limit: TEAM_LIMIT, mailer: !!mailer });
  }
  if (ctx.kind === "lead") {
    const me = users[email] || {};
    const teamId = ctx.teamId;
    if (!teamId) return res.status(400).json({ error: "Kein Team zugeordnet." });
    const desc = teamDescendants(users, email, teamId);
    const teamUsers = desc.map(k => userRow(k, users[k], progressAll));
    return res.json({
      role: "employee", managerPosition: ctx.position, myLogin: email, teamId,
      branches: BRANCHES, positions: POSITIONS, isRoot: false,
      company: me.company || "", users: teamUsers, invites: [], limit: TEAM_LIMIT, mailer: !!mailer
    });
  }
  const me = users[email] || {};
  const teamUsers = Object.keys(users).filter(k => users[k].role === "employee" && users[k].teamId === email).map(k => userRow(k, users[k], progressAll));
  const pend = Object.entries(invites).filter(([t, i]) => i.role === "employee" && i.teamId === email).map(([tok, i]) => ({ token: tok, email: i.email, firstName: i.firstName || "", lastName: i.lastName || "", position: i.position || "", link: inviteLink(tok) }));
  res.json({ role, branches: BRANCHES, positions: POSITIONS, isRoot: false, entitlements: me.entitlements || [], company: me.company || "", users: teamUsers, invites: pend, limit: TEAM_LIMIT, mailer: !!mailer });
});

// ── Benutzer direkt anlegen (kein Einladungsweg): Login, Passwort, Vor-/
// Nachname, Rolle — alles händisch durch Superadmin/Admin. Konto ist sofort
// aktiv, kein Abo-Umweg. Superadmin darf superadmin/admin/employee anlegen,
// Admin ausschliesslich employee im eigenen Team. ─────────────────────────
app.post("/api/admin/create-user", async (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email: caller, role: callerRole } = ctx;
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  const login = s(req.body.login, 120).toLowerCase().replace(/\s+/g, "");
  if (!login) return res.status(400).json({ error: "Bitte Benutzername oder E-Mail angeben." });
  const password = (req.body.password || "").toString();
  if (password.length < 8) return res.status(400).json({ error: "Passwort muss mindestens 8 Zeichen haben." });
  const firstName = s(req.body.firstName, 60);
  const lastName = s(req.body.lastName, 60);
  const company = s(req.body.company, 100);
  let roleNew = (req.body.role || "").toString().toLowerCase().trim();
  let teamId = null, entitlements = null;

  let hier = null;
  if (ctx.kind === "lead") {
    // VL legt nur Verkaufsleiter an, VKL nur Berater — immer unter sich selbst.
    roleNew = "employee";
    teamId = ctx.teamId;
    if (!teamId) return res.status(400).json({ error: "Kein Team zugeordnet." });
    const users = load();
    const count = Object.values(users).filter(e => e.role === "employee" && e.teamId === teamId).length;
    if (count >= TEAM_LIMIT) return res.status(400).json({ error: "Teamlimit von " + TEAM_LIMIT + " Mitarbeitenden erreicht." });
    const forcedPos = ctx.position === "vertriebsleiter" ? "verkaufsleiter" : "berater";
    hier = checkHierarchy(users, teamId, forcedPos, caller, login);
    if (hier.error) return res.status(400).json({ error: hier.error });
  } else if (callerRole === "superadmin") {
    if (!["superadmin", "admin", "employee"].includes(roleNew)) return res.status(400).json({ error: "Ungültige Rolle." });
    if (roleNew === "admin") {
      entitlements = (Array.isArray(req.body.entitlements) ? req.body.entitlements : BRANCHES).filter(b => BRANCHES.includes(b));
    } else if (roleNew === "employee") {
      teamId = s(req.body.teamId || req.body.teamRef, 120).toLowerCase();
      if (!teamId) return res.status(400).json({ error: "Bitte das Team (den Admin) angeben." });
      const teamUser = getUser(teamId);
      if (!teamUser || teamUser.role !== "admin") return res.status(400).json({ error: "Team/Admin nicht gefunden." });
      hier = checkHierarchy(load(), teamId, req.body.position, req.body.reportsTo, login);
      if (hier.error) return res.status(400).json({ error: hier.error });
    }
  } else {
    // Admin darf ausschliesslich Mitarbeitende im eigenen Team anlegen.
    if (roleNew && roleNew !== "employee") return res.status(403).json({ error: "Als Admin kannst du nur Mitarbeitende anlegen." });
    roleNew = "employee"; teamId = caller;
    const users = load();
    const count = Object.values(users).filter(e => e.role === "employee" && e.teamId === caller).length;
    if (count >= TEAM_LIMIT) return res.status(400).json({ error: "Teamlimit von " + TEAM_LIMIT + " Mitarbeitenden erreicht." });
    hier = checkHierarchy(users, teamId, req.body.position, req.body.reportsTo, login);
    if (hier.error) return res.status(400).json({ error: hier.error });
  }

  if (login === ROOT_ADMIN && roleNew !== "superadmin") return res.status(403).json({ error: "Für diesen Zugang muss die Rolle Superadmin bleiben." });
  if (getUser(login)) return res.status(409).json({ error: "Dieser Benutzername ist bereits vergeben." });

  const u = {
    email: login, passwordHash: await bcrypt.hash(password, 10), createdAt: new Date().toISOString(),
    firstName, lastName, phone: "", company, avatar: "", role: roleNew, createdBy: caller,
    welcomed: false,
    sub: { active: true, status: "active", plan: "pro", interval: "company" }
  };
  if (roleNew === "admin") u.entitlements = entitlements;
  if (roleNew === "employee") {
    u.teamId = teamId;
    if (hier) { u.position = hier.position; u.reportsTo = hier.reportsTo; }
    if (!u.company) { const chef = getUser(teamId); if (chef && chef.company) u.company = chef.company; }
  }
  setUser(login, u);
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login)) sendWelcomeMail(login, firstName).catch(() => {});
  res.json({ ok: true, login });
});

// ── Passwort setzen (Superadmin: alle · Admin: nur eigene Mitarbeitende) ──
app.post("/api/admin/set-password", async (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email: caller, role: callerRole } = ctx;
  const t = (req.body.login || req.body.email || "").toString().trim().toLowerCase();
  const password = (req.body.password || "").toString();
  if (!t) return res.status(400).json({ error: "Benutzer fehlt." });
  if (password.length < 8) return res.status(400).json({ error: "Passwort muss mindestens 8 Zeichen haben." });
  const users = load(); const u = users[t];
  if (!u) return res.status(404).json({ error: "Nutzer nicht gefunden." });
  if (ctx.kind === "lead") {
    if (!canLeadManage(caller, ctx.position, t, u)) {
      return res.status(403).json({ error: "Du kannst das Passwort nur bei Personen in deinem Team setzen." });
    }
  } else if (callerRole === "admin" && !(u.role === "employee" && u.teamId === caller)) {
    return res.status(403).json({ error: "Du kannst das Passwort nur bei deinen eigenen Mitarbeitenden setzen." });
  }
  u.passwordHash = await bcrypt.hash(password, 10);
  users[t] = u; save(users);
  res.json({ ok: true });
});

// ── Nutzer bearbeiten: Vor-/Nachname, Firma, Rolle, Berechtigungen, Team ──
app.post("/api/admin/update-user", (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email: caller, role: callerRole } = ctx;
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  const t = (req.body.login || req.body.email || "").toString().trim().toLowerCase();
  if (!t) return res.status(400).json({ error: "Benutzer fehlt." });
  const users = load(); const u = users[t];
  if (!u) return res.status(404).json({ error: "Nutzer nicht gefunden." });

  if (ctx.kind === "lead") {
    if (!canLeadManage(caller, ctx.position, t, u)) {
      return res.status(403).json({ error: "Du kannst nur Personen in deinem Team bearbeiten." });
    }
    // VL/VKL: nur Name — keine Rolle, Firma, Position oder Vorgesetzter ändern.
    if (req.body.firstName !== undefined) u.firstName = s(req.body.firstName, 60);
    if (req.body.lastName !== undefined) u.lastName = s(req.body.lastName, 60);
    users[t] = u; save(users);
    return res.json({ ok: true });
  }

  if (callerRole === "admin") {
    if (!(u.role === "employee" && u.teamId === caller)) return res.status(403).json({ error: "Du kannst nur deine eigenen Mitarbeitenden bearbeiten." });
    // Ein Admin darf sich selbst und niemand anderen zum Superadmin machen — er darf hier überhaupt keine Rolle ausser employee vergeben.
    if (req.body.role !== undefined && (req.body.role || "").toString().toLowerCase().trim() !== "employee") return res.status(403).json({ error: "Als Admin kannst du nur Mitarbeitende verwalten." });
  } else {
    if (req.body.role !== undefined) {
      const roleNew = (req.body.role || "").toString().toLowerCase().trim();
      if (!["superadmin", "admin", "employee"].includes(roleNew)) return res.status(400).json({ error: "Ungültige Rolle." });
      if (t === ROOT_ADMIN && roleNew !== "superadmin") return res.status(403).json({ error: "Der Root-Zugang kann nicht herabgestuft werden." });
      u.role = roleNew;
      if (roleNew === "admin" && !Array.isArray(u.entitlements)) u.entitlements = BRANCHES.slice();
      if (roleNew !== "admin") delete u.entitlements;
      if (roleNew !== "employee") delete u.teamId;
    }
  }

  if (req.body.firstName !== undefined) u.firstName = s(req.body.firstName, 60);
  if (req.body.lastName !== undefined) u.lastName = s(req.body.lastName, 60);
  if (req.body.company !== undefined) u.company = s(req.body.company, 100);

  if (callerRole === "superadmin") {
    if (req.body.entitlements !== undefined && u.role === "admin") {
      u.entitlements = (Array.isArray(req.body.entitlements) ? req.body.entitlements : []).filter(b => BRANCHES.includes(b));
    }
    if ((req.body.teamId !== undefined || req.body.teamRef !== undefined) && u.role === "employee") {
      const nt = s(req.body.teamId || req.body.teamRef, 120).toLowerCase();
      if (!nt) return res.status(400).json({ error: "Team fehlt." });
      const teamUser = getUser(nt);
      if (!teamUser || teamUser.role !== "admin") return res.status(400).json({ error: "Team/Admin nicht gefunden." });
      u.teamId = nt;
    }
  }

  // Position/Vorgesetzter (Superadmin und Admin im eigenen Team)
  if (u.role === "employee" && (req.body.position !== undefined || req.body.reportsTo !== undefined)) {
    const hier = checkHierarchy(users, u.teamId,
      req.body.position !== undefined ? req.body.position : u.position,
      req.body.reportsTo !== undefined ? req.body.reportsTo : u.reportsTo, t);
    if (hier.error) return res.status(400).json({ error: hier.error });
    u.position = hier.position; u.reportsTo = hier.reportsTo;
  }

  users[t] = u; save(users);
  res.json({ ok: true });
});

// ── Einladung erstellen ───────────────────────────────────────────────────
app.post("/api/admin/invite", async (req, res) => {
  const ctx = requireRole(req, res, ["superadmin", "admin"]); if (!ctx) return;
  const { email: caller, role } = ctx;
  const s = (v, n) => (v || "").toString().slice(0, n).trim();
  const invEmail = s(req.body.email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(invEmail)) return res.status(400).json({ error: "Ungültige E-Mail." });
  if (getUser(invEmail)) return res.status(409).json({ error: "Es existiert bereits ein Konto mit dieser E-Mail." });
  const invites = loadInv();
  if (Object.values(invites).some(i => i.email === invEmail)) return res.status(409).json({ error: "Für diese E-Mail ist bereits eine Einladung offen." });
  let roleNew, teamId = null, entitlements = null, companyName = "", hier = null;
  if (role === "superadmin" && (req.body.role || "").toString().toLowerCase().trim() === "employee") {
    // Superadmin lädt ein Teammitglied direkt in eine Firma ein.
    roleNew = "employee";
    teamId = s(req.body.teamId || req.body.teamRef, 120).toLowerCase();
    const teamUser = getUser(teamId);
    if (!teamUser || teamUser.role !== "admin") return res.status(400).json({ error: "Firma/Admin nicht gefunden." });
    const users = load();
    const count = Object.values(users).filter(e => e.role === "employee" && e.teamId === teamId).length + Object.values(invites).filter(i => i.role === "employee" && i.teamId === teamId).length;
    if (count >= TEAM_LIMIT) return res.status(400).json({ error: "Teamlimit von " + TEAM_LIMIT + " Mitarbeitenden erreicht." });
    hier = checkHierarchy(users, teamId, req.body.position, req.body.reportsTo, invEmail);
    if (hier.error) return res.status(400).json({ error: hier.error });
  } else if (role === "superadmin") {
    roleNew = "admin";
    entitlements = (Array.isArray(req.body.entitlements) ? req.body.entitlements : BRANCHES).filter(b => BRANCHES.includes(b));
    companyName = s(req.body.company, 100);
    if (!companyName) return res.status(400).json({ error: "Bitte den Firmennamen angeben – er legt die Firma an." });
  } else {
    roleNew = "employee"; teamId = caller;
    const users = load();
    const count = Object.values(users).filter(e => e.role === "employee" && e.teamId === caller).length + Object.values(invites).filter(i => i.role === "employee" && i.teamId === caller).length;
    if (count >= TEAM_LIMIT) return res.status(400).json({ error: "Teamlimit von " + TEAM_LIMIT + " Mitarbeitenden erreicht." });
    hier = checkHierarchy(users, teamId, req.body.position, req.body.reportsTo, invEmail);
    if (hier.error) return res.status(400).json({ error: hier.error });
  }
  const tok = newToken();
  invites[tok] = { email: invEmail, firstName: s(req.body.firstName, 60), lastName: s(req.body.lastName, 60), role: roleNew, invitedBy: caller, teamId, entitlements, companyName, position: hier ? hier.position : null, reportsTo: hier ? hier.reportsTo : null, teamCfg: (roleNew === "admin" ? cleanTeamCfg(req.body.teamCfg) : null), ts: Date.now() };
  saveInv(invites);
  const link = inviteLink(tok);
  const mailed = await sendInvite(invEmail, s(req.body.firstName, 60), roleNew, link);
  res.json({ ok: true, link, mailed });
});

// ── Branchen freischalten (Superadmin) ─────────────────────────────────────
app.post("/api/admin/entitlements", (req, res) => {
  const ctx = requireRole(req, res, ["superadmin"]); if (!ctx) return;
  const t = (req.body.email || "").toLowerCase(); const u = getUser(t);
  if (!u || u.role !== "admin") return res.status(404).json({ error: "Admin nicht gefunden." });
  u.entitlements = (Array.isArray(req.body.entitlements) ? req.body.entitlements : []).filter(b => BRANCHES.includes(b));
  setUser(t, u); res.json({ ok: true, entitlements: u.entitlements });
});

// ── Team-Einstellungen speichern (Superadmin) ──────────────────────────────
app.post("/api/admin/teamcfg", (req, res) => {
  const ctx = requireRole(req, res, ["superadmin"]); if (!ctx) return;
  const t = (req.body.email || "").toLowerCase(); const u = getUser(t);
  if (!u || u.role !== "admin") return res.status(404).json({ error: "Admin nicht gefunden." });
  u.teamCfg = cleanTeamCfg(req.body.teamCfg);
  setUser(t, u); res.json({ ok: true, teamCfg: u.teamCfg });
});

// ── Fortschritt zurücksetzen (gleiche Rechte wie Löschen) ─────────────────
app.post("/api/admin/reset-progress", (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email: caller, role } = ctx;
  const t = (req.body.email || req.body.login || "").toString().trim().toLowerCase();
  if (!t) return res.status(400).json({ error: "Benutzer fehlt." });
  if (t === ROOT_ADMIN) return res.status(403).json({ error: "Root-Zugang kann nicht zurückgesetzt werden." });
  const users = load(); const u = users[t];
  if (!u) return res.status(404).json({ error: "Nutzer nicht gefunden." });
  if (ctx.kind === "lead") {
    if (!canLeadManage(caller, ctx.position, t, u)) {
      return res.status(403).json({ error: "Du kannst den Fortschritt nur bei Personen in deinem Team zurücksetzen." });
    }
  } else if (role === "admin") {
    if (!(u.role === "employee" && u.teamId === caller)) {
      return res.status(403).json({ error: "Du kannst den Fortschritt nur bei deinen eigenen Mitarbeitenden zurücksetzen." });
    }
  }
  // Superadmin: alle ausser Root (bereits geprüft)
  const pd = loadProgress();
  const resetAt = new Date().toISOString();
  pd[t] = { read: [], nsbest: {}, days: [], lastActive: resetAt, resetAt };
  saveProgress(pd);
  u.chats = [];
  u.personalNs = [];
  delete u.coachPlan;
  if (u.stats) u.stats = { wrong: {}, answered: 0, correct: 0 };
  users[t] = u; save(users);
  res.json({ ok: true, resetAt });
});

// ── Nutzer löschen ─────────────────────────────────────────────────────────
app.post("/api/admin/delete-user", (req, res) => {
  const ctx = requireTeamManager(req, res); if (!ctx) return;
  const { email: caller, role } = ctx; const t = (req.body.email || req.body.login || "").toLowerCase();
  if (t === ROOT_ADMIN) return res.status(403).json({ error: "Der Root-Zugang kann nicht gelöscht werden." });
  if (isSuper(t)) return res.status(403).json({ error: "Superadmins können hier nicht gelöscht werden." });
  const users = load(); const u = users[t]; if (!u) return res.status(404).json({ error: "Nutzer nicht gefunden." });
  // Untergebene an den Vorgesetzten des Gelöschten umhängen, damit die
  // Hierarchie geschlossen bleibt (z. B. Berater rücken zum Vertriebsleiter).
  const reparent = () => {
    const neu = u.reportsTo || u.teamId || "";
    Object.keys(users).forEach(k => { if (users[k].reportsTo === t) users[k].reportsTo = neu; });
  };
  if (ctx.kind === "lead") {
    if (!canLeadManage(caller, ctx.position, t, u)) {
      return res.status(403).json({ error: "Du kannst nur Personen in deinem Team löschen." });
    }
    reparent();
    delete users[t]; save(users); return res.json({ ok: true });
  }
  if (role === "admin") {
    if (!(u.role === "employee" && u.teamId === caller)) return res.status(403).json({ error: "Du kannst nur deine eigenen Mitarbeitenden löschen." });
    reparent();
    delete users[t]; save(users); return res.json({ ok: true });
  }
  if (u.role === "admin") {
    Object.keys(users).forEach(k => { if (users[k].role === "employee" && users[k].teamId === t) delete users[k]; });
    const inv = loadInv(); Object.keys(inv).forEach(tok => { if (inv[tok].teamId === t) delete inv[tok]; }); saveInv(inv);
  } else {
    reparent();
  }
  delete users[t]; save(users); res.json({ ok: true });
});

// ── Ganzes Team löschen (Superadmin) ───────────────────────────────────────
app.post("/api/admin/delete-team", (req, res) => {
  const ctx = requireRole(req, res, ["superadmin"]); if (!ctx) return;
  const t = (req.body.email || req.body.login || "").toLowerCase(); const users = load(); const a = users[t];
  if (t === ROOT_ADMIN) return res.status(403).json({ error: "Der Root-Zugang kann nicht gelöscht werden." });
  if (!a || a.role !== "admin") return res.status(404).json({ error: "Team/Admin nicht gefunden." });
  Object.keys(users).forEach(k => { if (users[k].role === "employee" && users[k].teamId === t) delete users[k]; });
  delete users[t]; save(users);
  const inv = loadInv(); Object.keys(inv).forEach(tok => { if (inv[tok].teamId === t) delete inv[tok]; }); saveInv(inv);
  res.json({ ok: true });
});

// ── Einladung löschen ──────────────────────────────────────────────────────
app.post("/api/admin/delete-invite", (req, res) => {
  const ctx = requireRole(req, res, ["superadmin", "admin"]); if (!ctx) return;
  const { email: caller, role } = ctx; const tok = (req.body.token || "").toString();
  const inv = loadInv(); const it = inv[tok]; if (!it) return res.status(404).json({ error: "Einladung nicht gefunden." });
  if (role === "admin" && it.teamId !== caller) return res.status(403).json({ error: "Keine Berechtigung." });
  delete inv[tok]; saveInv(inv); res.json({ ok: true });
});

// ── Superadmin verwalten (nur SR) ──────────────────────────────────────────
app.post("/api/admin/delete-superadmin", (req, res) => {
  const ctx = requireRole(req, res, ["superadmin"]); if (!ctx) return;
  if (ctx.email !== ROOT_ADMIN) return res.status(403).json({ error: "Nur der Root-Zugang darf Superadmins verwalten." });
  const t = (req.body.email || req.body.login || "").toLowerCase();
  if (t === ROOT_ADMIN) return res.status(403).json({ error: "Der Root-Zugang kann nicht gelöscht werden." });
  if (SUPERADMINS.includes(t)) return res.status(400).json({ error: "Die aus der Konfiguration stammenden Superadmins sind dauerhaft und können nicht gelöscht werden." });
  const users = load(); const u = users[t];
  if (!u || u.role !== "superadmin") return res.status(404).json({ error: "Kein Superadmin mit diesem Login gefunden." });
  u.role = "admin"; if (!Array.isArray(u.entitlements)) u.entitlements = BRANCHES.slice();
  users[t] = u; save(users);
  res.json({ ok: true });
});

// ── Termin-Anfragen (öffentliches Buchungs-Widget auf vbv.app) ────────────
const BOOKINGS = path.join(__dirname, "data", "bookings.json");
const BOOK_TO = process.env.BOOKING_EMAIL || "info@globalsana.ch";
const bookHits = {};
app.post("/api/book", async (req, res) => {
  try {
    const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "?").toString().split(",")[0].trim();
    const now = Date.now();
    bookHits[ip] = (bookHits[ip] || []).filter(t => now - t < 3600000);
    if (bookHits[ip].length >= 5) return res.status(429).json({ error: "Zu viele Anfragen. Bitte versuchen Sie es später erneut." });
    const c = (v, n) => (v || "").toString().slice(0, n).trim();
    const b = { name: c(req.body.name, 80), company: c(req.body.company, 100), email: c(req.body.email, 120), phone: c(req.body.phone, 40), slot: c(req.body.slot, 60), note: c(req.body.note, 400), ts: new Date().toISOString() };
    if (!b.name || !b.slot || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) return res.status(400).json({ error: "Bitte Name, E-Mail und Termin angeben." });
    bookHits[ip].push(now);
    let all = []; try { all = JSON.parse(fs.readFileSync(BOOKINGS, "utf8")); } catch {}
    all.push(b); fs.mkdirSync(path.dirname(BOOKINGS), { recursive: true }); fs.writeFileSync(BOOKINGS, JSON.stringify(all, null, 2));
    let mailed = false;
    if (mailer) {
      const html = '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6"><h2 style="margin:0 0 10px">Neue Termin-Anfrage (vbv.gs-academy.ch · Global Sana)</h2>'
        + '<p><b>Termin:</b> ' + b.slot + ' (60 Min · Online)<br><b>Name:</b> ' + b.name + '<br><b>Firma:</b> ' + (b.company || "–") + '<br><b>E-Mail:</b> ' + b.email + '<br><b>Telefon:</b> ' + (b.phone || "–") + '</p>'
        + (b.note ? '<p><b>Nachricht:</b><br>' + b.note.replace(/</g, "&lt;") + '</p>' : "")
        + '<p style="color:#64748b;font-size:13px">Bitte Termin bestätigen und Online-Link an den Interessenten senden.</p></div>';
      try { await mailer.sendMail({ from: MAIL_FROM, to: BOOK_TO, replyTo: b.email, subject: "Termin-Anfrage: " + b.slot + " – " + b.name + (b.company ? " (" + b.company + ")" : ""), html }); mailed = true; }
      catch (e) { console.error("book mail:", e.message); }
    }
    res.json({ ok: true, mailed });
  } catch (e) { console.error(e); res.status(500).json({ error: "Fehler bei der Anfrage." }); }
});

// ── Profi-Vorlesestimme ───────────────────────────────────────────────────
// Zwei Quellen, in dieser Reihenfolge:
//   1. Vorproduziertes Audio im Ordner audio/. Der Dateiname ist der SHA-256
//      des Blocktextes, den die App schickt — kein Abgleich noetig, kein
//      Dienst im Betrieb, keine Kosten, funktioniert auch offline.
//   2. Nur wenn dort nichts liegt: ein Anbieter live (ElevenLabs).
// Faellt beides aus, antwortet die Schnittstelle mit einem Fehler und die App
// schaltet sichtbar auf die Stimme des Geraets um.
const TTS_KEY = process.env.ELEVENLABS_API_KEY || "";
/* Standard: Sarah. Flash = halb so teuer/Credits wie Multilingual v2. */
const TTS_VOICE = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
const TTS_MODEL = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
const AUDIO_DIR = path.join(__dirname, "audio");

function ttsHashFor(model, text) {
  return crypto
    .createHash("sha256")
    .update("v1|" + TTS_VOICE + "|" + model + "|" + text, "utf8")
    .digest("hex");
}
/** Cache-Key: Voice + Model + Text — gleiche Lektion mit neuer Stimme = neuer Hash. */
function ttsCacheHash(text) {
  return ttsHashFor(TTS_MODEL, text);
}
/** Alter Key (nur Text) — für bestehende MP3s bis zur Neu-Generierung. */
function ttsCacheHashLegacy(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}
function vorproduziert(text) {
  try {
    // Aktuelles Modell zuerst, dann schon bezahlte Multilingual-Dateien, dann Legacy
    const candidates = [
      ttsCacheHash(text),
      ttsHashFor("eleven_multilingual_v2", text),
      ttsCacheHashLegacy(text),
    ];
    for (const h of candidates) {
      const p = path.join(AUDIO_DIR, h + ".mp3");
      if (p.startsWith(AUDIO_DIR) && fs.existsSync(p)) return p;
    }
    return null;
  } catch (e) { return null; }
}
function speichereTts(text, buf) {
  try {
    if (!fs.existsSync(AUDIO_DIR)) fs.mkdirSync(AUDIO_DIR, { recursive: true });
    const p = path.join(AUDIO_DIR, ttsCacheHash(text) + ".mp3");
    fs.writeFileSync(p, buf);
    return p;
  } catch (e) {
    console.error("TTS cache write:", e.message);
    return null;
  }
}
function audioVorrat() {
  try { return fs.readdirSync(AUDIO_DIR).filter(f => f.endsWith(".mp3")).length; }
  catch (e) { return 0; }
}

/* Profi-Pfad nur bei konfigurierter ElevenLabs-Stimme.
   Vorproduzierte MP3s allein schalten ihn nicht mehr ein — sonst kann eine
   Schweizer Vorratsstimme die gewünschte weibliche de-DE-Geraetestimme verdecken. */
app.get("/api/tts-status", (req, res) =>
  res.json({ on: !!TTS_KEY, vorproduziert: audioVorrat() }));

/* Fertige Lektions-MP3s aus ChatGPT-/Batch-Import: audio/lessons/<id>.mp3 */
const AUDIO_LESSONS_DIR = path.join(__dirname, "audio", "lessons");
app.get("/api/tts-lesson/:id", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const id = String(req.params.id || "").replace(/[^\w\-]+/g, "_").slice(0, 120);
  if (!id) return res.status(400).json({ error: "Keine Lektions-ID." });
  const p = path.join(AUDIO_LESSONS_DIR, id + ".mp3");
  if (!p.startsWith(AUDIO_LESSONS_DIR) || !fs.existsSync(p)) {
    return res.status(404).json({ error: "Keine Voice-Datei für diese Lektion." });
  }
  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "private, max-age=86400");
  return res.sendFile(p);
});

app.post("/api/tts", async (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  let text = (req.body.text || "").toString().slice(0, 4800).trim();
  if (!text) return res.status(400).json({ error: "Kein Text." });

  const fertig = vorproduziert(text);
  if (fertig) {
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.setHeader("X-TTS-Cache", "hit");
    return res.sendFile(fertig);
  }

  if (!TTS_KEY) return res.status(503).json({ error: "Profi-Stimme nicht konfiguriert." });
  try {
    const r = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + TTS_VOICE + "?output_format=mp3_44100_128", {
      method: "POST",
      headers: { "xi-api-key": TTS_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: TTS_MODEL,
        voice_settings: { stability: 0.55, similarity_boost: 0.75 }
      })
    });
    if (!r.ok) { const t = await r.text().catch(() => ""); console.error("TTS", r.status, t.slice(0, 200)); return res.status(502).json({ error: "TTS-Dienst nicht erreichbar (" + r.status + ")." }); }
    const buf = Buffer.from(await r.arrayBuffer());
    // Einmal bezahlen, danach aus dem Vorrat — Write-through-Cache
    speichereTts(text, buf);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    res.setHeader("X-TTS-Cache", "miss");
    res.send(buf);
  } catch (e) { console.error(e); res.status(500).json({ error: "TTS-Fehler." }); }
});

// ── Geschützter Kurs: nur eingeloggt + aktives Abo ────────────────────────
// Kurs ist für jeden eingeloggten Nutzer erreichbar; die Inhalte werden im
// Frontend je nach Paket (free/starter/pro) freigeschaltet.
app.get("/app", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.redirect("/login.html");
  // Kein Browser-/Proxy-Cache + Cache-Speicher leeren (Service-Worker-Altlasten).
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Clear-Site-Data", "\"cache\"");
  res.setHeader("Surrogate-Control", "no-store");
  sendBrandedHtml(req, res, path.join(__dirname, "protected", "app.html"), "app");
});
// Service Worker und Kill-Pfad immer frisch — nie aus dem CDN-/Browser-Cache.
function sendSw(file, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Service-Worker-Allowed", "/");
  res.sendFile(path.join(__dirname, "public", file));
}
app.get("/sw.js", (_req, res) => sendSw("sw.js", res));
app.get("/sw-v8.js", (_req, res) => sendSw("sw-v8.js", res));
app.get(["/login.html", "/register.html"], (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Clear-Site-Data", "\"cache\"");
  const file = path.basename(req.path);
  const kind = file === "login.html" ? "login" : "register";
  sendBrandedHtml(req, res, path.join(__dirname, "public", file), kind);
});

app.get("/health", (_req, res) => {
  const meta = contentChannel.healthMeta();
  if ((reqAcceptsJson(_req) || _req.query.json === "1")) {
    return res.json({ ok: true, ...meta });
  }
  res.type("text").send("ok");
});
function reqAcceptsJson(req) {
  const a = String(req.headers.accept || "");
  return a.includes("application/json");
}

// ── White-Label Brand-Pack (host → Tenant) ────────────────────────────────
app.get("/api/brand", (req, res) => {
  const email = authFromReq(req);
  const tenant = tenantFor(req);
  const brand = brandFor(req);
  const role = email ? roleOf(email) : null;
  const pos = email ? leadPositionOf(email) : null;
  const canEditDesign = role === "superadmin";
  const canEditLocal = role === "superadmin" || role === "admin" || !!pos;
  res.json({
    ...brand,
    tenant_id: tenant.id,
    tenant_name: tenant.name,
    tenant_domain: (tenant.domains || [])[0] || reqHost(req),
    canEditDesign,
    canEditLocal,
    role: role || null,
    position: pos || null,
  });
});

app.get("/api/brand/logo", (req, res) => {
  const tenant = tenantFor(req);
  const logo = brandLib.logoBuffer(tenantsLib.brandDirForTenant(tenant));
  if (!logo) return res.status(404).end();
  res.setHeader("Content-Type", logo.mime);
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(logo.buffer);
});

app.post("/api/brand", (req, res) => {
  const email = authFromReq(req);
  if (!email) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const role = roleOf(email);
  const pos = leadPositionOf(email);
  const body = req.body || {};
  const tenant = body.tenant_id ? tenantsLib.getTenant(body.tenant_id) : tenantFor(req);
  if (!tenant) return res.status(404).json({ error: "Tenant nicht gefunden." });
  const brandDir = tenantsLib.brandDirForTenant(tenant);
  try {
    if (role === "superadmin" && body.mode !== "local") {
      let logoFile = null;
      if (body.logoBase64 && body.logoFilename) {
        const raw = String(body.logoBase64).replace(/^data:[^;]+;base64,/, "");
        logoFile = { buffer: Buffer.from(raw, "base64"), filename: String(body.logoFilename).slice(0, 120) };
        if (logoFile.buffer.length > 2.5 * 1024 * 1024) {
          return res.status(400).json({ error: "Logo max. 2.5 MB." });
        }
      }
      const brand = brandLib.writeBrandPack(body, logoFile, brandDir);
      return res.json({ ok: true, brand, tenant_id: tenant.id });
    }
    if (role === "superadmin" || role === "admin" || pos) {
      const brand = brandLib.writeLocalBrand({ ...body, brandDir }, tenant.id);
      return res.json({ ok: true, brand: brandLib.loadBrand(brandDir), tenant_id: tenant.id });
    }
    return res.status(403).json({ error: "Keine Berechtigung für Brand-Einstellungen." });
  } catch (e) {
    console.error("brand save", e);
    return res.status(500).json({ error: "Brand konnte nicht gespeichert werden." });
  }
});

// ── Tenants / DNS-Anleitung (Super-Admin) ─────────────────────────────────
app.get("/api/tenants", (req, res) => {
  const email = authFromReq(req);
  if (!email || roleOf(email) !== "superadmin") return res.status(403).json({ error: "Nur Super-Admin." });
  res.json({
    server: tenantsLib.DEFAULT_SERVER,
    tenants: tenantsLib.listTenants(),
    currentHost: reqHost(req),
  });
});

app.get("/api/tenants/:id/dns", (req, res) => {
  const email = authFromReq(req);
  // DNS-Anleitung darf Super-Admin immer sehen; öffentliche Preview mit ?public=1 nur für bekannte Tenants ohne Secrets
  const isSuper = email && roleOf(email) === "superadmin";
  if (!isSuper && req.query.public !== "1") return res.status(403).json({ error: "Nur Super-Admin." });
  const dns = tenantsLib.dnsInstructions(req.params.id);
  if (!dns) return res.status(404).json({ error: "Tenant nicht gefunden." });
  res.json(dns);
});

app.post("/api/tenants", (req, res) => {
  const email = authFromReq(req);
  if (!email || roleOf(email) !== "superadmin") return res.status(403).json({ error: "Nur Super-Admin." });
  try {
    const body = req.body || {};
    const out = tenantsLib.upsertTenant({ ...body, updateBrand: true, forceBrand: !!body.forceBrand });
    // Optional Logo direkt mit dem Kunden anlegen
    if (body.logoBase64 && body.logoFilename) {
      const raw = String(body.logoBase64).replace(/^data:[^;]+;base64,/, "");
      const buf = Buffer.from(raw, "base64");
      if (buf.length > 2.5 * 1024 * 1024) return res.status(400).json({ error: "Logo max. 2.5 MB." });
      const brandDir = tenantsLib.brandDirForTenant(out.tenant);
      brandLib.writeBrandPack(
        {
          name: out.tenant.name,
          claim: body.claim,
          primary: body.primary,
          accent: body.accent,
          domain: (out.tenant.domains || [])[0],
          email: body.email || body.contact,
          footer: body.footer,
          tenant_id: out.tenant.id,
        },
        { buffer: buf, filename: String(body.logoFilename).slice(0, 120) },
        brandDir
      );
    }
    const traefik = tenantsLib.writeTraefikDynamic();
    res.json({ ok: true, ...out, traefikDomains: traefik.domains });
  } catch (e) {
    res.status(400).json({ error: e.message || "Tenant konnte nicht gespeichert werden." });
  }
});

app.post("/api/tenants/:id/status", (req, res) => {
  const email = authFromReq(req);
  if (!email || roleOf(email) !== "superadmin") return res.status(403).json({ error: "Nur Super-Admin." });
  const t = tenantsLib.setStatus(req.params.id, (req.body && req.body.status) || "dns_pending");
  if (!t) return res.status(404).json({ error: "Tenant nicht gefunden." });
  res.json({ ok: true, tenant: t, dns: tenantsLib.dnsInstructions(t.id) });
});

// ── Formular-Tool ─────────────────────────────────────────────────────────
app.get("/api/forms", (req, res) => {
  if (!authFromReq(req)) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  try {
    res.json({ forms: formsLib.listForms(), brand: brandFor(req) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Formulare nicht ladbar." });
  }
});

app.get("/api/forms/:id", (req, res) => {
  if (!authFromReq(req)) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const form = formsLib.getForm(req.params.id);
  if (!form) return res.status(404).json({ error: "Vorlage nicht gefunden." });
  res.json({ form, brand: brandFor(req) });
});

app.post("/api/forms/:id/html", (req, res) => {
  if (!authFromReq(req)) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const form = formsLib.getForm(req.params.id);
  if (!form) return res.status(404).json({ error: "Vorlage nicht gefunden." });
  const brand = brandFor(req);
  const html = formsLib.renderFormHtml(form, brand, req.body && req.body.values, {
    empty: !!(req.body && req.body.empty),
  });
  res.type("html").send(html);
});

app.post("/api/forms/:id/docx", async (req, res) => {
  if (!authFromReq(req)) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const form = formsLib.getForm(req.params.id);
  if (!form) return res.status(404).json({ error: "Vorlage nicht gefunden." });
  try {
    const brand = brandFor(req);
    const buf = await formsLib.buildDocx(form, brand, (req.body && req.body.values) || {});
    const fname = (form.id || "formular") + ".docx";
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    res.setHeader("Content-Disposition", 'attachment; filename="' + fname + '"');
    res.send(buf);
  } catch (e) {
    console.error("docx", e);
    res.status(500).json({ error: e.message || "Word-Export fehlgeschlagen." });
  }
});

app.get("/api/zahlen", (req, res) => {
  if (!authFromReq(req)) return res.status(401).json({ error: "Bitte zuerst einloggen." });
  const p = path.join(__dirname, "content", "zahlen.json");
  try {
    res.json(JSON.parse(fs.readFileSync(p, "utf8")));
  } catch {
    res.json({ version: "0", note: "Keine Zahlen hinterlegt." });
  }
});

// ── Content-Kanal (signierter Pull) ───────────────────────────────────────
app.get("/api/content/status", (req, res) => {
  const email = authFromReq(req);
  if (!email || roleOf(email) !== "superadmin") {
    return res.status(403).json({ error: "Nur Super-Admin." });
  }
  res.json(contentChannel.healthMeta());
});

app.post("/api/content/pull", async (req, res) => {
  const email = authFromReq(req);
  if (!email || roleOf(email) !== "superadmin") {
    return res.status(403).json({ error: "Nur Super-Admin." });
  }
  try {
    const result = await contentChannel.pullContent();
    res.json(result);
  } catch (e) {
    console.error("content pull", e);
    res.status(400).json({ error: e.message || "Content-Pull fehlgeschlagen." });
  }
});

// Öffentliche Seiten (Login/Registrierung/Preise/Assets)
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (_req, res) => res.redirect("/login.html"));

try { formsLib.ensureSeed(); } catch (e) { console.warn("forms seed", e.message); }

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("vbv.gs-academy.ch läuft auf :" + PORT));
