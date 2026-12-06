import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

test("one native transport restores the queue, rejects stale resolutions and counts played ranges across a seek", async (t) => {
  const server = await createServer({
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    logLevel: "error",
  });
  t.after(() => server.close());
  const { PlaybackEngine } = await server.ssrLoadModule(
    "/src/playback-engine.ts",
  );
  const values = new Map();
  globalThis.localStorage = {
    getItem: (k) => values.get(k),
    setItem: (k, v) => values.set(k, v),
  };
  globalThis.window = new EventTarget();
  const first = {
    url: "https://example.org/first",
    title: "First",
    creator: "Publisher",
    artwork: "",
  };
  const second = {
    ...first,
    url: "https://example.org/second",
    title: "Second",
  };
  const episode = (t) => ({
    ...t,
    aliases: [],
    audio: "https://cdn.simplecast.com/" + t.title + ".mp3",
    guid: t.url,
    feed: "",
  });
  let release;
  const slow = new Promise((resolve) => (release = resolve));
  t.mock.method(globalThis, "fetch", async (_path, init) => {
    const item = JSON.parse(init.body).url === first.url ? first : second;
    if (item === first) await slow;
    return Response.json({ episodes: [], match: episode(item) });
  });
  const audio = {
    src: "",
    get currentSrc() {
      return this.src;
    },
    currentTime: 0,
    duration: 100,
    paused: true,
    seeking: false,
    ended: false,
    played: { length: 1, start: () => 0, end: () => 5 },
    load() {},
    removeAttribute() {
      this.src = "";
    },
    pause() {
      this.paused = true;
    },
    async play() {
      this.paused = false;
    },
  };
  const e = new PlaybackEngine("guest");
  const detach = e.attach(audio);
  const a = e.select(first);
  await e.select(second);
  release();
  await a;
  assert.equal(e.item.url, second.url);
  e.event("loadedmetadata");
  e.event("playing");
  assert.equal(e.state, "playing");
  e.seek(90);
  e.event("timeupdate");
  audio.pause();
  e.event("pause");
  assert.deepEqual(e.history[0].spans, [[0, 5]]);
  assert.equal(e.history[0].complete, false);
  e.enqueue(first);
  e.enqueue(second, true);
  assert.deepEqual(
    e.queue.map((t) => t.url),
    [second.url, first.url],
  );
  e.setQueue([first]);
  detach();
  const resumed = new PlaybackEngine("guest");
  const detachAgain = resumed.attach(audio);
  assert.equal(resumed.queue[0].url, first.url);
  audio.currentTime = 0;
  await resumed.select(second);
  resumed.event("loadedmetadata");
  assert.equal(audio.currentTime, 90);
  audio.currentTime = 100;
  audio.ended = true;
  resumed.event("ended");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(resumed.item.url, first.url);
  assert.equal(resumed.queue.length, 0);
  assert.equal(
    resumed.history.find((p) => p.item.url === second.url).complete,
    false,
  );
  audio.play = async () => {
    throw new DOMException("Gesture required", "NotAllowedError");
  };
  await resumed.play();
  assert.equal(resumed.state, "paused");
  detachAgain();
  // A sync already in flight must not repopulate a forgotten account's disk state.
  const scope = "synthetic-owner";
  const pending = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", () => pending.promise);
  const signedIn = new PlaybackEngine(scope);
  const detachPrivate = signedIn.attach(audio);
  window.dispatchEvent(new CustomEvent("playback-forget", { detail: scope }));
  pending.resolve(Response.json({ scope, items: resumed.history }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(signedIn.history, []);
  assert.equal(values.has("suni-playback-" + scope), false);
  detachPrivate();
});
