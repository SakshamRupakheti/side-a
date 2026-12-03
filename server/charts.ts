import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { Chart, Region } from "../shared/charts";
import { providerJson } from "./provider-json.ts";
import { safeArt } from "./providers.ts";

const label = z.object({ label: z.string() });
const show = z.object({
  id: z.object({
    attributes: z.object({ "im:id": z.string().regex(/^\d{1,18}$/) }),
  }),
  "im:name": label,
  "im:artist": label.optional(),
  "im:image": z.array(label).optional(),
  category: z
    .object({ attributes: z.object({ label: z.string() }) })
    .optional(),
});
const feed = z.object({
  feed: z.object({
    updated: label.optional(),
    entry: z.array(z.unknown()).max(25).optional(),
  }),
});
export function parseChart(data: unknown): Chart {
  const { updated, entry = [] } = feed.parse(data).feed;
  const seen = new Set<string>();
  const shows = entry.flatMap((row, index) => {
    const result = show.safeParse(row);
    if (!result.success) return [];
    const item = result.data,
      id = item.id.attributes["im:id"];
    if (seen.has(id) || !item["im:name"].label.trim()) return [];
    seen.add(id);
    return [
      {
        rank: index + 1,
        title: item["im:name"].label,
        creator: item["im:artist"]?.label ?? "",
        genre: item.category?.attributes.label ?? "",
        artwork: safeArt(item["im:image"]?.at(-1)?.label ?? ""),
        url: "https://podcasts.apple.com/podcast/id" + id,
      },
    ];
  });
  if (entry.length && !shows.length)
    throw new Error("Unrecognized Apple chart");
  return {
    updated:
      updated && Number.isFinite(Date.parse(updated.label))
        ? updated.label
        : null,
    shows,
  };
}
const cache = new Map<Region, { expires: number; value: Promise<Chart> }>();
async function loadChart(region: Region) {
  const response = await fetch(
    `https://itunes.apple.com/${region}/rss/toppodcasts/limit=25/json`,
    {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { "200-299": 3600, "400-599": 30 },
      },
    },
  );
  if (!response.ok) throw new Error("Apple chart unavailable");
  return parseChart(await providerJson(response));
}
export function regionalChart(region: Region) {
  const current = cache.get(region);
  if (current && current.expires > Date.now()) return current.value;
  const cell = {
    expires: Date.now() + 3600000,
    value: loadChart(region).catch(() => {
      cell.expires = Date.now() + 30000;
      throw new HTTPException(503, {
        message:
          "Apple Podcasts charts are temporarily unavailable. Try again shortly.",
      });
    }),
  };
  cache.set(region, cell);
  return cell.value;
}
