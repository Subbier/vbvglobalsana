#!/usr/bin/env node
"use strict";
const t = require("../lib/tenants");
const out = t.upsertTenant({
  id: "globalsana",
  name: "Global Sana",
  company: "Global Sana AG",
  domain: "vbvglobalsana.agenticit.ch",
  claim: "Versicherungen, Finanzen und Vorsorge",
  primary: "#1770B7",
  accent: "#9EBB27",
  email: "info@globalsana.ch",
  footer: "Global Sana · Powered by AgenticIT",
  notes: "Provisorium → später vbv.globalsana.ch",
  updateBrand: true,
  forceBrand: true,
  status: "dns_pending",
});
console.log(
  JSON.stringify(
    {
      id: out.tenant.id,
      domains: out.tenant.domains,
      status: out.tenant.status,
      records: out.dns.records,
      traefik: t.writeTraefikDynamic(),
    },
    null,
    2
  )
);
