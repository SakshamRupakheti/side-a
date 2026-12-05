import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.PLAYWRIGHT_CORE ||
    require.resolve("playwright-core", {
      paths: [process.cwd(), process.cwd() + "/.wrangler/browser-check"],
    }),
);
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const base = "http://127.0.0.1:8792",
  out = process.env.PLAYBACK_SCREENSHOTS || ".wrangler/playback-review";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PLAYBACK_BROWSER || "msedge",
  headless: true,
});
const p = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
p.on("pageerror", (e) => console.log("Page error", e.message));
p.on("requestfailed", (r) => {
  if (r.resourceType() === "media")
    console.log("media", new URL(r.url()).hostname, r.failure()?.errorText);
});
const req = p.context().request;
const post = (path, data, method = "POST") =>
  req.fetch(base + "/api" + path, { method, data, headers: { Origin: base } });
try {
  const name = "play" + Date.now().toString(36);
  assert.equal(
    (
      await post("/auth/sign-up/email", {
        name,
        email: name + "@example.com",
        password: crypto.randomUUID(),
      })
    ).status(),
    200,
  );
  assert(
    (
      await post(
        "/me/profile",
        {
          username: name,
          display_name: name,
          bio: "",
          published: false,
          show_finished: false,
          show_shows: false,
          show_replays: false,
          show_badges: false,
        },
        "PUT",
      )
    ).ok(),
  );
  await p.goto(base + "/discover");
  await p
    .getByRole("button", { name: "Listen to The Intelligence of Plants" })
    .click();
  await p.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 1,
    null,
    { timeout: 30000 },
  );
  console.log(
    "real publisher audio",
    await p
      .locator("audio")
      .evaluate((a) => ({
        host: new URL(a.currentSrc).hostname,
        duration: a.duration,
        position: a.currentTime,
      })),
  );
  const before = await p.locator("audio").evaluate((a) => {
    window.testAudio = a;
    return a.currentTime;
  });
  await p.getByRole("link", { name: "Trending", exact: true }).click();
  await p.waitForFunction(
    (t) =>
      window.testAudio === document.querySelector("audio") &&
      window.testAudio.currentTime > t,
    before,
  );
  await p.getByRole("button", { name: "Expand player" }).click();
  await p.getByLabel("Playback speed").last().selectOption("1.5");
  await p.getByRole("button", { name: "Forward 30 seconds" }).click();
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Pause", exact: true })
    .click();
  assert(
    await p
      .locator("audio")
      .evaluate(
        (a) => a.paused && a.currentTime >= 30 && a.playbackRate === 1.5,
      ),
  );
  await p.getByRole("button", { name: "Add to queue", exact: true }).click();
  await p.screenshot({ path: out + "/desktop.png" });
  await p.setViewportSize({ width: 375, height: 812 });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.screenshot({ path: out + "/mobile.png" });
  await p.getByRole("button", { name: "Timestamped Liner Note" }).click();
  await p.getByRole("heading", { name: "Favorite moments" }).waitFor();
  await p.getByLabel("Short title").last().fill("A question worth keeping");
  await p.getByRole("button", { name: "Save listen", exact: true }).click();
  await p.getByText("Added to your collection.", { exact: true }).waitFor();
  const diary = await (await req.get(base + "/api/me/diary")).json();
  assert.equal(diary.entries.length, 1);
  assert.equal(diary.entries[0].shared, false);
  console.log(
    "private original and moment",
    diary.entries[0].url,
    diary.entries[0].experience.moments[0].timestamp,
  );
  await p.goto(base + "/");
  await p.getByRole("heading", { name: "Continue listening" }).waitFor();
  await p.getByRole("button", { name: "Open playback queue" }).click();
  await p
    .getByRole("button", { name: "Remove The Intelligence of Plants" })
    .waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".continue-listen button").first().click();
  await p.waitForFunction(
    () => document.querySelector("audio")?.currentTime >= 30,
  );
  console.log(
    "queue and resume restored",
    await p.locator("audio").evaluate((a) => a.currentTime),
  );
  await p.getByRole("link", { name: "Explore" }).click();
  await p
    .getByRole("button", { name: "Browse episodes of Lex Fridman Podcast" })
    .click();
  await p.locator(".episode-list li").first().waitFor({ timeout: 20000 });
  const episodes = p.locator(".episode-list li");
  assert((await episodes.count()) > 1);
  console.log("Lex publisher picker", await episodes.count());
  await p.keyboard.press("Escape");
  await p.goto(base + "/");
  await p
    .getByRole("button", {
      name: "Listen to The Intelligence of Plants",
      exact: true,
    })
    .first()
    .click();
  await p.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 25,
  );
  const yt = await post("/me/entries", {
    ...diary.entries[0],
    url: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
    title: "YouTube official player fixture",
    import_key: crypto.randomUUID(),
  });
  assert.equal(yt.status(), 201);
  await p.reload();
  await p
    .getByRole("button", { name: "Listen to YouTube official player fixture" })
    .first()
    .click();
  const video = p.locator("iframe.play-video");
  await video.waitFor();
  assert((await video.boundingBox()).height >= 200);
  assert(await p.locator("audio").evaluate((a) => a.paused));
  await p.keyboard.press("Escape");
  assert.equal(await video.count(), 0);
  console.log(
    "Saved collection played; visible YouTube iframe stopped on close.",
  );
  await p.goto(base + "/discover");
  let release, started;
  const pending = new Promise((resolve) => (release = resolve)),
    intercepted = new Promise((resolve) => (started = resolve));
  await p.route("**/api/playback", async (route) => {
    const u = route.request().postDataJSON().url;
    if (!u.includes("songexploder.net")) return route.continue();
    started();
    await pending;
    await route.fulfill({
      json: { episodes: [], reason: "Superseded fixture" },
    });
  });
  await p.getByRole("button", { name: /Listen to Lorde/ }).click();
  await intercepted;
  await p
    .getByRole("button", { name: "Listen to The Intelligence of Plants" })
    .click();
  await p.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 0,
  );
  release();
  await p.waitForFunction(
    () =>
      document.querySelector(".track-info b")?.textContent ===
      "The Intelligence of Plants",
  );
  assert.equal(await p.getByText("Superseded fixture").count(), 0);
  console.log("Late provider response discarded.");
} finally {
  // The fresh browser context contains only the synthetic account created above.
  try {
    await post("/me/account", { confirmation: "DELETE" }, "DELETE");
  } finally {
    await browser.close();
  }
}
