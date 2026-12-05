// Run manually. Only publisher-authored public feeds, never user history.
import { parseDocument, DomUtils as xml } from "htmlparser2";
import { writeFile } from "node:fs/promises";
const nasaShows = {
  "houston-we-have-a-podcast": "Houston We Have a Podcast",
  "curious-universe": "NASA’s Curious Universe",
  "small-steps-giant-leaps": "Small Steps, Giant Leaps",
  "universo-curioso-de-la-nasa": "Universo curioso de la NASA",
};
const topics = {
  "Space exploration":
    /space|astronaut|moon|lunar|orbit|artemis|espacio|luna|voyager/i,
  Engineering:
    /engineer|design|rocket|robot|hardware|machine|flight|ingenier|robot|circuit/i,
  Computing:
    /linux|software|comput|programming|code|python|operating system|terminal|database|open.source|machine learning/i,
  "Earth & nature":
    /earth|ocean|planet|plant|climate|water|garden|tierra|naturaleza/i,
  History: /history|historic|legacy|historia|apollo|pioneer|museum/i,
  "Creative practice":
    /music|artwork|photograph|creative|writing|film|drawing|guitar/i,
  Science:
    /scientist|research|experiment|physics|ciencia|discovery|investigac/i,
  "Making & repair": /repair|build|maker|diy|solder|tool|workshop|radio/i,
};
const plain = (s) =>
  xml
    .textContent(parseDocument(s || ""))
    .replace(/\s+/g, " ")
    .trim();
const tags = (text, fallback) => {
  const found = Object.entries(topics)
    .filter(([, re]) => re.test(text))
    .map(([tag]) => tag);
  return found.length ? found.slice(0, 4) : [fallback];
};
async function read(url, limit) {
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error("Publisher status " + r.status);
  const chunks = [];
  let bytes = 0;
  for await (const part of r.body) {
    bytes += part.length;
    if (bytes > limit) throw Error("Publisher size limit");
    chunks.push(part);
  }
  return Buffer.concat(chunks).toString();
}
const [raw, hpr] = await Promise.all([
  read(
    "https://www.nasa.gov/wp-json/wp/v2/podcast?per_page=100&_fields=id,title,link,date_gmt,audio,excerpt",
    3e6,
  ),
  read("https://hackerpublicradio.org/hpr_mp3_rss.php", 5e6),
]);
const items = [];
for (const p of JSON.parse(raw)) {
  const match = /^https:\/\/www\.nasa\.gov\/podcasts\/([\w-]+)\/[\w-]+\/$/.exec(
    p.link,
  );
  if (!match || !Object.hasOwn(nasaShows, match[1])) continue;
  const title = plain(p.title.rendered),
    audio = p.audio?.file || "",
    meta = p.audio?.meta;
  items.push({
    id: "nasa-" + p.id,
    url: p.link,
    title,
    creator: nasaShows[match[1]],
    show: nasaShows[match[1]],
    language: match[1].startsWith("universo") ? "es" : "en",
    topics: tags(title + " " + plain(p.excerpt.rendered), "Science"),
    duration: Number(meta?.length) || 0,
    published: p.date_gmt.slice(0, 10),
    audio:
      /^https:\/\/www\.nasa\.gov\/wp-content\/uploads\/[\w./%-]+\.mp3$/i.test(
        audio,
      )
        ? audio
        : "",
    source: "nasa",
  });
}
if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(hpr)) throw Error("Unsupported XML");
const nodes = xml
  .getElementsByTagName("item", parseDocument(hpr, { xmlMode: true }))
  .slice(0, 65);
for (const node of nodes) {
  const field = (tag) =>
    xml.textContent(xml.getElementsByTagName(tag, node)[0] || []).trim();
  const url = field("link"),
    match =
      /^https:\/\/hackerpublicradio\.org\/eps\/(hpr\d+)\/index\.html$/.exec(
        url,
      );
  if (!match) continue;
  const title = field("title").replace(/^HPR\d+:\s*/i, ""),
    author =
      field("itunes:author").match(/\(([^()@]+)\)$/)?.[1] || "HPR community";
  items.push({
    id: match[1],
    url,
    title,
    creator: author,
    show: "Hacker Public Radio",
    language: "",
    topics: tags(
      title + " " + plain(field("description")).slice(0, 700),
      "Making & repair",
    ),
    duration: 0,
    published: new Date(field("pubDate")).toISOString().slice(0, 10),
    audio: "",
    source: "hpr",
  });
}
if (
  items.length < 100 ||
  items.length > 200 ||
  new Set(items.map((i) => i.url)).size !== items.length
)
  throw Error("Unexpected catalog coverage " + items.length);
await writeFile(
  new URL("../shared/resonance-catalog.json", import.meta.url),
  JSON.stringify(items, null, 2) + "\n",
);
console.log(
  items.length +
    " publisher episodes; " +
    items.filter((i) => i.audio).length +
    " native audio links; " +
    new Set(items.map((i) => i.show)).size +
    " shows.",
);
