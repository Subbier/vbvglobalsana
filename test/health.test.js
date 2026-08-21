const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

test("health endpoint is ready for Azure probes", { timeout: 15_000 }, async (t) => {
  const port = 31_000 + Math.floor(Math.random() * 1_000);
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.resolve(__dirname, ".."),
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      PORT: String(port),
      PUBLIC_URL: `http://127.0.0.1:${port}`,
      COOKIE_DOMAIN: "host",
      JWT_SECRET: "test-only-not-a-production-secret",
      STRIPE_SECRET_KEY: "",
      STRIPE_WEBHOOK_SECRET: "",
      INFOMANIAK_TOKEN: "",
      SMTP_HOST: "",
    },
    stdio: "ignore",
  });

  t.after(() => child.kill());

  let response;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      response = await fetch(`http://127.0.0.1:${port}/health`);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  assert.ok(response, "server did not become ready");
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "ok");
});
