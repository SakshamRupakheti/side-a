import { randomBytes } from "node:crypto";
import { resolve, join } from "node:path";
import {
  argumentsFor,
  privateDirectory,
  writePrivate,
} from "./backup-format.mjs";
import { outsideRepository } from "./production-backup-policy.mjs";
const args = argumentsFor(["--directory"]);
const directory = resolve(args.directory);
outsideRepository(directory, false);
privateDirectory(directory);
writePrivate(join(directory, "backup.key"), randomBytes(32));
writePrivate(join(directory, "reconciliation.key"), randomBytes(32));
console.log(
  "Independent keys created in the restricted directory. Make a separate encrypted offline recovery copy.",
);
