import test from "node:test";
import assert from "node:assert/strict";
import { createTestHarness } from "wrangler";
test("recovery lock denies application APIs and public postcards", async (t) => {
  const h = createTestHarness({
    workers: [
      {
        configPath: "wrangler.jsonc",
        secrets: {
          RECOVERY_LOCKED: "true",
          BETTER_AUTH_URL: "http://127.0.0.1:8787",
          BETTER_AUTH_SECRET: "synthetic-recovery-lock-test-only-secret",
        },
      },
    ],
  });
  await h.listen();
  t.after(() => h.close());
  for (const path of [
    "/api/session",
    "/api/feed",
    "/api/me/export",
    "/p/fixture",
  ]) {
    const response = await h.fetch("http://127.0.0.1:8787" + path);
    assert.equal(response.status, 503);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    assert.equal(
      (await response.json()).error,
      "Recovery verification is in progress.",
    );
  }
});
