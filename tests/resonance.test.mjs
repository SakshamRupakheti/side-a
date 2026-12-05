import test from "node:test";
import assert from "node:assert/strict";
import {
  applySignal,
  freshTaste,
  normalized,
  recommend,
  eligibleProgress,
} from "../shared/resonance.ts";
import { library } from "../shared/resonance-library.ts";
import { previewExport } from "../shared/resonance-import.ts";
const now = Date.UTC(2026, 11, 4),
  a = library.find((i) => i.audio),
  base = (id, topic, creator) => ({
    ...a,
    id,
    title: id,
    url: "https://example.org/" + id,
    topics: [topic],
    show: creator,
    creator,
    published: "2025-01-01",
    popularity: (1 + (Number(id.slice(2)) % 7)) / 8,
  });
const catalog = Array.from({ length: 30 }, (_, i) =>
  base(
    "ep" + i,
    i % 3 === 0 ? "Computing" : i % 3 === 1 ? "History" : "Science",
    ["सृजन", "प्रविधि", "Laboratory", "Design"][i % 4],
  ),
);
const active = () => ({ ...freshTaste(), enabled: true });
test("catalog and cold-start fallbacks are bounded, diverse and deterministic", () => {
  assert(library.length >= 100 && library.length <= 200);
  assert(library.some((i) => i.audio));
  assert(library.some((i) => !i.audio));
  const state = freshTaste(),
    r = recommend(library, state, 6, now);
  assert.deepEqual(r, recommend(library, state, 6, now));
  assert(new Set(r.map((x) => x.item.show)).size >= 3);
  assert.deepEqual(recommend([], state), []);
  const sample = recommend(
    [catalog[0], catalog[0], { ...catalog[1], source: "youtube" }],
    state,
  );
  assert.equal(sample.length, 1);
});
test("profile deltas, language normalization, explicit negatives and completion", () => {
  const s = active();
  s.prefs = {
    ...s.prefs,
    favorites: ["सृजन"],
    languages: ["hi"],
    topics: ["Computing"],
  };
  assert.equal(normalized("  नेपाली—भाषा!"), "नेपाली भाषा");
  const hi = { ...catalog[0], language: "hi" };
  const first = recommend([hi, catalog[1]], s, 2, now);
  assert.equal(first[0].item.id, hi.id);
  s.prefs = { ...s.prefs, topics: ["History"], favorites: [], languages: [] };
  assert.equal(
    recommend([hi, catalog[1]], s, 1, now)[0].item.id,
    catalog[1].id,
  );
  assert(applySignal(s, hi, "playback", 2, now));
  const snapshot = JSON.stringify(s);
  assert(!applySignal(s, hi, "playback", 2, now + 1000));
  assert.equal(JSON.stringify(s), snapshot);
  assert(applySignal(s, hi, "playback", 4, now + 1000, true, now + 1000));
  assert(
    !recommend(catalog, s, 30, now + 1000).some((x) => x.item.id === hi.id),
  );
  applySignal(s, catalog[1], "feedback", -5, now);
  assert(
    !recommend(catalog, s, 30, now).some((x) => x.item.id === catalog[1].id),
  );
  const recent = active(),
    older = active();
  applySignal(recent, hi, "feedback", 5, now, false, now);
  applySignal(older, hi, "feedback", 5, now - 90 * 86400000, false, now);
  assert.equal(
    older.recent["topic:Computing"],
    recent.recent["topic:Computing"] / 2,
  );
});
test("only first-party, independently identified and confirmed export evidence is used", () => {
  const p = {
    item: {
      url: a.url,
      publisherUrl: a.url,
      title: "ignored",
      creator: "",
      artwork: "",
    },
    position: 300,
    duration: 900,
    updated: now,
    spans: [
      [0, 150],
      [100, 160],
    ],
    complete: false,
  };
  const data = {
    version: 1,
    user: { email: "a@example.invalid" },
    playback: [
      p,
      p,
      {
        ...p,
        item: { ...p.item, url: "https://open.spotify.com/episode/test" },
      },
      {
        ...p,
        item: { ...p.item, url: "https://www.youtube.com/watch?v=abcdefghijk" },
      },
      { ...p, item: { ...p.item, publisherUrl: "https://other.example.org" } },
    ],
  };
  assert.deepEqual(previewExport(data, data.user.email, now), [
    { id: a.id, value: 2, at: now },
  ]);
  assert.throws(() => previewExport(data, "other"));
  assert.equal(
    eligibleProgress(a, {
      ...p,
      position: 899,
      complete: true,
      spans: [[890, 899]],
    }),
    0,
  );
  const s = active();
  applySignal(s, a, "import", 2, now, false, now);
  assert(s.recent["show:" + normalized(a.show)] > 0);
  const weight = s.recent["show:" + normalized(a.show)];
  applySignal(s, a, "playback", 2, now, false, now);
  assert.equal(s.recent["show:" + normalized(a.show)], weight);
  assert.deepEqual(
    recommend(library, s, 6, now),
    recommend(library, s, 6, now),
  );
});
test("synthetic chronological holdout compares personalized and popularity ranks", (t) => {
  const trainingCutoff = now - 86400000;
  const metrics = (ordered, target) => {
    const pos = ordered.slice(0, 10).findIndex((x) => x.id === target.id);
    return [
      Number(pos >= 0),
      pos < 0 ? 0 : 1 / Math.log2(pos + 2),
      new Set(ordered.slice(0, 10).map((i) => i.creator)).size,
    ];
  };
  const scores = [[], []];
  const started = performance.now();
  for (let p = 0; p < 3; p++) {
    const s = active(),
      train = catalog[p],
      target = catalog[p + 12];
    applySignal(s, train, "playback", 4, trainingCutoff, true, trainingCutoff);
    const candidates = catalog.filter((i) => i.id !== train.id);
    const ranked = recommend(candidates, s, 10, now).map((r) => r.item);
    scores[0].push(metrics(ranked, target));
    scores[1].push(
      metrics(
        candidates.toSorted(
          (a, b) => b.popularity - a.popularity || a.id.localeCompare(b.id),
        ),
        target,
      ),
    );
  }
  const avg = (rows) =>
    [0, 1, 2].map((k) =>
      Number((rows.reduce((x, r) => x + r[k], 0) / rows.length).toFixed(3)),
    );
  t.diagnostic(
    "Three synthetic holdouts [Recall@10, NDCG@10, distinct creators@10]: resonance " +
      avg(scores[0]) +
      "; synthetic pre-cutoff popularity " +
      avg(scores[1]) +
      "; " +
      (performance.now() - started).toFixed(1) +
      " ms total.",
  );
  const begin = performance.now();
  recommend(library, active(), 6, now);
  t.diagnostic(
    "Real " +
      library.length +
      "-episode cold rank: " +
      (performance.now() - begin).toFixed(2) +
      " ms locally.",
  );
});
