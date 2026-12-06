import { readFileSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  argumentsFor,
  database,
  tables,
  wrangler,
  privateDirectory,
  writePrivate,
  seal,
} from "./backup-format.mjs";
const args = argumentsFor(["--config", "--key", "--output"]);
const config = JSON.parse(readFileSync(args.config, "utf8"));
if (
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
  const sql = join(temp, "snapshot.sql");
  wrangler([
    "d1",
    "export",
    config.d1_databases[0].database_name,
    "--config",
    resolve(args.config),
    "--local",
    "--no-schema",
    "--table",
    ...tables(db),
    "--output",
    sql,
  ]);
  writePrivate(
    resolve(args.output),
    seal(readFileSync(sql, "utf8"), readFileSync(args.key)),
  );
  console.log("Authenticated encrypted backup created");
} finally {
  db.close();
  rmSync(temp, { recursive: true, force: true });
}
