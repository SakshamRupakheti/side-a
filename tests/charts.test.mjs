import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChart, regionalChart } from "../server/charts.ts";
const row = (id) => ({
  id: { attributes: { "im:id": id } },
  "im:name": { label: "Show" },
  "im:image": [{ label: "https://example.invalid/foo.jpg" }],
});
test("regional positions survive invalid rows and duplicate shows", () => {
  const chart = parseChart({
    feed: { entry: [{}, row("32"), row("32"), row("34")] },
  });
  assert.deepEqual(
    chart.shows.map((s) => s.rank),
    [2, 4],
  );
  assert.equal(chart.shows[0].url, "https://podcasts.apple.com/podcast/id32");
  assert.equal(chart.shows[0].artwork, "");
  assert.equal(chart.updated, null);
  assert.deepEqual(parseChart({ feed: { entry: [] } }).shows, []);
});
test("regional cache coalesces reads and backs off unavailable charts", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async (url) =>
    url.includes("/np/")
      ? new Response("", { status: 503 })
      : Response.json({ feed: { entry: [row("32")] } }),
  );
  await Promise.all([regionalChart("us"), regionalChart("us")]);
  assert.equal(upstream.mock.callCount(), 1);
  await assert.rejects(regionalChart("np"), { status: 503 });
  await assert.rejects(regionalChart("np"), { status: 503 });
  assert.equal(upstream.mock.callCount(), 2);
});
