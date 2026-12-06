import { readFileSync } from "node:fs";
import { argumentsFor, writePrivate } from "./backup-format.mjs";
import { outsideRepository } from "./production-backup-policy.mjs";
import { encryptJournal } from "./reconciliation.mjs";
const args = argumentsFor(["--input", "--key", "--output"]);
outsideRepository(args.input);
outsideRepository(args.key);
outsideRepository(args.output, false);
writePrivate(
  args.output,
  encryptJournal(
    JSON.parse(readFileSync(args.input, "utf8")),
    readFileSync(args.key),
  ),
);
console.log(
  "Reconciliation journal sealed. Preserve it separately from database snapshots.",
);
