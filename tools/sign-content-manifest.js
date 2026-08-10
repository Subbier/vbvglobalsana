#!/usr/bin/env node
/**
 * Signiert ein Content-Manifest für den White-Label Content-Kanal.
 *
 * Usage:
 *   node tools/sign-content-manifest.js --key private.pem --in manifest.json --out signed.json
 *   node tools/gen-content-keys.js   # erzeugt keypair
 *
 * Manifest ohne signature:
 * {
 *   "version": "2026.08.07",
 *   "files": [{ "path": "forms/x.json", "sha256": "...", "url": "https://..." }]
 * }
 */
"use strict";

const fs = require("fs");
const crypto = require("crypto");
const path = require("path");

function arg(name, def) {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return def;
  return process.argv[i + 1];
}

const keyPath = arg("key");
const inPath = arg("in");
const outPath = arg("out", inPath ? inPath.replace(/\.json$/i, ".signed.json") : "manifest.signed.json");

if (!keyPath || !inPath) {
  console.error("Usage: node tools/sign-content-manifest.js --key private.pem --in manifest.json [--out signed.json]");
  process.exit(1);
}

const pem = fs.readFileSync(keyPath, "utf8");
const body = JSON.parse(fs.readFileSync(inPath, "utf8"));
delete body.signature;
const payload = Buffer.from(JSON.stringify(body), "utf8");
const key = crypto.createPrivateKey(pem);
const sig = crypto.sign(null, payload, key);
body.signature = sig.toString("base64");
fs.writeFileSync(outPath, JSON.stringify(body, null, 2), "utf8");
console.log("signed →", outPath);
