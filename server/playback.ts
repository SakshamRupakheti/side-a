import { byUrl as catalogEpisodes } from "../shared/resonance-library.ts";
import { Parser } from "htmlparser2";
import {
  exactEpisode,
  identity,
  normalizeTitle,
  publisherArt,
  shows,
  sourceInfo,
  webUrl,
  type Episode,
  type Resolution,
} from "../shared/playback.ts";
import { providerJson } from "./provider-json.ts";
import { retryAfter } from "./throttle.ts";

const mediaHosts = new Set([
  "anchor.fm",
  "d3ctxlq1ktw2nl.cloudfront.net",
  "mcdn.podbean.com",
  "chtbl.com",
  "cdn.simplecast.com",
  "traffic.megaphone.fm",
  "media.blubrry.com",
  "ins.blubrry.com",
  "content.blubrry.com",
]);
export function enclosure(raw: string, mime: string) {
  const url = webUrl(raw);
  return url &&
    mediaHosts.has(url.hostname) &&
    /^audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg|opus)$/i.test(mime)
    ? url.href
    : "";
}
export function allowedFeed(raw: string) {
  const u = webUrl(raw);
  return (
    !!u &&
    !u.search &&
    !u.hash &&
    (shows.some((s) => s.feed === u.href) ||
      (u.hostname === "feeds.simplecast.com" &&
        /^\/[\w-]+$/.test(u.pathname)) ||
      (u.hostname === "anchor.fm" &&
        /^\/s\/[a-f\d]+\/podcast\/rss$/.test(u.pathname)) ||
      (u.hostname === "feed.podbean.com" &&
        /^\/[\w-]+\/feed.xml$/.test(u.pathname)))
  );
}
const maxBytes = 256 * 1024,
  maxItems = 24;
export async function readFeed(
  response: Response,
  feed: string,
  creator: string,
): Promise<Episode[]> {
  const reader = response.body?.getReader();
  if (!response.ok || !reader) throw Error("Publisher feed unavailable");
  const decoder = new TextDecoder();
  let xml = "",
    bytes = 0,
    closed = 0,
    scan = 0;
  try {
    let chunks = 0;
    while (bytes < maxBytes && closed < maxItems && ++chunks <= 512) {
      const { value, done } = await reader.read();
      if (done) break;
      const slice = value.subarray(0, maxBytes - bytes);
      bytes += slice.length;
      xml += decoder.decode(slice, { stream: true });
      let pos;
      while ((pos = xml.indexOf("</item>", scan)) >= 0) {
        scan = pos + 7;
        closed++;
        if (closed === maxItems) break;
      }
    }
  } finally {
    await reader.cancel();
  }
  if (!closed || /<!\s*(DOCTYPE|ENTITY)/i.test(xml))
    throw Error("Unsupported publisher feed");
  const items: Episode[] = [];
  let channelBlocked = false;
  let item: Episode | undefined,
    art = "",
    blocked = false,
    field = "",
    content = "";
  const stack: string[] = [];
  const parser = new Parser(
    {
      onopentag(name, attrs) {
        if (stack.length >= 48) throw Error("Feed nesting limit");
        const parent = stack.at(-1);
        stack.push(name);
        if (
          name === "item" &&
          parent === "channel" &&
          stack.join("/") === "rss/channel/item"
        ) {
          item = {
            feed,
            guid: "",
            url: "",
            title: "",
            creator,
            artwork: art,
            audio: "",
            aliases: [],
          };
          blocked = false;
        }
        if (name === "itunes:image" && parent === "channel")
          art = publisherArt(attrs.href);
        if (name === "itunes:block" && parent === "channel") {
          field = name;
          content = "";
        }
        if (!item || parent !== "item") return;
        field = name;
        content = "";
        if (name === "enclosure")
          item.audio ||= enclosure(attrs.url, attrs.type);
        if (name === "itunes:image")
          item.artwork = publisherArt(attrs.href) || art;
        if (
          name === "podcast:alternateenclosure" ||
          name === "podcast:alternateEnclosure"
        )
          field = "";
      },
      ontext(t) {
        if (field && content.length < 12000)
          content += t.slice(0, 12000 - content.length);
      },
      onclosetag(name) {
        const parent = stack.at(-2);
        if (parent === "channel" && name === "itunes:block") {
          channelBlocked = /^(yes|true|1)$/i.test(content.trim());
          field = "";
        }
        if (item && parent === "item" && name === field) {
          const val = content.trim();
          if (name === "title") item.title = val.slice(0, 250);
          if (name === "guid") item.guid = val;
          if (
            name === "description" &&
            feed === "https://lexfridman.com/feed/podcast/"
          ) {
            const spotify =
              /Spotify:\s*<a\s+href="(https:\/\/open\.spotify\.com\/episode\/[A-Za-z0-9]{22})"/i.exec(
                val,
              );
            if (spotify) item.aliases.push(spotify[1]);
          }
          if (name === "description" && shows.some((s) => s.feed === feed)) {
            const fullVideo =
              /full episode on youtube:\s*(?:<a\s+href=")?(https:\/\/(?:www\.youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11})(?=[\s"<&]|$)/i.exec(
                val,
              );
            if (fullVideo) item.aliases.push(fullVideo[1]);
          }
          if (name === "link") item.url = webUrl(val)?.href ?? "";
          if (name === "itunes:block" && /^(yes|true|1)$/i.test(val))
            blocked = true;
          field = "";
        }
        if (name === "item" && item) {
          if (!item.url) item.url = webUrl(item.guid)?.href ?? "";
          if (webUrl(item.guid)) item.aliases.push(item.guid);
          if (!blocked && item.title && item.url && item.audio)
            items.push(item);
          item = undefined;
        }
        stack.pop();
      },
    },
    { xmlMode: true, lowerCaseTags: true, decodeEntities: true },
  );
  parser.end(xml.slice(0, scan) + "</channel></rss>");
  return channelBlocked ? [] : items;
}
const flights = new Map<string, Promise<Episode[]>>();
const cache = new Map<string, { at: number; items: Episode[] }>();
async function episodes(feed: string, name: string) {
  if (!allowedFeed(feed)) return [];
  const cached = cache.get(feed);
  if (cached && Date.now() - cached.at < 15 * 60000) return cached.items;
  const flight = flights.get(feed);
  if (flight) return flight;
  if (flights.size >= 4 || retryAfter("rss-upstream", 30))
    throw Error("Publisher lookup busy");
  const pending = (async () => {
    // Redirects are never followed. The Worker contacts only vetted HTTPS feed origins.
    const r = await fetch(feed, {
      redirect: "manual",
      signal: AbortSignal.timeout(6500),
    });
    const items = await readFeed(r, feed, name);
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(feed, { at: Date.now(), items });
    return items;
  })();
  flights.set(feed, pending);
  try {
    return await pending;
  } finally {
    flights.delete(feed);
  }
}
interface AppleRow {
  kind?: string;
  collectionId: number;
  trackId: number;
  collectionName: string;
  trackName: string;
  feedUrl: string;
  episodeGuid?: string;
}
export async function resolvePlayback(
  raw: string,
  catalog?: string,
): Promise<Resolution> {
  const src = sourceInfo(raw),
    key = identity(raw);
  const indexed = catalogEpisodes.get(raw);
  if (indexed?.audio && !catalog)
    return {
      episodes: [],
      match: {
        url: indexed.url,
        title: indexed.title,
        creator: indexed.creator,
        artwork: "",
        audio: indexed.audio,
        feed: "",
        guid: indexed.id,
        aliases: [],
      },
    };
  const onBeing =
    "https://onbeing.org/programs/robin-wall-kimmerer-the-intelligence-of-plants-2022/";
  if (key === identity(onBeing) && !catalog)
    return {
      episodes: [],
      match: {
        url: onBeing,
        guid: onBeing,
        feed: "",
        title: "The Intelligence of Plants",
        creator: "On Being with Krista Tippett",
        artwork: "/art/botanic.webp",
        aliases: [],
        audio:
          "https://cdn.simplecast.com/audio/85760130-020c-4d30-8e15-26c5c451394f/episodes/54070323-391e-49b8-841f-3a803d83c7a2/audio/0492af43-4413-4661-b610-b18ddd48eaea/default_tc.mp3",
      },
    };
  const curated = shows.find((s) =>
    catalog
      ? s.id === catalog
      : src.apple
        ? s.id === src.apple
        : key.startsWith("https://" + s.publisher) || key === identity(s.feed),
  );
  const id = catalog || src.apple;
  let feed = curated?.feed ?? "",
    name = curated?.name ?? "",
    row: AppleRow | undefined;
  const fallback = { episodes: [], video: src.video || undefined };
  try {
    if (id && (!feed || (src.hasEpisode && !catalog))) {
      if (retryAfter("directory", 18) || retryAfter("playback-directory", 12))
        throw Error("Directory busy");
      const r = await fetch(
        "https://itunes.apple.com/lookup?id=" +
          id +
          "&entity=podcastEpisode&limit=18",
        { redirect: "manual", signal: AbortSignal.timeout(4500) },
      );
      if (!r.ok) throw Error("Directory unavailable");
      const data = await providerJson(r);
      const rows: AppleRow[] = Array.isArray(data?.results) ? data.results : [];
      const show = rows.find(
        (e) => e.kind === "podcast" && String(e.collectionId) === id,
      );
      if (show) {
        feed = show.feedUrl;
        name = show.collectionName;
      }
      row = rows.find(
        (e) =>
          e.kind === "podcast-episode" &&
          String(e.collectionId) === id &&
          String(e.trackId) === src.episode,
      );
    }
    if (
      !catalog &&
      /^https:\/\/open\.spotify\.com\/episode\/[A-Za-z\d]{22}$/.test(key)
    ) {
      const lex = shows[4];
      const match = exactEpisode(await episodes(lex.feed, lex.name), raw);
      if (match) return { ...fallback, match, show: lex.name };
    }
    if (src.video && !catalog) {
      const candidates = Array.from(cache.values())
        .filter((x) => Date.now() - x.at < 15 * 60000)
        .flatMap((x) => x.items);
      if (!candidates.length) {
        const publisher = shows[2];
        candidates.push(...(await episodes(publisher.feed, publisher.name)));
      }
      const match = exactEpisode(candidates, raw);
      if (match) return { episodes: [], match, show: match.creator };
    }
    if (!allowedFeed(feed))
      return {
        ...fallback,
        reason: "This source has no verified publisher feed here yet.",
      };
    const items = await episodes(feed, name);
    const match = exactEpisode(items, raw, row?.episodeGuid);
    if (match && !catalog) return { episodes: [], match, show: name };
    if (src.hasEpisode && !catalog) {
      // Same directory show and exact multilingual title can suggest, never autoplay.
      const candidates = row
        ? items.filter(
            (e) => normalizeTitle(e.title) === normalizeTitle(row!.trackName),
          )
        : [];
      return {
        ...fallback,
        episodes: candidates,
        show: name,
        reason: candidates.length
          ? "Confirm the publisher’s episode."
          : "This episode is outside the verified feed window.",
      };
    }
    return {
      ...fallback,
      episodes: items,
      show: name,
      reason: items.length
        ? "Choose a publisher episode."
        : "No supported public audio was found.",
    };
  } catch {
    return {
      ...fallback,
      reason:
        "The publisher directory is unavailable. Try again or open the original source.",
    };
  }
}
