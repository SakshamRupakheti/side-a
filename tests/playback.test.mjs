import test from "node:test";
import assert from "node:assert/strict";
import {
  sourceInfo,
  identity,
  exactEpisode,
  normalizeTitle,
  addSpan,
  validProgress,
  shows,
} from "../shared/playback.ts";
import {
  enclosure,
  allowedFeed,
  readFeed,
  resolvePlayback,
} from "../server/playback.ts";
const feed = shows[4].feed,
  url = "https://lexfridman.com/interview/";
const xml = (items) => "<rss><channel>" + items + "</channel></rss>";
const item = (extra = "", name = "हिन्दी — शिक्षा") =>
  "<item><title>" +
  name +
  "</title><guid>urn:sample</guid><link>" +
  url +
  '</link><enclosure url="https://cdn.simplecast.com/audio/stream.mp3" type="audio/mpeg"/>' +
  extra +
  "</item>";
test("canonical Apple, YouTube and publisher identifiers preserve episode identity", () => {
  assert.equal(
    sourceInfo("https://podcasts.apple.com/us/podcast/lex/id1434243584")
      .hasEpisode,
    false,
  );
  assert.equal(
    sourceInfo("https://podcasts.apple.com/us/podcast/lex/id1434243584?i=1234")
      .episode,
    "1234",
  );
  assert.equal(
    sourceInfo("https://podcasts.apple.com/us/podcast/id1434243584?i=bad")
      .hasEpisode,
    true,
  );
  assert.equal(
    identity("https://youtu.be/abcdefghijk"),
    identity("https://www.youtube.com/watch?v=abcdefghijk"),
  );
  assert.equal(normalizeTitle("शिक्षा — १२!"), "शिक्षा १२");
});
test("bounded public RSS, omitted blocked enclosures and unique publisher match", async () => {
  const episodes = await readFeed(
    new Response(xml(item() + item("<itunes:block>Yes</itunes:block>"))),
    feed,
    "Show",
  );
  assert.equal(episodes.length, 1);
  assert.equal(exactEpisode(episodes, url + "?utm_source=rss"), episodes[0]);
  assert.equal(exactEpisode(episodes, "", "urn:sample"), episodes[0]);
  assert.equal(
    exactEpisode(episodes, "https://other.example.org/clip"),
    undefined,
  );
  assert.equal(exactEpisode([...episodes, ...episodes], url), undefined);
  const bounded = await readFeed(
    new Response(xml(item().repeat(90))),
    feed,
    "Show",
  );
  assert.equal(bounded.length, 24);
  await assert.rejects(
    readFeed(new Response("<!DOCTYPE rss>" + xml(item())), feed, "Show"),
  );
  assert.deepEqual(
    await readFeed(
      new Response(xml(item().replace("audio/mpeg", "video/mp4"))),
      feed,
      "Show",
    ),
    [],
  );
  assert.deepEqual(
    await readFeed(
      new Response(
        xml(item().replace("cdn.simplecast.com", "unvetted.example.org")),
      ),
      feed,
      "Show",
    ),
    [],
  );
});
test("resolver fetches only catalog destinations and never follows server redirects", async (t) => {
  for (const raw of [
    "http://127.0.0.1/a",
    "https://[::1]/rss",
    "https://169.254.169.254",
    "https://user@feeds.simplecast.com/test",
    "https://feeds.simplecast.com:8443/test",
    "https://lexfridman.com.evil.example.org/feed",
    "https://feeds.simplecast.com/a?x=1",
  ])
    assert.equal(allowedFeed(raw), false, raw);
  assert.equal(enclosure("https://private.internal/s", "audio/mpeg"), "");
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (raw, init) => {
    calls++;
    assert.equal(init.redirect, "manual");
    assert.equal(raw, feed);
    throw Error("timeout");
  });
  assert.equal(
    (await resolvePlayback("https://unlisted.example.org/x")).episodes.length,
    0,
  );
  assert.equal(calls, 0);
  assert.equal((await resolvePlayback(url)).match, undefined);
  assert.equal(calls, 1);
});
test("coverage unions observed intervals without converting seeks to listening", () => {
  assert.deepEqual(
    addSpan(
      [
        [0, 5],
        [40, 45],
      ],
      4,
      10,
    ),
    [
      [0, 10],
      [40, 45],
    ],
  );
  const p = {
    item: { url, title: "x", artwork: "", creator: "x" },
    updated: 1,
    duration: 100,
    position: 90,
    complete: false,
    spans: [
      [0, 5],
      [89, 90],
    ],
  };
  assert.ok(validProgress(p));
  assert.equal(validProgress({ ...p, spans: [[0, 200]] }), false);
});
