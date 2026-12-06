import { readFileSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  authorizeProduction,
  loadApproval,
  outsideRepository,
} from "./production-backup-policy.mjs";
import {
  argumentsFor,
  database,
  tables,
  wrangler,
  privateDirectory,
  writePrivate,
  seal,
  openBackup,
} from "./backup-format.mjs";
const args = argumentsFor(
  ["--config", "--key", "--output"],
  ["--authorization"],
);
const config = JSON.parse(readFileSync(args.config, "utf8"));
const remote = Boolean(args.authorization);
if (remote) {
  authorizeProduction(config, loadApproval(args.authorization));
  outsideRepository(args.config);
  outsideRepository(args.key);
  outsideRepository(dirname(resolve(args.output)));
} else if (
  config.account_id ||
  config.env ||
  config.d1_databases?.length !== 1 ||
  config.d1_databases[0].database_id !== "00000000-0000-4000-8000-000000000001"
)
  throw Error("Use a dedicated synthetic local configuration");
const temp = join(dirname(resolve(args.output)), "backup-" + randomUUID());
privateDirectory(temp);
const db = database();
try {
  const capturedAt = new Date().toISOString();
  const sql = join(temp, "snapshot.sql");
  wrangler([
    "d1",
    "export",
    config.d1_databases[0].database_name,
    "--config",
    resolve(args.config),
    remote ? "--remote" : "--local",
    "--no-schema",
    "--table",
    ...tables(db),
    "--output",
    sql,
  ]);
  const key = readFileSync(args.key);
  const encrypted = seal(readFileSync(sql, "utf8"), key, capturedAt);
  openBackup(encrypted, key);
  writePrivate(resolve(args.output), encrypted);
  openBackup(readFileSync(args.output, "utf8"), key);
  console.log("Authenticated encrypted backup created");
} finally {
  db.close();
  rmSync(temp, { recursive: true, force: true });
}
