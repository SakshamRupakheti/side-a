import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  openSync,
  writeFileSync,
  fsyncSync,
  closeSync,
  readFileSync,
  renameSync,
  existsSync,
} from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
const row = z
  .object({
    seq: z.number().int().positive(),
    action: z.enum([
      "delete-account",
      "delete-entry",
      "unlink",
      "reset-resonance",
      "unpublish-profile",
      "unpublish-entry",
      "unpublish-post",
      "block",
    ]),
    owner: z.string().min(1).max(200),
    target: z.string().max(200).nullable(),
    active: z.number().int().min(0).max(1).nullable(),
    at: z.iso.datetime(),
  })
  .strict();
const response = z
  .object({
    stream: z.string().regex(/^[a-f0-9]{32}$/),
    head: z.number().int().nonnegative(),
    after: z.number().int().nonnegative(),
    events: z.array(row).max(250),
    sealed: z.boolean(),
    at: z.iso.datetime(),
  })
  .strict();
export function advance(state, input) {
  const batch = response.parse(input);
  const current = state ?? {
    version: 1,
    stream: batch.stream,
    seq: 0,
    events: [],
    checkpoint: null,
  };
  if (
    current.stream !== batch.stream ||
    batch.after !== current.seq ||
    batch.head < current.seq
  )
    throw Error("Stream rollback, mismatch or missing sequence");
  let seq = current.seq;
  for (const event of batch.events) {
    if (event.seq !== ++seq) throw Error("Missing or out-of-order sequence");
  }
  if (seq > batch.head) throw Error("Invalid journal head");
  return {
    version: 1,
    stream: current.stream,
    seq,
    events: [...current.events, ...batch.events],
    checkpoint:
      batch.sealed && seq === batch.head ? { seq, at: batch.at } : null,
  };
}
export function encryptReplica(state, key) {
  const nonce = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from("suni-privacy-replica-v1"));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(state)),
    cipher.final(),
  ]);
  return JSON.stringify({
    nonce: nonce.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  });
}
export function readReplica(path, key) {
  if (!existsSync(path)) return null;
  const e = JSON.parse(readFileSync(path, "utf8")),
    decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(e.nonce, "base64"),
    );
  decipher.setAAD(Buffer.from("suni-privacy-replica-v1"));
  decipher.setAuthTag(Buffer.from(e.tag, "base64"));
  return JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(e.data, "base64")),
      decipher.final(),
    ]).toString(),
  );
}
export function durableReplica(path, state, key) {
  const temp = path + "." + randomBytes(8).toString("hex") + ".tmp";
  const fd = openSync(temp, "wx", 0o600);
  try {
    writeFileSync(fd, encryptReplica(state, key));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  if (readReplica(temp, key).seq !== state.seq)
    throw Error("Temporary receipt verification failed");
  renameSync(temp, path);
  if (process.platform !== "win32") {
    const directory = openSync(dirname(path), "r");
    try {
      fsyncSync(directory);
    } finally {
      closeSync(directory);
    }
  }
  const stored = readReplica(path, key);
  if (stored.seq !== state.seq)
    throw Error("Independent acknowledgement verification failed");
  return stored;
}
export function recoveryJournal(state, manifest) {
  const anchor = manifest.privacy;
  if (
    !anchor ||
    !state ||
    state.version !== 1 ||
    state.stream !== anchor.stream ||
    !state.checkpoint ||
    state.checkpoint.seq !== state.seq ||
    state.seq < anchor.seq ||
    Date.parse(state.checkpoint.at) < Date.parse(manifest.createdAt)
  )
    throw Error(
      "Independent terminal coverage unavailable; keep recovery locked",
    );
  let seq = 0;
  for (const e of state.events)
    if (e.seq !== ++seq) throw Error("Missing replicated sequence");
  if (seq !== state.seq) throw Error("Incomplete replica");
  const events = state.events
    .filter((e) => e.seq > anchor.seq)
    .map((e) => {
      const base = { action: e.action, owner: e.owner, at: e.at };
      if (e.action === "unlink") return { ...base, account: e.target };
      if (e.action === "delete-entry" || e.action === "unpublish-entry")
        return { ...base, entry: e.target };
      if (e.action === "unpublish-post") return { ...base, post: e.target };
      if (e.action === "block")
        return { ...base, target: e.target, active: !!e.active };
      return base;
    });
  // SQLite wall time can move backwards. Sequence determines order; use checkpoint time
  // for the existing reconciliation envelope while retaining original times in the replica.
  return {
    version: 1,
    database: "ef1a1e2b-8007-4ad0-8549-55ca0bf49dd5",
    from: manifest.createdAt,
    through: state.checkpoint.at,
    operator: "automated-independent-collector",
    complete: true,
    events: events.map((e) => ({ ...e, at: state.checkpoint.at })),
  };
}
