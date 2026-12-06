import { readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  argumentsFor,
  openBackup,
  restoreSql,
  wrangler,
  privateDirectory,
  writePrivate,
  importData,
  scrub,
  describe,
  tables,
  quote,
  hash,
  migrationFiles,
} from "./backup-format.mjs";
const args = argumentsFor(["--backup", "--key", "--target"]);
const payload = openBackup(
  readFileSync(args.backup, "utf8"),
  readFileSync(args.key),
);
const target = resolve(args.target);
if (existsSync(target))
  throw Error(
    "Restore requires a new empty local target; discard an interrupted target and choose a new path",
  );
privateDirectory(target);
const migrations = join(target, "migrations");
privateDirectory(migrations);
for (const name of migrationFiles)
  writePrivate(
    join(migrations, name),
    readFileSync(new URL("../migrations/" + name, import.meta.url)),
  );
const config = join(target, "wrangler.json"),
  sql = join(target, "restore.sql");
writePrivate(
  config,
  JSON.stringify({
    name: "suni-recovery",
    vars: { RECOVERY_LOCKED: "true" },
    compatibility_date: "2026-05-01",
    d1_databases: [
      {
        binding: "DB",
        database_name: "side-a",
        database_id: "00000000-0000-4000-8000-000000000001",
        migrations_dir: migrations,
      },
    ],
  }),
);
try {
  wrangler([
    "d1",
    "migrations",
    "apply",
    "side-a",
    "--config",
    config,
    "--local",
  ]);
  writePrivate(sql, restoreSql(payload));
  wrangler([
    "d1",
    "execute",
    "side-a",
    "--config",
    config,
    "--local",
    "--file",
    sql,
  ]);
  const result = JSON.parse(
    wrangler([
      "d1",
      "execute",
      "side-a",
      "--config",
      config,
      "--local",
      "--command",
      "PRAGMA foreign_key_check",
      "--json",
    ]),
  );
  if (result[0].results.length) throw Error("Restored foreign keys invalid");
  const expected = importData(payload.sql);
  try {
    expected.exec(scrub);
    const names = tables(expected);
    const actual = JSON.parse(
      wrangler([
        "d1",
        "execute",
        "side-a",
        "--config",
        config,
        "--local",
        "--command",
        names.map((n) => "SELECT * FROM " + quote(n)).join(";"),
        "--json",
      ]),
    );
    const summary = Object.fromEntries(
      names.map((name, i) => {
        const rows = actual[i].results.map((r) => JSON.stringify(r)).sort();
        return [
          name,
          { count: rows.length, sha256: hash(JSON.stringify(rows)) },
        ];
      }),
    );
    if (JSON.stringify(summary) !== JSON.stringify(describe(expected)))
      throw Error("Restored table content mismatch");
    writePrivate(
      join(target, "verified.json"),
      JSON.stringify({
        source: payload.manifest.createdAt,
        tables: summary,
        trafficAllowed: false,
        requiresReconciliation: true,
      }),
    );
  } finally {
    expected.close();
  }
  console.log(
    "Local restore complete; sessions and provider tokens revoked, personalization reset. Reconcile post-snapshot deletions before any release.",
  );
} finally {
  rmSync(sql, { force: true });
}
