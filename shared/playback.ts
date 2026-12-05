export interface Listen {
  url: string;
  title: string;
  creator: string;
  artwork: string;
  entryId?: string;
  publisherUrl?: string;
  catalog?: string;
}
export interface Episode extends Listen {
  audio: string;
  guid: string;
  feed: string;
  aliases: string[];
}
export interface Resolution {
  episodes: Episode[];
  match?: Episode;
  video?: string;
  show?: string;
  reason?: string;
}
export const shows = [
  {
    id: "1501941375",
    name: "Figuring Out with Raj Shamani",
    feed: "https://anchor.fm/s/f5347ab0/podcast/rss",
    publisher: "podcasters.spotify.com/pod/show/rajshamani/",
  },
  {
    id: "1490896085",
    name: "The Ranveer Show",
    feed: "https://feeds.simplecast.com/7PWFZi_d",
    publisher: "the-ranveer-show.simplecast.com/",
  },
  {
    id: "1596106739",
    name: "Sushant Pradhan Podcast",
    feed: "https://feed.podbean.com/podcast7e6/feed.xml",
    publisher: "podcast7e6.podbean.com/",
  },
  {
    id: "1567796187",
    name: "ON AIR with Sanjay Silwal Gupta",
    feed: "https://anchor.fm/s/54c6466c/podcast/rss",
    publisher: "podcasters.spotify.com/pod/show/becomingsanjay/",
  },
  {
    id: "1434243584",
    name: "Lex Fridman Podcast",
    feed: "https://lexfridman.com/feed/podcast/",
    publisher: "lexfridman.com/",
  },
];
export function webUrl(raw: unknown) {
  try {
    if (typeof raw !== "string" || raw.length > 2048) return null;
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ||
      /\.(internal|localhost|local|test|invalid)$/i.test(u.hostname)
    )
      return null;
    return u;
  } catch {
    return null;
  }
}
export const publisherArtHosts = [
  "lexfridman.com",
  "pbcdn1.podbean.com",
  "image.simplecastcdn.com",
  "d3t3ozftmdmh3i.cloudfront.net",
];
export function publisherArt(raw: string) {
  const u = webUrl(raw);
  return u && publisherArtHosts.includes(u.hostname) ? u.href : "";
}
export function sourceInfo(raw: string) {
  const u = webUrl(raw);
  const apple =
    u?.hostname === "podcasts.apple.com" &&
    /\/id(\d{1,16})\/?$/.exec(u.pathname);
  const episode = u?.searchParams.get("i") || "";
  const video =
    u?.hostname === "youtu.be"
      ? u.pathname.slice(1)
      : u &&
          [
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
          ].includes(u.hostname)
        ? u.pathname === "/watch"
          ? u.searchParams.get("v")
          : u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1]
        : "";
  return {
    apple: apple ? apple[1] : "",
    episode: /^\d{1,16}$/.test(episode) ? episode : "",
    hasEpisode: !!apple && !!u?.searchParams.has("i"),
    video: video && /^[\w-]{11}$/.test(video) ? video : "",
  };
}
export function identity(raw: string) {
  const u = webUrl(raw);
  if (!u) return "";
  const { video } = sourceInfo(raw);
  if (video) return "youtube:" + video;
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (k.startsWith("utm_") || k === "si") u.searchParams.delete(k);
  return u.href.replace(/\/$/, "");
}
export function normalizeTitle(title: string) {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}
// Only identifiers from the same verified feed can authorize automatic play.
export function exactEpisode(items: Episode[], url: string, guid = "") {
  const id = identity(url);
  const found = items.filter(
    (e) =>
      (guid && e.guid === guid) ||
      (id && [e.url, ...e.aliases].some((link) => identity(link) === id)),
  );
  return found.length === 1 ? found[0] : undefined;
}
export type Span = [number, number];
export function addSpan(spans: Span[], start: number, end: number): Span[] {
  if (end <= start) return spans;
  const sorted: Span[] = [...spans, [start, end] as Span].sort(
    (a, b) => a[0] - b[0],
  );
  const merged: Span[] = [];
  for (const [a, b] of sorted) {
    const last = merged.at(-1);
    if (last && a <= last[1] + 0.01) last[1] = Math.max(b, last[1]);
    else merged.push([a, b]);
  }
  // Retain the longest observed intervals when someone seeks very frequently.
  return merged.length <= 64
    ? merged
    : merged
        .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
        .slice(0, 64)
        .sort((a, b) => a[0] - b[0]);
}
export interface Progress {
  item: Listen;
  position: number;
  duration: number;
  spans: Span[];
  updated: number;
  complete: boolean;
}
export function validListen(value: unknown): value is Listen {
  if (!value || typeof value !== "object") return false;
  const x = value as Listen;
  return (
    !!webUrl(x.url) &&
    [x.title, x.creator, x.artwork].every(
      (v) => typeof v === "string" && v.length <= 2048,
    ) &&
    (!x.publisherUrl || !!webUrl(x.publisherUrl)) &&
    (!x.catalog || /^\d{1,16}$/.test(x.catalog)) &&
    (!x.entryId || typeof x.entryId === "string")
  );
}
export function validProgress(p: Progress) {
  return (
    p &&
    validListen(p.item) &&
    Number.isFinite(p.position) &&
    Number.isFinite(p.duration) &&
    p.position >= 0 &&
    p.duration > 0 &&
    p.position <= p.duration &&
    Number.isSafeInteger(p.updated) &&
    Array.isArray(p.spans) &&
    p.spans.length <= 64 &&
    p.spans.every(
      (s) =>
        Array.isArray(s) &&
        s.length === 2 &&
        s.every(Number.isFinite) &&
        s[0] >= 0 &&
        s[0] < s[1] &&
        s[1] <= p.duration,
    ) &&
    typeof p.complete === "boolean"
  );
}
