import { readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  argumentsFor,
  writePrivate,
  wrangler,
  scrub,
} from "./backup-format.mjs";
import { decryptJournal, reconciliationSql } from "./reconciliation.mjs";
const args = argumentsFor(["--target", "--journal", "--key", "--cutoff"]);
const target = resolve(args.target),
  config = join(target, "wrangler.json"),
  ready = join(target, "reconciled.json");
const settings = JSON.parse(readFileSync(config, "utf8")),
  verified = JSON.parse(readFileSync(join(target, "verified.json"), "utf8"));
if (
  settings.account_id ||
  settings.vars?.RECOVERY_LOCKED !== "true" ||
  settings.env ||
  settings.name !== "suni-recovery" ||
  settings.d1_databases?.length !== 1 ||
  settings.d1_databases[0].database_id !==
    "00000000-0000-4000-8000-000000000001"
)
  throw Error("Only a verified local recovery target is supported");
if (existsSync(ready)) throw Error("Target already reconciled");
const journal = decryptJournal(
  readFileSync(args.journal, "utf8"),
  readFileSync(args.key),
  verified.source,
  args.cutoff,
);
const file = join(target, "reconcile.sql");
if (journal.operator !== "automated-independent-collector")
  throw Error(
    "Use an automatically collected independent journal; manual completeness assertions are insufficient",
  );
try {
  writePrivate(file, reconciliationSql(journal) + "\n" + scrub);
  wrangler([
    "d1",
    "execute",
    "side-a",
    "--config",
    config,
    "--local",
    "--file",
    file,
  ]);
  const checks = JSON.parse(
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
  if (checks[0].results.length)
    throw Error("Reconciliation foreign keys failed");
  writePrivate(
    ready,
    JSON.stringify({
      through: journal.through,
      events: journal.events.length,
      trafficAllowed: false,
      operatorAcceptanceRequired: true,
    }),
  );
  console.log(
    "Local reconciliation passed. Operator acceptance and traffic approval remain required.",
  );
} finally {
  rmSync(file, { force: true });
}
