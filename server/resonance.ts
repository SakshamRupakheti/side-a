import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import type { AppEnv } from "./index";
import { byId, byUrl, library } from "../shared/resonance-library.ts";
import {
  applySignal,
  eligibleProgress,
  freshTaste,
  languages,
  topics,
  type Taste,
} from "../shared/resonance.ts";
import type { Progress } from "../shared/playback.ts";
import { importScope } from "./history";
type Row = { payload: string; revision: number; dirty: number };
const urls = JSON.stringify(library.map((x) => x.url));
async function reconcile(db: D1Database, owner: string, state: Taste) {
  // One indexed source/owner lookup per eligible URL. No raw provider metadata or notes enter this query.
  const { results } = await db
    .prepare(
      `SELECT e.external_id,e.status,e.replays,e.created_at FROM json_each(?) j
 CROSS JOIN source s ON s.provider='publisher' AND s.external_id=j.value
 CROSS JOIN entry e ON e.owner=? AND e.media_id=s.media_id AND e.provider='publisher' AND e.provenance='manual'`,
    )
    .bind(urls, owner)
    .all<{
      external_id: string;
      status: string;
      replays: number;
      created_at: string;
    }>();
  const held = new Set<string>(),
    now = Date.now();
  for (const row of results) {
    const item = byUrl.get(row.external_id);
    if (!item) continue;
    held.add(item.id);
    applySignal(
      state,
      item,
      "collection",
      2 + Number(row.replays > 0),
      Math.min(now, Date.parse(row.created_at) || now),
      row.status === "finished",
      now,
    );
  }
  for (const [id, signals] of Object.entries(state.signals))
    if (signals.collection && !held.has(id) && byId.has(id))
      applySignal(state, byId.get(id)!, "collection", 0, now);
}
async function change(
  db: D1Database,
  owner: string,
  edit?: (s: Taste) => boolean,
  create = false,
  expected?: number,
) {
  let observed = expected;
  for (let i = 0; i < 4; i++) {
    const snapshot = await db
      .prepare(
        "SELECT u.resonance_generation AS generation,p.payload,p.revision,p.dirty FROM user u LEFT JOIN resonance_profile p ON p.owner=u.id WHERE u.id=?",
      )
      .bind(owner)
      .first<Row & { generation: number }>();
    if (!snapshot) throw new HTTPException(401, { message: "Sign in again." });
    observed ??= snapshot.generation;
    if (observed !== snapshot.generation) {
      if (expected !== undefined)
        throw new HTTPException(409, {
          message: "Preferences changed. Reload Discover before saving.",
        });
      return { taste: freshTaste(), generation: snapshot.generation };
    }
    const row = snapshot.payload ? snapshot : null;
    if (!row && !create) return { taste: freshTaste(), generation: observed };
    const state: Taste = row ? JSON.parse(row.payload) : freshTaste();
    const changed = edit?.(state) || false;
    if (row?.dirty || (!row && create)) await reconcile(db, owner, state);
    if (!row && create) {
      const recent = await db
        .prepare(
          "SELECT p.payload FROM json_each(?) j CROSS JOIN playback_progress p ON p.owner=? AND p.source=j.value",
        )
        .bind(urls, owner)
        .all<{ payload: string }>();
      for (const r of recent.results) {
        const p: Progress = JSON.parse(r.payload);
        const item = byUrl.get(p.item.url);
        const value = eligibleProgress(item, p);
        if (item && value)
          applySignal(state, item, "playback", value, p.updated, value === 4);
      }
    }
    if (!changed && !row?.dirty) return { taste: state, generation: observed };
    const payload = JSON.stringify(state);
    const q = row
      ? db
          .prepare(
            "UPDATE resonance_profile SET payload=?,dirty=0,revision=revision+1 WHERE owner=? AND revision=? AND EXISTS(SELECT 1 FROM user WHERE id=resonance_profile.owner AND resonance_generation=?)",
          )
          .bind(payload, owner, row.revision, observed)
      : db
          .prepare(
            "INSERT OR IGNORE INTO resonance_profile(owner,payload) SELECT id,? FROM user WHERE id=? AND resonance_generation=?",
          )
          .bind(payload, owner, observed);
    if ((await q.run()).meta.changes)
      return { taste: state, generation: observed };
  }
  throw new HTTPException(409, {
    message: "Preferences changed. Please try again.",
  });
}
export async function recordListen(
  db: D1Database,
  owner: string,
  p: Progress,
  old: Progress | undefined,
) {
  const item = byUrl.get(p.item.url);
  const level = eligibleProgress(item, p);
  if (!item || !level || (old && eligibleProgress(item, old) >= level))
    return false;
  const { taste } = await change(db, owner, (state) =>
    applySignal(state, item, "playback", level, p.updated, level === 4),
  );
  return taste.enabled;
}
const prefs = z
  .object({
    topics: z.array(z.enum(topics as [string, ...string[]])).max(topics.length),
    languages: z
      .array(z.enum(Object.keys(languages) as [string, ...string[]]))
      .max(4),
    favorites: z.array(z.string().trim().min(1).max(80)).max(5),
    duration: z.enum(["any", "short", "long"]),
  })
  .strict();
const itemId = z
  .string()
  .max(40)
  .refine((id) => byId.has(id));
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable"), prefs }).strict(),
  z
    .object({
      action: z.literal("feedback"),
      id: itemId,
      value: z.union([z.literal(5), z.literal(-5), z.literal(0)]),
    })
    .strict(),
  z
    .object({
      action: z.literal("import"),
      records: z
        .array(
          z
            .object({
              id: itemId,
              value: z.union([z.literal(2), z.literal(4)]),
              at: z.number().int().min(0),
            })
            .strict(),
        )
        .max(200),
    })
    .strict(),
]);
export const resonance = new Hono<AppEnv>();
resonance.get("/", async (c) => {
  if (c.env.DISABLE_RESONANCE === "true") {
    const row = await c.env.DB.prepare(
      "SELECT resonance_generation FROM user WHERE id=?",
    )
      .bind(c.get("owner"))
      .first<{ resonance_generation: number }>();
    return c.json({
      available: false,
      generation: row?.resonance_generation ?? 0,
    });
  }
  return c.json({
    available: true,
    ...(await change(c.env.DB, c.get("owner"))),
  });
});
resonance.put("/", async (c) => {
  if (c.env.DISABLE_RESONANCE === "true")
    throw new HTTPException(503, { message: "Personalization is paused." });
  const { scope, update, generation } = z
    .object({
      scope: z.string(),
      update: action,
      generation: z.number().int().nonnegative().default(0),
    })
    .strict()
    .parse(await c.req.json());
  if (scope !== (await importScope(c.get("owner"))))
    throw new HTTPException(403, { message: "Account changed." });
  const result = await change(
    c.env.DB,
    c.get("owner"),
    (s) => {
      if (update.action === "enable") {
        s.enabled = true;
        s.prefs = update.prefs;
        return true;
      }
      if (!s.enabled)
        throw new HTTPException(409, {
          message: "Enable personalization first.",
        });
      if (update.action === "feedback")
        return applySignal(
          s,
          byId.get(update.id)!,
          "feedback",
          update.value,
          Date.now(),
        );
      let touched = false;
      for (const r of update.records) {
        const item = byId.get(r.id)!;
        if (item.audio && r.at <= Date.now())
          touched =
            applySignal(s, item, "import", r.value, r.at, r.value === 4) ||
            touched;
      }
      return touched;
    },
    update.action === "enable",
    generation,
  );
  if (!result.taste.enabled)
    throw new HTTPException(409, { message: "Enable personalization first." });
  return c.json({ available: true, ...result });
});
resonance.delete("/", async (c) => {
  const owner = c.get("owner");
  const { scope, generation } = z
    .object({
      scope: z.string(),
      generation: z.number().int().nonnegative().default(0),
    })
    .strict()
    .parse(await c.req.json());
  if (scope !== (await importScope(owner)))
    throw new HTTPException(403, { message: "Account changed." });
  const db = c.env.DB;
  const [, changed] = await db.batch([
    db
      .prepare(
        "DELETE FROM resonance_profile WHERE owner=? AND EXISTS(SELECT 1 FROM user WHERE id=? AND resonance_generation=?)",
      )
      .bind(owner, owner, generation),
    db
      .prepare(
        "UPDATE user SET resonance_generation=resonance_generation+1 WHERE id=? AND resonance_generation=?",
      )
      .bind(owner, generation),
  ]);
  if (!changed.meta.changes)
    throw new HTTPException(409, {
      message: "Preferences changed. Reload Discover before resetting.",
    });
  return c.json({
    available: c.env.DISABLE_RESONANCE !== "true",
    taste: freshTaste(),
    generation: generation + 1,
  });
});
