import { readFileSync } from "node:fs";
import { argumentsFor, openBackup, writePrivate } from "./backup-format.mjs";
import { outsideRepository } from "./production-backup-policy.mjs";
import { readReplica, recoveryJournal } from "./privacy-replication.mjs";
import { encryptJournal } from "./reconciliation.mjs";
const a = argumentsFor([
  "--backup",
  "--backup-key",
  "--replica",
  "--journal-key",
  "--output",
  "--cutoff",
]);
for (const path of [a.backup, a["backup-key"], a.replica, a["journal-key"]])
  outsideRepository(path);
outsideRepository(a.output, false);
const { manifest } = openBackup(
  readFileSync(a.backup, "utf8"),
  readFileSync(a["backup-key"]),
);
const key = readFileSync(a["journal-key"]),
  journal = recoveryJournal(readReplica(a.replica, key), manifest);
if (
  !Number.isFinite(Date.parse(a.cutoff)) ||
  Date.parse(journal.through) < Date.parse(a.cutoff) ||
  Date.parse(a.cutoff) < Date.parse(manifest.createdAt)
)
  throw Error("Incident cutoff is not covered by the independent checkpoint");
writePrivate(a.output, encryptJournal(journal, key));
console.log(
  "Automatic reconciliation prepared from independent terminal coverage.",
);
