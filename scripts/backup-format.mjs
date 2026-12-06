import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { resolve, dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
export const quote = (s) => '"' + s.replaceAll('"', '""') + '"';
const directory = new URL("../migrations/", import.meta.url);
const available = readdirSync(directory)
  .filter((n) => n.endsWith(".sql"))
  .sort();
// Explicitly bind pre-migration captures and restores to a reviewed schema.
// Never infer a newer schema or invent a privacy-stream anchor for old data.
const through = process.env.SUNI_BACKUP_THROUGH || available.at(-1);
const boundary = available.indexOf(through);
if (boundary < available.indexOf("0012_resonance.sql") || boundary < 0)
  throw Error("Unsupported backup migration boundary");
export const migrationFiles = available.slice(0, boundary + 1);
const files = migrationFiles;
const hasJournal = files.includes("0014_privacy_outbox.sql");
const hasGeneration = files.includes("0013_resonance_consent.sql");
export const schema = files
  .map((n) => readFileSync(new URL(n, directory), "utf8"))
  .join("\n");
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const schemaHash = hash(schema);
export function database() {
  const db = new DatabaseSync(":memory:");
  db.exec(schema);
  return db;
}
export function tables(db) {
  return db
    .prepare("PRAGMA table_list")
    .all()
    .filter(
      (r) =>
        r.schema === "main" &&
        r.type === "table" &&
        !r.name.startsWith("sqlite_"),
    )
    .map((r) => r.name)
    .sort();
}
export function triggers(db) {
  return db
    .prepare(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name",
    )
    .all();
}
export function describe(db) {
  return Object.fromEntries(
    tables(db).map((name) => {
      const rows = db
        .prepare("SELECT * FROM " + quote(name))
        .all()
        .map((row) => JSON.stringify(row))
        .sort();
      return [name, { count: rows.length, sha256: hash(JSON.stringify(rows)) }];
    }),
  );
}
export function check(db) {
  if (db.prepare("PRAGMA foreign_key_check").all().length)
    throw Error("Foreign-key verification failed");
  if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw Error("SQLite integrity verification failed");
}
export function importData(sql) {
  const db = database();
  try {
    const ts = triggers(db);
    for (const t of ts) db.exec("DROP TRIGGER " + quote(t.name));
    if (hasJournal) db.exec("DELETE FROM privacy_stream");
    db.exec("BEGIN; PRAGMA defer_foreign_keys=ON;\n" + sql + "\nCOMMIT;");
    check(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
export function seal(sql, key, capturedAt = new Date().toISOString()) {
  if (key.length !== 32) throw Error("Use a separate 32-byte backup key");
  const db = importData(sql);
  try {
    const manifest = {
      version: 1,
      schemaHash,
      migrations: files,
      createdAt: capturedAt,
      tables: describe(db),
      sqlHash: hash(sql),
      privacy: hasJournal
        ? {
            stream: db
              .prepare("SELECT epoch FROM privacy_stream WHERE id=1")
              .get().epoch,
            seq: db
              .prepare("SELECT coalesce(max(seq),0) AS n FROM privacy_outbox")
              .get().n,
          }
        : null,
    };
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from("suni-backup-v1"));
    const data = Buffer.concat([
      cipher.update(JSON.stringify({ manifest, sql })),
      cipher.final(),
    ]);
    return JSON.stringify({
      version: 1,
      nonce: nonce.toString("base64"),
      tag: cipher.getAuthTag().toString("base64"),
      data: data.toString("base64"),
    });
  } finally {
    db.close();
  }
}
export function openBackup(encrypted, key) {
  const e = JSON.parse(encrypted);
  if (e.version !== 1 || key.length !== 32)
    throw Error("Unsupported backup or key");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(e.nonce, "base64"),
  );
  decipher.setAAD(Buffer.from("suni-backup-v1"));
  decipher.setAuthTag(Buffer.from(e.tag, "base64"));
  const payload = JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(e.data, "base64")),
      decipher.final(),
    ]).toString(),
  );
  if (
    payload.manifest.version !== 1 ||
    payload.manifest.schemaHash !== schemaHash ||
    JSON.stringify(payload.manifest.migrations) !== JSON.stringify(files) ||
    payload.manifest.sqlHash !== hash(payload.sql)
  )
    throw Error("Backup schema or integrity mismatch");
  const db = importData(payload.sql);
  try {
    if (
      JSON.stringify(describe(db)) !== JSON.stringify(payload.manifest.tables)
    )
      throw Error("Table digest mismatch");
  } finally {
    db.close();
  }
  return payload;
}
export const scrub =
  "DELETE FROM session; DELETE FROM verification; DELETE FROM rate_limit; UPDATE account SET access_token=NULL,refresh_token=NULL,id_token=NULL; DELETE FROM resonance_profile;" +
  (hasGeneration
    ? "UPDATE user SET resonance_generation=resonance_generation+1;"
    : "");
export const rebuild =
  "DELETE FROM social_search; INSERT INTO social_search(rowid,title,creator,show_name,kind) SELECT l.rowid,v.title,v.creator,v.show_name,v.kind FROM social_listing l JOIN social_public v ON v.id=l.id; DELETE FROM social_names; INSERT INTO social_names(rowid,username,display_name) SELECT rowid,username,display_name FROM profile WHERE published=1 AND social_hidden=0;";
export function restoreSql(payload) {
  const db = database();
  try {
    const ts = triggers(db);
    return (
      "PRAGMA defer_foreign_keys=ON;\n" +
      ts.map((t) => "DROP TRIGGER " + quote(t.name) + ";").join("\n") +
      (hasJournal ? "\nDELETE FROM privacy_stream;\n" : "\n") +
      "\n" +
      payload.sql +
      "\n" +
      scrub +
      "\n" +
      rebuild +
      "\n" +
      ts.map((t) => t.sql + ";").join("\n")
    );
  } finally {
    db.close();
  }
}
export function privateDirectory(path) {
  mkdirSync(path, { mode: 0o700 });
  if (process.platform === "win32") {
    const who = execFileSync("whoami", [], { encoding: "utf8" }).trim();
    execFileSync(
      "icacls",
      [path, "/inheritance:r", "/grant:r", who + ":(OI)(CI)F"],
      { stdio: "pipe" },
    );
  }
}
export function writePrivate(path, data) {
  writeFileSync(path, data, { mode: 0o600, flag: "wx" });
}
export function wrangler(args) {
  try {
    return execFileSync(
      process.execPath,
      [resolve("node_modules/wrangler/bin/wrangler.js"), ...args],
      {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        timeout: 120000,
        env: {
          ...process.env,
          WRANGLER_SEND_METRICS: "false",
          WRANGLER_LOG_PATH: join(
            dirname(resolve(args[args.indexOf("--config") + 1])),
            "private-operation.log",
          ),
        },
      },
    );
  } catch {
    throw Error(
      "Local D1 operation failed. Keep the target offline; inspect the restricted operation log.",
    );
  }
}
export function argumentsFor(names, optional = []) {
  const args = process.argv.slice(2),
    result = {};
  for (let i = 0; i < args.length; i += 2) {
    if (![...names, ...optional].includes(args[i]) || !args[i + 1])
      throw Error("Expected " + names.join(", "));
    result[args[i].slice(2)] = args[i + 1];
  }
  for (const name of names)
    if (!result[name.slice(2)]) throw Error("Required " + name);
  return result;
}
