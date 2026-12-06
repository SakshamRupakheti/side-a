import { readFileSync, openSync, closeSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { argumentsFor } from "./backup-format.mjs";
import { outsideRepository } from "./production-backup-policy.mjs";
import {
  advance,
  readReplica,
  durableReplica,
} from "./privacy-replication.mjs";
const args = argumentsFor(["--config"]);
outsideRepository(args.config);
const config = JSON.parse(readFileSync(args.config, "utf8"));
for (const path of [config.key, config.token, dirname(config.replica)])
  outsideRepository(path);
const url = new URL(config.origin);
if (url.origin !== config.origin || url.protocol !== "https:")
  throw Error("Use the exact approved HTTPS origin");
const key = readFileSync(config.key),
  token = readFileSync(config.token, "utf8").trim(),
  lock = config.replica + ".lock";
const fd = openSync(lock, "wx", 0o600);
try {
  let state = readReplica(config.replica, key);
  for (let i = 0; i < 100; i++) {
    const res = await fetch(
      config.origin + "/api/ops/privacy-journal?after=" + (state?.seq ?? 0),
      {
        headers: { Authorization: "Bearer " + token },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!res.ok)
      throw Error(
        "Journal collection unavailable; recovery coverage remains unconfirmed",
      );
    const text = await res.text();
    if (text.length > 256000) throw Error("Journal batch too large");
    const batch = JSON.parse(text),
      next = advance(state, batch);
    state = durableReplica(config.replica, next, key);
    if (state.seq === batch.head) {
      console.log(
        "Independent encrypted receipt persisted through sequence " +
          state.seq +
          "; terminal checkpoint " +
          Boolean(state.checkpoint),
      );
      break;
    }
  }
} finally {
  closeSync(fd);
  rmSync(lock, { force: true });
}
