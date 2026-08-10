/**
 * Multi-Tenant: Kundendomains → Brand-Pack + DNS-Anleitung.
 * App läuft auf unserem Server; Erreichbarkeit über Kunden-Subdomain.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TENANTS_FILE = path.join(ROOT, "data", "tenants.json");

const DEFAULT_SERVER = {
  ipv4: process.env.SERVER_IPV4 || "72.62.155.188",
  ipv6: process.env.SERVER_IPV6 || "2a02:4780:79:b98f::1",
  platform_domain: "vbvglobalsana.agenticit.ch",
};

const SEED = {
  server: DEFAULT_SERVER,
  tenants: [
    {
      id: "globalsana",
      name: "Global Sana",
      company: "Global Sana AG",
      domains: ["vbvglobalsana.agenticit.ch"],
      brandDir: "brand",
      primary: true,
      status: "live",
      contact: "info@globalsana.ch",
      notes: "Standalone-Projekt vbvglobalsana → später vbv.globalsana.ch",
      future_domain: "vbv.globalsana.ch",
    },
  ],
};

function ensure() {
  fs.mkdirSync(path.dirname(TENANTS_FILE), { recursive: true });
  if (!fs.existsSync(TENANTS_FILE)) {
    fs.writeFileSync(TENANTS_FILE, JSON.stringify(SEED, null, 2), "utf8");
    return load();
  }
  const cur = load();
  // Seed-Tenants nachziehen
  ["globalsana"].forEach((id) => {
    if (!cur.tenants.find((t) => t.id === id)) {
      const seed = SEED.tenants.find((t) => t.id === id);
      if (seed) cur.tenants.push(JSON.parse(JSON.stringify(seed)));
    }
  });
  save(cur);
  if (!cur.server) {
    cur.server = { ...DEFAULT_SERVER };
    save(cur);
  }
  return cur;
}

function load() {
  try {
    return JSON.parse(fs.readFileSync(TENANTS_FILE, "utf8"));
  } catch {
    return JSON.parse(JSON.stringify(SEED));
  }
}

function save(data) {
  fs.mkdirSync(path.dirname(TENANTS_FILE), { recursive: true });
  fs.writeFileSync(TENANTS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function listTenants() {
  return ensure().tenants;
}

function getTenant(id) {
  return ensure().tenants.find((t) => t.id === id) || null;
}

function tenantByHost(host) {
  const h = String(host || "")
    .split(":")[0]
    .toLowerCase()
    .trim();
  if (!h) return primaryTenant();
  const all = ensure().tenants;
  return all.find((t) => (t.domains || []).some((d) => d.toLowerCase() === h)) || primaryTenant();
}

function primaryTenant() {
  const all = ensure().tenants;
  return all.find((t) => t.primary) || all[0] || SEED.tenants[0];
}

function brandDirForTenant(tenant) {
  const rel = (tenant && tenant.brandDir) || "brand";
  const abs = path.join(ROOT, rel);
  return abs;
}

/** DNS-Records, die der Kunde beim Domain-Verwalter eintragen muss. */
function dnsInstructions(tenantId) {
  const data = ensure();
  const tenant = getTenant(tenantId);
  if (!tenant) return null;
  const server = { ...DEFAULT_SERVER, ...(data.server || {}) };
  const domain = (tenant.domains || [])[0] || "";
  const parts = domain.split(".");
  // vbv.v3i.ch → host=vbv, zone=v3i.ch
  let recordHost = domain;
  let zone = domain;
  if (parts.length >= 3) {
    recordHost = parts[0];
    zone = parts.slice(1).join(".");
  }
  const records = [
    {
      type: "A",
      host: recordHost,
      name: recordHost,
      fqdn: domain,
      value: server.ipv4,
      ttl: 300,
      note: "Pflicht — zeigt die Subdomain auf unseren Server.",
    },
  ];
  if (server.ipv6) {
    records.push({
      type: "AAAA",
      host: recordHost,
      name: recordHost,
      fqdn: domain,
      value: server.ipv6,
      ttl: 300,
      note: "Optional — IPv6. Wenn dein Verwalter AAAA unterstützt, mit eintragen.",
    });
  }
  return {
    tenant_id: tenant.id,
    company: tenant.company || tenant.name,
    domain,
    zone,
    status: tenant.status || "dns_pending",
    server,
    records,
    steps: [
      "Logge dich bei deinem Domain-Verwalter ein (für Zone: " + zone + ").",
      "Lege einen DNS-Eintrag vom Typ A an: Name/Host «" + recordHost + "» → " + server.ipv4 + ".",
      "Optional AAAA: «" + recordHost + "» → " + (server.ipv6 || "—") + ".",
      "TTL 300 (5 Minuten) ist ok — nach Propagation prüfen wir das Zertifikat automatisch.",
      "Melde uns, sobald die Records gesetzt sind — oder gib uns DNS-Zugang, dann erledigen wir es.",
      "Danach ist die Schule erreichbar unter https://" + domain + "/",
    ],
    check: {
      dig_a: "dig +short " + domain + " A",
      dig_aaaa: "dig +short " + domain + " AAAA",
      expect_a: server.ipv4,
    },
    alternative_cname: {
      note: "Nur falls A-Records nicht möglich: CNAME «" + recordHost + "» → " + server.platform_domain + ". (Manche Verwalter erlauben keinen CNAME auf Apex; bei Subdomain ok.)",
      type: "CNAME",
      host: recordHost,
      value: server.platform_domain,
    },
  };
}

function slugifyId(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^\w\-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function upsertTenant(fields) {
  const data = ensure();
  let id = slugifyId(fields.id || fields.name || fields.company);
  if (!id) throw new Error("Bitte Firmenname oder Tenant-ID angeben.");
  const domainRaw = String(fields.domain || (fields.domains && fields.domains[0]) || "")
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (domainRaw && !/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/.test(domainRaw)) {
    throw new Error("Domain ungültig (Beispiel: vbv.firma.ch).");
  }
  // Domain darf nicht zweimal an verschiedene Tenants gehen
  if (domainRaw) {
    const clash = data.tenants.find(
      (x) => x.id !== id && (x.domains || []).some((d) => d.toLowerCase() === domainRaw)
    );
    if (clash) throw new Error("Domain bereits vergeben an Tenant «" + clash.id + "».");
  }

  let t = data.tenants.find((x) => x.id === id);
  const isNew = !t;
  if (!t) {
    t = {
      id,
      name: fields.name || fields.company || id,
      company: fields.company || fields.name || id,
      domains: [],
      brandDir: "tenants/" + id,
      primary: false,
      status: "dns_pending",
      createdAt: new Date().toISOString(),
    };
    data.tenants.push(t);
  }
  ["name", "company", "status", "contact", "notes", "brandDir"].forEach((k) => {
    if (fields[k] != null && String(fields[k]).trim() !== "") t[k] = String(fields[k]).trim();
  });
  if (Array.isArray(fields.domains) && fields.domains.length) {
    t.domains = fields.domains.map((d) => String(d).toLowerCase().trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean);
  } else if (domainRaw) {
    t.domains = [domainRaw];
  }
  if (!t.domains.length) throw new Error("Bitte die Kunden-Domain angeben (z. B. vbv.firma.ch).");
  save(data);

  // Brand-Ordner + brand.md (neu oder Update Kernfelder)
  const bdir = brandDirForTenant(t);
  fs.mkdirSync(bdir, { recursive: true });
  const md = path.join(bdir, "brand.md");
  const primary = (fields.primary || "#141824").trim();
  const accent = (fields.accent || "#8FE05A").trim();
  const claim = (fields.claim || "Prüfungsvorbereitung").trim();
  const email = (fields.email || fields.contact || "").trim();
  const footer = (fields.footer || (t.company + " · Powered by AgenticIT")).trim();
  const lines = [
    "# Brand Pack — " + (t.company || t.name),
    "",
    "name: " + (t.name || t.id),
    "claim: " + claim,
    'primary: "' + primary + '"',
    'accent: "' + accent + '"',
    'ink: "#141824"',
    'muted: "#8A90A2"',
    'bg: "#F7F8FA"',
    "email: " + email,
    "phone: " + ((fields.phone || "").trim()),
    "domain: " + (t.domains[0] || ""),
    "footer: " + footer,
    "tenant_id: " + t.id,
    "form_hint: ",
    "signature_default: ",
    "",
  ];
  // Neu immer schreiben; Update wenn forceBrand oder Datei fehlt
  if (isNew || fields.forceBrand || !fs.existsSync(md)) {
    fs.writeFileSync(md, lines.join("\n"), "utf8");
  } else if (fields.updateBrand) {
    fs.writeFileSync(md, lines.join("\n"), "utf8");
  }

  writeTraefikDynamic();
  return { tenant: t, dns: dnsInstructions(t.id), created: isNew };
}

/** Traefik File-Provider: alle Kunden-Domains → lokaler Backend (host-network Traefik). */
function writeTraefikDynamic() {
  const data = ensure();
  const domains = [];
  data.tenants.forEach((t) => {
    (t.domains || []).forEach((d) => {
      const host = String(d).toLowerCase().trim();
      // Primary-Domain bleibt über Docker-Labels; File-Provider nur Zusatzdomains
      const primary = (data.server && data.server.platform_domain) || "vbvglobalsana.agenticit.ch";
      if (!host || host === primary) return;
      if (!domains.includes(host)) domains.push(host);
    });
  });
  const dir =
    process.env.TRAEFIK_DYNAMIC_DIR ||
    path.join(ROOT, "traefik-dynamic");
  fs.mkdirSync(dir, { recursive: true });
  // Traefik läuft mit network_mode=host → Backend über published 127.0.0.1:3000
  const backend = process.env.TRAEFIK_BACKEND_URL || "http://127.0.0.1:3000";
  let routers = "";
  domains.forEach((host) => {
    const key = "vbv-tenant-" + host.replace(/[^\w]+/g, "-");
    routers +=
      "    " + key + ":\n" +
      "      rule: \"Host(`" + host + "`)\"\n" +
      "      entryPoints:\n" +
      "        - websecure\n" +
      "      service: vbv-app\n" +
      "      tls:\n" +
      "        certResolver: letsencrypt\n\n";
  });
  if (!routers) {
    routers = "    vbv-tenant-idle:\n      rule: \"Host(`vbv-tenant-idle.invalid`)\"\n      service: vbv-app\n\n";
  }
  const yaml =
    "# Auto-generiert von lib/tenants.js — nicht von Hand pflegen\n" +
    "# Kunden-Domains: " + (domains.join(", ") || "(keine)") + "\n" +
    "http:\n" +
    "  routers:\n" +
    routers +
    "  services:\n" +
    "    vbv-app:\n" +
    "      loadBalancer:\n" +
    "        servers:\n" +
    "          - url: \"" + backend + "\"\n";
  const out = path.join(dir, "tenants.yml");
  fs.writeFileSync(out, yaml, "utf8");
  return { path: out, domains, backend };
}

function setStatus(id, status) {
  const data = ensure();
  const t = data.tenants.find((x) => x.id === id);
  if (!t) return null;
  t.status = status;
  save(data);
  return t;
}

function allDomains() {
  return ensure().tenants.flatMap((t) => t.domains || []);
}

module.exports = {
  ensure,
  listTenants,
  getTenant,
  tenantByHost,
  primaryTenant,
  brandDirForTenant,
  dnsInstructions,
  upsertTenant,
  setStatus,
  allDomains,
  writeTraefikDynamic,
  slugifyId,
  TENANTS_FILE,
  DEFAULT_SERVER,
};
