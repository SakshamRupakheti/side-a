import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
const id = z.string().min(1).max(200);
const event = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("delete-account"),
      owner: id,
      at: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      action: z.literal("unlink"),
      owner: id,
      account: id,
      at: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      action: z.enum([
        "withdraw-consent",
        "reset-resonance",
        "unpublish-profile",
      ]),
      owner: id,
      at: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      action: z.literal("unpublish-post"),
      owner: id,
      post: id,
      at: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      action: z.enum(["unpublish-entry", "delete-entry"]),
      owner: id,
      entry: id,
      at: z.iso.datetime(),
    })
    .strict(),
  z
    .object({
      action: z.literal("block"),
      owner: id,
      target: id,
      active: z.boolean(),
      at: z.iso.datetime(),
    })
    .strict(),
]);
const format = z
  .object({
    version: z.literal(1),
    database: z.literal("ef1a1e2b-8007-4ad0-8549-55ca0bf49dd5"),
    from: z.iso.datetime(),
    through: z.iso.datetime(),
    operator: z.string().min(1).max(120),
    complete: z.literal(true),
    events: z.array(event).max(100000),
  })
  .strict();
export function validateJournal(value, snapshot, cutoff) {
  const journal = format.parse(value),
    from = Date.parse(journal.from),
    through = Date.parse(journal.through);
  if (
    from > through ||
    !Number.isFinite(Date.parse(snapshot)) ||
    !Number.isFinite(Date.parse(cutoff)) ||
    from > Date.parse(snapshot) ||
    through < Date.parse(cutoff) ||
    Date.parse(cutoff) < Date.parse(snapshot)
  )
    throw Error("Reconciliation coverage gap");
  let previous = from;
  for (const e of journal.events) {
    const at = Date.parse(e.at);
    if (at < previous || at > through)
      throw Error("Unordered or out-of-window reconciliation");
    previous = at;
  }
  return journal;
}
export function encryptJournal(value, key) {
  const journal = validateJournal(value, value.from, value.through);
  if (key.length !== 32)
    throw Error("Use a separate 32-byte reconciliation key");
  const nonce = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from("suni-reconciliation-v1"));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(journal)),
    cipher.final(),
  ]);
  return JSON.stringify({
    nonce: nonce.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  });
}
export function decryptJournal(text, key, snapshot, cutoff) {
  const e = JSON.parse(text),
    decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(e.nonce, "base64"),
    );
  decipher.setAAD(Buffer.from("suni-reconciliation-v1"));
  decipher.setAuthTag(Buffer.from(e.tag, "base64"));
  return validateJournal(
    JSON.parse(
      Buffer.concat([
        decipher.update(Buffer.from(e.data, "base64")),
        decipher.final(),
      ]).toString(),
    ),
    snapshot,
    cutoff,
  );
}
const q = (v) => "'" + v.replaceAll("'", "''") + "'";
export function reconciliationSql(journal) {
  return (
    journal.events
      .map((e) => {
        const owner = q(e.owner);
        switch (e.action) {
          case "delete-account":
            return "DELETE FROM user WHERE id=" + owner;
          case "unlink":
            return (
              "DELETE FROM account WHERE user_id=" +
              owner +
              " AND id=" +
              q(e.account)
            );
          case "withdraw-consent":
          case "reset-resonance":
            return (
              "DELETE FROM resonance_profile WHERE owner=" +
              owner +
              "; UPDATE user SET resonance_generation=resonance_generation+1 WHERE id=" +
              owner
            );
          case "unpublish-profile":
            return (
              "UPDATE profile SET published=0,leaderboard_opt_in=0,bio='',display_name='' WHERE user_id=" +
              owner
            );
          case "unpublish-post":
            return (
              "DELETE FROM social_post WHERE owner=" +
              owner +
              " AND id=" +
              q(e.post)
            );
          case "unpublish-entry":
            return (
              "UPDATE entry SET shared=0 WHERE owner=" +
              owner +
              " AND id=" +
              q(e.entry)
            );
          case "delete-entry":
            return (
              "DELETE FROM entry WHERE owner=" + owner + " AND id=" + q(e.entry)
            );
          case "block":
            return e.active
              ? "INSERT OR IGNORE INTO social_block(blocker,blocked) SELECT " +
                  owner +
                  "," +
                  q(e.target) +
                  " WHERE EXISTS(SELECT 1 FROM user WHERE id=" +
                  owner +
                  ") AND EXISTS(SELECT 1 FROM user WHERE id=" +
                  q(e.target) +
                  ")"
              : "DELETE FROM social_block WHERE blocker=" +
                  owner +
                  " AND blocked=" +
                  q(e.target);
        }
      })
      .join(";\n") + ";"
  );
}
