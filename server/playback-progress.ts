import { addSpan, type Progress, type Span } from "../shared/playback.ts";

// Compare the stored payload inside the write so simultaneous devices can retry
// without losing listening intervals or moving the resume point backwards in time.
export async function saveProgress(
  db: D1Database,
  owner: string,
  next: Progress,
  onSaved?: (saved: Progress, previous: Progress | undefined) => void,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await db
      .prepare(
        "SELECT payload FROM playback_progress WHERE owner=? AND source=?",
      )
      .bind(owner, next.item.url)
      .first<{ payload: string }>();
    const old: Progress | undefined = row ? JSON.parse(row.payload) : undefined;
    const latest = old && old.updated >= next.updated ? old : next;
    const sameEpisode =
      !old ||
      (old.item.publisherUrl || old.item.url) ===
        (next.item.publisherUrl || next.item.url);
    let spans: Span[] = [];
    for (const [a, b] of sameEpisode
      ? [...(old?.spans || []), ...next.spans]
      : latest.spans)
      spans = addSpan(spans, a, Math.min(b, latest.duration));
    const covered = spans.reduce((total, [a, b]) => total + b - a, 0);
    const payload = JSON.stringify({
      ...latest,
      spans,
      complete:
        !!(sameEpisode ? old?.complete || next.complete : latest.complete) &&
        covered >= latest.duration * 0.9,
    });
    if (payload === row?.payload) return true;
    const result = row
      ? await db
          .prepare(
            "UPDATE playback_progress SET updated=?,payload=? WHERE owner=? AND source=? AND payload=?",
          )
          .bind(latest.updated, payload, owner, next.item.url, row.payload)
          .run()
      : await db
          .prepare(
            "INSERT OR IGNORE INTO playback_progress(owner,source,updated,payload) VALUES(?,?,?,?)",
          )
          .bind(owner, next.item.url, latest.updated, payload)
          .run();
    if (result.meta.changes) {
      onSaved?.(JSON.parse(payload), old);
      return true;
    }
  }
  return false;
}
