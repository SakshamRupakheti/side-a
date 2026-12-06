import type { Context } from "hono";
import type { AppEnv } from "./index";
import { z } from "zod";
export async function privacyJournal(c: Context<AppEnv>) {
  const token = c.env.PRIVACY_JOURNAL_TOKEN;
  if (!token || token.length < 32) return c.json({ error: "Unavailable" }, 404);
  const digest = async (s: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [expected, actual] = await Promise.all([
    digest("Bearer " + token),
    digest(c.req.header("Authorization") ?? ""),
  ]);
  let difference = 0;
  for (let i = 0; i < expected.length; i++)
    difference |= expected[i] ^ actual[i];
  if (difference) return c.json({ error: "Unavailable" }, 404);
  const after = z.coerce
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .parse(c.req.query("after") ?? 0);
  const result = await c.env.DB.batch<Record<string, unknown>>([
    c.env.DB.prepare("SELECT epoch FROM privacy_stream WHERE id=1"),
    c.env.DB.prepare("SELECT coalesce(max(seq),0) AS head FROM privacy_outbox"),
    c.env.DB.prepare(
      "SELECT seq,action,owner,target,active,at FROM privacy_outbox WHERE seq>? ORDER BY seq LIMIT 250",
    ).bind(after),
  ]);
  return c.json({
    stream: result[0].results[0].epoch,
    head: result[1].results[0].head,
    after,
    events: result[2].results,
    sealed: c.env.RECOVERY_LOCKED === "true",
    at: new Date().toISOString(),
  });
}
