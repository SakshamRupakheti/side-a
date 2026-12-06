import { readFileSync } from "node:fs";
import { argumentsFor, openBackup } from "./backup-format.mjs";
const args = argumentsFor(["--backup", "--key"]);
const { manifest } = openBackup(
  readFileSync(args.backup, "utf8"),
  readFileSync(args.key),
);
console.log(JSON.stringify(manifest, null, 2));
