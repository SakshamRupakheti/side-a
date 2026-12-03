import { mkdir, writeFile } from "node:fs/promises";
import { regions } from "../shared/charts.ts";
import { parseChart } from "../server/charts.ts";
import { providerJson } from "../server/provider-json.ts";

const directory = new URL("../dist/charts/", import.meta.url);
await mkdir(directory, { recursive: true });
for (const region of Object.keys(regions)) {
  const response = await fetch(
    `https://itunes.apple.com/${region}/rss/toppodcasts/limit=25/json`,
    { redirect: "error", signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok)
    throw new Error(`Apple returned ${response.status} for ${region}`);
  const chart = parseChart(await providerJson(response));
  if (!chart.updated || !chart.shows.length)
    throw new Error(`Incomplete ${region} chart`);
  await writeFile(
    new URL(region + ".json", directory),
    JSON.stringify({ ...chart, snapshot: true }),
  );
  console.log(region, chart.updated, chart.shows.length);
}
