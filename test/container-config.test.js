const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");

test("container build excludes local secrets", () => {
  const dockerignore = fs.readFileSync(path.join(root, ".dockerignore"), "utf8");
  assert.match(dockerignore, /^\.env$/m);
  assert.match(dockerignore, /^\.env\.\*$/m);
  assert.match(dockerignore, /^keys$/m);
  assert.match(dockerignore, /^data$/m);
});

test("container runs as non-root with a healthcheck", () => {
  const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
  assert.match(dockerfile, /RUN npm ci --omit=dev/);
  assert.match(dockerfile, /^USER node$/m);
  assert.match(dockerfile, /\/health/);
});

test("Azure persistent storage covers every mutable directory", () => {
  const entrypoint = fs.readFileSync(path.join(root, "docker-entrypoint.sh"), "utf8");
  assert.match(entrypoint, /PERSIST_ROOT/);
  for (const directory of ["data", "brand", "tenants", "content", "audio"]) {
    assert.match(entrypoint, new RegExp(`\\b${directory}\\b`));
  }
});
