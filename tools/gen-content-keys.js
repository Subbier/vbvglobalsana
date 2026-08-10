#!/usr/bin/env node
/** Erzeugt Ed25519-Keypair für den Content-Kanal. */
"use strict";
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");

const dir = process.argv[2] || path.join(__dirname, "..", "keys");
fs.mkdirSync(dir, { recursive: true });
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const pubPem = publicKey.export({ type: "spki", format: "pem" });
const privPem = privateKey.export({ type: "pkcs8", format: "pem" });
const pubDer = publicKey.export({ type: "spki", format: "der" });
// raw 32-byte key = letzte 32 Bytes des SPKI-DER
const raw = pubDer.slice(-32);
fs.writeFileSync(path.join(dir, "content-private.pem"), privPem);
fs.writeFileSync(path.join(dir, "content-public.pem"), pubPem);
fs.writeFileSync(path.join(dir, "content-public.b64"), raw.toString("base64"));
console.log("Keys in", dir);
console.log("CONTENT_PUBKEY=" + raw.toString("base64"));
