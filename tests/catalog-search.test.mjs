import assert from "node:assert/strict";
import test from "node:test";
import { searchEpisodes } from "../server/providers.ts";

test("episode search selects Apple track IDs and returns a ready-to-save source", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.origin + url.pathname, "https://itunes.apple.com/search");
    assert.equal(url.searchParams.get("media"), "podcast");
    assert.equal(url.searchParams.get("entity"), "podcastEpisode");
    assert.equal(url.searchParams.get("term"), "calculus");
    assert.equal(options.redirect, "manual");
    return Response.json({
      results: [
        {
          trackName: "Calculus episode",
          artistName: "Example educator",
          collectionName: "Math show",
          collectionId: 1501941375,
          trackId: 1000805143809,
          artworkUrl100: "https://is1-ssl.mzstatic.com/image/example.jpg",
        },
        {
          trackName: "Bad ID",
          artistName: "Untrusted",
          collectionId: -1,
          trackId: 9,
        },
        {
          trackName: "",
          collectionId: 123,
          trackId: 456,
        },
      ],
    });
  });
  const { source, results } = await searchEpisodes("calculus");
  assert.equal(source, "Apple Podcasts");
  assert.equal(results.length, 1);
  assert.deepEqual(results[0], {
    title: "Calculus episode",
    creator: "Example educator",
    show_name: "Math show",
    artwork: "https://is1-ssl.mzstatic.com/image/example.jpg",
    url: "https://podcasts.apple.com/podcast/id1501941375?i=1000805143809",
  });
});

test("episode search rejects untrusted artwork origins", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      results: [{
        trackName: "Episode",
        collectionId: 123,
        trackId: 456,
        artworkUrl100: "https://unknown-host.example/cover.png",
      }],
    }),
  );
  const { results } = await searchEpisodes("example");
  assert.equal(results.length, 1);
  assert.equal(results[0].artwork, "");
});

test("episode search fails closed on upstream errors", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }));
  await assert.rejects(searchEpisodes("example"), /Episode search is temporarily unavailable/);
});
