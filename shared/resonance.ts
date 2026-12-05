export interface Candidate {
  id: string;
  url: string;
  title: string;
  creator: string;
  show: string;
  language: string;
  topics: string[];
  duration: number;
  published: string;
  audio: string;
  source: string;
  popularity?: number;
}
export const topics = [
  "Space exploration",
  "Engineering",
  "Computing",
  "Earth & nature",
  "History",
  "Creative practice",
  "Science",
  "Making & repair",
];
export const languages: Record<string, string> = {
  en: "English",
  es: "Español",
  hi: "हिन्दी",
  ne: "नेपाली",
};
export interface Preferences {
  topics: string[];
  languages: string[];
  favorites: string[];
  duration: "any" | "short" | "long";
}
export const emptyPreferences: Preferences = {
  topics: [],
  languages: [],
  favorites: [],
  duration: "any",
};
export function normalized(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
type Vector = Record<string, number>;
export type Channel = "feedback" | "collection" | "playback" | "import";
export interface Evidence {
  value: number;
  at: number;
  finished?: boolean;
}
export interface Taste {
  enabled: boolean;
  prefs: Preferences;
  signals: Record<string, Partial<Record<Channel, Evidence>>>;
  recent: Vector;
  long: Vector;
  asOf: number;
}
export function freshTaste(): Taste {
  return {
    enabled: false,
    prefs: { ...emptyPreferences },
    signals: {},
    recent: {},
    long: {},
    asOf: 0,
  };
}
const day = 86400000;
const decay = (age: number, half: number) =>
  2 ** (-Math.max(0, age) / (day * half));
function vector(item: Candidate): Vector {
  const out: Vector = {};
  for (const topic of item.topics) out["topic:" + topic] = 2;
  out["show:" + normalized(item.show)] = 1.5;
  out["creator:" + normalized(item.creator)] = 1.5;
  if (item.duration > 0)
    out["length:" + (item.duration < 1800 ? "short" : "long")] = 0.5;
  return out;
}
// A bounded delta to two persisted sparse vectors. Repeated checkpoints are idempotent.
export function applySignal(
  state: Taste,
  item: Candidate,
  channel: Channel,
  value: number,
  at: number,
  finished = false,
  now = Date.now(),
) {
  if (!state.enabled) return false;
  const previous = state.signals[item.id]?.[channel];
  if (
    (previous && previous.at > at) ||
    ((previous?.value ?? 0) === value && !!previous?.finished === finished)
  )
    return false;
  const features = vector(item);
  for (const [weights, half] of [
    [state.recent, 90],
    [state.long, 365],
  ] as const) {
    const elapsed = decay(now - state.asOf, half);
    for (const k of Object.keys(weights)) weights[k] *= elapsed;
    const oldWeight = previous
      ? previous.value * decay(now - previous.at, half)
      : 0;
    const newWeight = value * decay(now - at, half);
    // A restored checkpoint and local playback can describe the same listening.
    const other =
      channel === "playback"
        ? state.signals[item.id]?.import
        : channel === "import"
          ? state.signals[item.id]?.playback
          : undefined;
    const sharedWeight = other ? other.value * decay(now - other.at, half) : 0;
    const delta = other
      ? Math.max(sharedWeight, newWeight) - Math.max(sharedWeight, oldWeight)
      : newWeight - oldWeight;
    for (const [k, v] of Object.entries(features)) {
      weights[k] = (weights[k] || 0) + v * delta;
      if (Math.abs(weights[k]) < 1e-8) delete weights[k];
    }
  }
  state.asOf = now;
  const record = (state.signals[item.id] ??= {});
  if (value || finished) record[channel] = { value, at, finished };
  else delete record[channel];
  if (!Object.keys(record).length) delete state.signals[item.id];
  return true;
}
export function eligibleProgress(
  item: Candidate | undefined,
  p: {
    item: { url: string; publisherUrl?: string };
    duration: number;
    spans: [number, number][];
    complete: boolean;
  },
) {
  if (
    !item ||
    !item.audio ||
    p.item.url !== item.url ||
    (p.item.publisherUrl && p.item.publisherUrl !== item.url) ||
    !Number.isFinite(p.duration) ||
    p.duration <= 0
  )
    return 0;
  const spans = p.spans
    .slice(0, 64)
    .filter(
      ([a, b]) =>
        Number.isFinite(a) &&
        Number.isFinite(b) &&
        a >= 0 &&
        b > a &&
        b <= p.duration,
    )
    .sort((a, b) => a[0] - b[0]);
  let covered = 0,
    end = 0;
  for (const [a, b] of spans) {
    covered += Math.max(0, b - Math.max(end, a));
    end = Math.max(end, b);
  }
  return p.complete && covered >= 0.9 * p.duration
    ? 4
    : covered >= Math.min(120, p.duration * 0.5)
      ? 2
      : 0;
}
export interface RelatedItems {
  similarity: (candidateId: string) => number | undefined;
}
export interface Suggestion {
  item: Candidate;
  score: number;
  reason: string;
  explore: boolean;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function recommend(
  catalog: Candidate[],
  state: Taste,
  limit = 6,
  now = Date.now(),
  related?: RelatedItems,
): Suggestion[] {
  const prefs = state.enabled ? state.prefs : emptyPreferences,
    profile: Vector = {};
  if (state.enabled)
    for (const k of new Set([
      ...Object.keys(state.recent),
      ...Object.keys(state.long),
    ])) {
      profile[k] =
        0.7 * (state.recent[k] || 0) * decay(now - state.asOf, 90) +
        0.3 * (state.long[k] || 0) * decay(now - state.asOf, 365);
    }
  const content = { ...profile };
  for (const topic of prefs.topics)
    content["topic:" + topic] = (content["topic:" + topic] || 0) + 5;
  for (const fav of prefs.favorites) {
    const key = normalized(fav);
    for (const prefix of ["creator:", "show:"])
      content[prefix + key] = (content[prefix + key] || 0) + 5;
  }
  const pool: Candidate[] = [],
    urls = new Set<string>(),
    ids = new Set<string>();
  for (const candidate of catalog.slice(0, 200)) {
    if (
      !["nasa", "hpr"].includes(candidate.source) ||
      !candidate.url ||
      urls.has(candidate.url) ||
      ids.has(candidate.id)
    )
      continue;
    pool.push(candidate);
    urls.add(candidate.url);
    ids.add(candidate.id);
  }
  const vectors = pool.map(vector),
    frequency: Vector = {};
  for (const v of vectors)
    for (const key of Object.keys(v))
      frequency[key] = (frequency[key] || 0) + 1;
  const idf = (k: string) =>
    1 + Math.log((pool.length + 1) / ((frequency[k] || 0) + 1));
  for (const k of Object.keys(content)) content[k] *= idf(k);
  const norm = Math.sqrt(Object.values(content).reduce((s, x) => s + x * x, 0));
  const favorites = prefs.favorites.map(normalized).filter(Boolean);
  const ranked: Suggestion[] = [];
  for (const [index, item] of pool.entries()) {
    const history = state.enabled ? state.signals[item.id] : undefined;
    if (
      history?.feedback?.value === -5 ||
      Object.values(history || {}).some((s) => s.finished)
    )
      continue;
    const feature = vectors[index];
    for (const k of Object.keys(feature)) feature[k] *= idf(k);
    const topic = prefs.topics.find((t) => item.topics.includes(t));
    const favorite = favorites.some((f) =>
      [normalized(item.show), normalized(item.creator)].includes(f),
    );
    const affin = norm
      ? Object.entries(feature).reduce(
          (s, [k, v]) => s + v * (content[k] || 0),
          0,
        ) /
        (norm *
          Math.sqrt(Object.values(feature).reduce((s, v) => s + v * v, 0)))
      : undefined;
    const signals: [number, number][] = [];
    if (affin !== undefined) signals.push([0.4, clamp(affin)]);
    if (Object.keys(profile).length) {
      const score =
        (profile["creator:" + normalized(item.creator)] || 0) +
        (profile["show:" + normalized(item.show)] || 0);
      signals.push([0.25, clamp(0.5 + Math.tanh(score / 8) / 2)]);
    }
    const fit: number[] = [];
    if (prefs.languages.length && item.language)
      fit.push(Number(prefs.languages.includes(item.language)));
    if (prefs.duration !== "any" && item.duration > 0)
      fit.push(
        Number((item.duration < 1800 ? "short" : "long") === prefs.duration),
      );
    if (fit.length)
      signals.push([0.15, fit.reduce((a, b) => a + b, 0) / fit.length]);
    if (item.popularity !== undefined)
      signals.push([0.1, clamp(item.popularity)]);
    signals.push([0.1, history ? 0 : 1]);
    const extra = related?.similarity(item.id);
    if (extra !== undefined) signals.push([0.1, clamp(extra)]);
    const score =
      signals.reduce((s, [w, v]) => s + w * v, 0) /
      signals.reduce((s, [w]) => s + w, 0);
    const reason = favorite
      ? "A show or creator you chose"
      : topic
        ? "Your interest in " + topic
        : affin !== undefined && affin > 0.15
          ? "Similar to your listening preferences"
          : prefs.languages.includes(item.language)
            ? "In a language you chose"
            : "From the " + item.show + " archive";
    ranked.push({ item, reason, score, explore: false });
  }
  const out: Suggestion[] = [],
    counts = new Map<string, number>(),
    creators = new Map<string, number>();
  while (out.length < limit && ranked.length) {
    const explore = out.length === 4;
    function adjusted(r: Suggestion) {
      return (
        r.score +
        (r.item.audio?.length ? 0.025 : 0) -
        (explore ? 0.45 : 0.18) * (counts.get(r.item.show) || 0) -
        0.09 * (creators.get(r.item.creator) || 0)
      );
    }
    ranked.sort(
      (a, b) =>
        adjusted(b) - adjusted(a) ||
        b.item.published.localeCompare(a.item.published) ||
        a.item.id.localeCompare(b.item.id),
    );
    const r = ranked.shift()!;
    r.explore = explore && !counts.has(r.item.show);
    out.push(r);
    counts.set(r.item.show, (counts.get(r.item.show) || 0) + 1);
    creators.set(r.item.creator, (creators.get(r.item.creator) || 0) + 1);
  }
  return out;
}
