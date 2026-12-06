import {
  addSpan,
  validListen,
  validProgress,
  sourceInfo,
  type Episode,
  type Listen,
  type Progress,
  type Resolution,
  type Span,
} from "../shared/playback";
import { api } from "./ui";
export type Track = Listen;
type State =
  | "idle"
  | "resolving"
  | "ready"
  | "playing"
  | "paused"
  | "buffering"
  | "ended"
  | "error";
export class PlaybackEngine {
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  private revision = 0;
  snapshot = () => this.revision;
  private emit() {
    this.revision++;
    for (const fn of this.listeners) fn();
  }
  audio: HTMLAudioElement | null = null;
  state: State = "idle";
  item?: Track;
  result?: Resolution;
  native?: Episode;
  notice = "";
  position = 0;
  duration = 0;
  expanded = false;
  queue: Track[] = [];
  history: Progress[] = [];
  private generation = 0;
  private savedAt = 0;
  private lastServer = 0;
  private dirty = false;
  constructor(privateScope: string) {
    this.scope = privateScope;
  }
  readonly scope: string;
  private get key() {
    return "suni-playback-" + this.scope;
  }
  attach(audio: HTMLAudioElement) {
    let forgotten = false;
    this.audio = audio;
    try {
      const data = JSON.parse(localStorage.getItem(this.key) || "{}");
      this.queue = (Array.isArray(data.queue) ? data.queue : [])
        .filter(validListen)
        .slice(0, 32);
      this.history = (Array.isArray(data.history) ? data.history : [])
        .filter(validProgress)
        .slice(0, 32);
    } catch {
      /* Storage can be unavailable. */
    }
    if (this.scope !== "guest" && this.scope !== "loading")
      void api<{ scope: string; items: Progress[] }>("/me/playback")
        .then((data) => {
          if (forgotten || this.audio !== audio || data.scope !== this.scope)
            return;
          const remote = data.items.filter(validProgress);
          const recent = this.history[0];
          if (
            recent &&
            recent.updated >
              (remote.find((p) => p.item.url === recent.item.url)?.updated ?? 0)
          ) {
            void api("/me/playback", "PUT", {
              scope: this.scope,
              progress: recent,
            }).catch(() => {});
          }
          for (const p of remote) this.remember(p);
          this.persist();
          this.emit();
        })
        .catch(() => {});
    const forget = (event: Event) => {
      if ((event as CustomEvent).detail === this.scope) {
        forgotten = true;
        this.dirty = false;
        this.stop();
        this.history = [];
        this.queue = [];
      }
    };
    const cleared = (event: StorageEvent) => {
      if (event.key === this.key && event.newValue === null)
        forget(new CustomEvent("playback-forget", { detail: this.scope }));
    };
    window.addEventListener("storage", cleared);
    window.addEventListener("playback-forget", forget);
    this.emit();
    return () => {
      window.removeEventListener("storage", cleared);
      window.removeEventListener("playback-forget", forget);
      this.checkpoint(true);
      this.generation++;
      this.audio = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      this.clearMedia();
    };
  }
  private persist() {
    if (this.scope === "loading") return;
    try {
      localStorage.setItem(
        this.key,
        JSON.stringify({ queue: this.queue, history: this.history }),
      );
    } catch {
      /* Private storage or quota. */
    }
  }
  private remember(p: Progress) {
    const prev = this.history.find((i) => i.item.url === p.item.url);
    if (prev && prev.updated >= p.updated) return;
    this.history = [p, ...this.history.filter((i) => i !== prev)]
      .sort((a, b) => b.updated - a.updated)
      .slice(0, 32);
  }
  checkpoint(sync = false, ended = false) {
    const a = this.audio,
      item = this.item;
    if (
      !a ||
      !item ||
      !this.native ||
      !Number.isFinite(a.duration) ||
      !a.duration ||
      !a.played.length ||
      !this.dirty
    )
      return;
    const old = this.history.find(
      (p) =>
        p.item.url === item.url && p.item.publisherUrl === item.publisherUrl,
    );
    let spans: Span[] = old?.spans ?? [];
    for (let i = 0; i < a.played.length; i++)
      spans = addSpan(
        spans,
        a.played.start(i),
        Math.min(a.duration, a.played.end(i)),
      );
    const heard = spans.reduce((n, [s, e]) => n + e - s, 0);
    if (!heard) return;
    const updated = Date.now();
    const progress = {
      item,
      spans,
      position: Math.min(a.duration, a.currentTime),
      duration: a.duration,
      complete: !!old?.complete || (ended && heard >= a.duration * 0.9),
      updated,
    };
    this.remember(progress);
    this.persist();
    this.savedAt = updated;
    if (
      this.scope !== "guest" &&
      this.scope !== "loading" &&
      (ended ||
        updated - this.lastServer > 120000 ||
        (sync && updated - this.lastServer > 15000))
    ) {
      this.lastServer = updated;
      void api<{ resonanceChanged?: boolean }>("/me/playback", "PUT", {
        scope: this.scope,
        progress,
      })
        .then((r) => {
          if (r.resonanceChanged)
            window.dispatchEvent(new Event("suni-resonance-changed"));
        })
        .catch(() => {
          this.lastServer = 0;
        });
    }
    this.dirty = false;
  }
  private clearMedia() {
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = null;
      for (const k of [
        "play",
        "pause",
        "seekto",
        "seekbackward",
        "seekforward",
      ] as const)
        try {
          navigator.mediaSession.setActionHandler(k, null);
        } catch {
          /* unsupported */
        }
    }
  }
  private reset() {
    this.generation++;
    this.checkpoint(true);
    this.native = undefined;
    this.result = undefined;
    const a = this.audio;
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    this.clearMedia();
    this.position = 0;
    this.duration = 0;
    this.notice = "";
    this.dirty = false;
    this.lastServer = 0;
    this.savedAt = 0;
  }
  async select(track: Track, catalog?: string, auto = true) {
    this.reset();
    const previous = this.history.find((p) => p.item.url === track.url)
      ?.item as Track | undefined;
    if (!catalog && !track.publisherUrl && previous?.publisherUrl)
      track = {
        ...track,
        publisherUrl: previous.publisherUrl,
        catalog: previous.catalog,
      };
    this.item = {
      url: track.url,
      title: track.title,
      creator: track.creator,
      artwork: track.artwork,
      entryId: track.entryId,
      publisherUrl: track.publisherUrl,
      catalog: track.catalog,
    };
    this.state = "resolving";
    this.expanded = !auto || this.expanded;
    this.emit();
    const version = this.generation;
    try {
      const result = await api<Resolution>("/playback", "POST", {
        url: catalog ? track.url : track.publisherUrl || track.url,
        catalog: catalog || track.catalog,
      });
      if (version !== this.generation) return;
      this.result = result;
      const ep =
        result.match ||
        (!catalog && track.publisherUrl
          ? result.episodes.find((e) => e.url === track.publisherUrl)
          : undefined);
      if (ep) {
        this.start(this.item, ep, auto);
        return;
      }
      this.state = "ready";
      this.expanded = true;
    } catch (e) {
      if (version !== this.generation) return;
      this.notice = e instanceof Error ? e.message : "Source unavailable.";
      this.state = "error";
      this.expanded = true;
    }
    this.emit();
  }
  start(track: Track, ep: Episode, auto = true) {
    const a = this.audio;
    if (!a) return;
    this.reset();
    this.item = {
      ...track,
      publisherUrl: ep.url,
      catalog: track.catalog || sourceInfo(track.url).apple || undefined,
      artwork:
        ep.artwork || (track.artwork.startsWith("/art/") ? track.artwork : ""),
    };
    this.native = ep;
    this.state = "ready";
    a.src = ep.audio;
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.title,
        artist: ep.creator,
      });
      for (const [k, fn] of Object.entries({
        play: () => void this.play(),
        pause: () => a.pause(),
        seekbackward: () => this.seek(this.position - 15),
        seekforward: () => this.seek(this.position + 30),
        seekto: (d: MediaSessionActionDetails) => this.seek(d.seekTime ?? 0),
      }))
        try {
          navigator.mediaSession.setActionHandler(k as MediaSessionAction, fn);
        } catch {
          /* unsupported */
        }
    }
    a.load();
    this.emit();
    if (auto) void this.play();
  }
  async play() {
    const a = this.audio,
      version = this.generation;
    if (!a || !this.native) return;
    try {
      await a.play();
    } catch (e) {
      if (version !== this.generation) return;
      const blocked = e instanceof DOMException && e.name === "NotAllowedError";
      this.state = blocked ? "paused" : "error";
      this.notice = blocked
        ? "Press play to start."
        : "Publisher audio could not start. Open the original source or retry.";
      this.emit();
    }
  }
  event(type: string) {
    const a = this.audio;
    if (!a || !this.native || a.currentSrc !== this.native.audio) return;
    if (type === "loadedmetadata") {
      this.duration = Number.isFinite(a.duration) ? a.duration : 0;
      const p = this.history.find(
        (i) =>
          i.item.url === this.item?.url &&
          i.item.publisherUrl === this.item?.publisherUrl,
      );
      if (p && !p.complete && p.position < this.duration - 1)
        a.currentTime = p.position;
    } else if (type === "playing") {
      if (a.paused) return;
      this.state = "playing";
      this.notice = "";
    } else if (type === "pause") {
      if (!a.paused || a.ended) return;
      this.state = "paused";
      this.dirty = true;
      this.checkpoint(true);
    } else if (type === "waiting" && !a.paused) this.state = "buffering";
    else if (type === "error" && a.error) {
      this.state = "error";
      this.notice = "Publisher audio is unavailable. Try the original source.";
    } else if (type === "ended" && a.ended) {
      this.state = "ended";
      this.dirty = true;
      this.checkpoint(true, true);
      if (this.queue.length) {
        const [next, ...rest] = this.queue;
        this.setQueue(rest);
        void this.select(next);
        return;
      }
    } else if (type === "timeupdate") {
      this.position = a.currentTime;
      if (!a.paused && !a.seeking) this.dirty = true;
      if (Date.now() - this.savedAt >= 10000) this.checkpoint();
    }
    this.emit();
  }
  toggle() {
    if (this.audio?.paused) void this.play();
    else this.audio?.pause();
  }
  seek(n: number) {
    if (this.audio && this.duration > 0)
      this.audio.currentTime = Math.max(0, Math.min(this.duration, n));
  }
  expand(on: boolean) {
    this.expanded = on;
    this.emit();
  }
  stop() {
    this.reset();
    this.item = undefined;
    this.state = "idle";
    this.expanded = false;
    this.emit();
  }
  setQueue(list: Track[]) {
    this.queue = list.slice(0, 32);
    this.persist();
    this.emit();
  }
  enqueue(t: Track, next = false) {
    const list = this.queue.filter((x) => x.url !== t.url);
    this.setQueue(next ? [t, ...list] : [...list, t]);
  }
}
