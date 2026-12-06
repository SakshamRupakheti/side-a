import { readFileSync, realpathSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { schemaHash } from "./backup-format.mjs";
export const production = {
  account: "9b7f1994b7c8b773698af29212d85c77",
  database: "ef1a1e2b-8007-4ad0-8549-55ca0bf49dd5",
};
export function outsideRepository(path, existing = true) {
  const root = realpathSync(resolve("."));
  const full = existing ? realpathSync(path) : resolve(path);
  const rel = relative(root, full);
  if (!rel || (!rel.startsWith("..") && !isAbsolute(rel)))
    throw Error(
      "Keep capture configuration, credentials and backups outside the repository",
    );
}
export function authorizeProduction(config, approval, now = Date.now()) {
  if (
    config.env ||
    config.account_id !== production.account ||
    config.d1_databases?.length !== 1 ||
    config.d1_databases[0].database_id !== production.database ||
    config.d1_databases[0].database_name !== "side-a"
  )
    throw Error("Production identity mismatch");
  if (
    approval.action !== "capture-production-read-only" ||
    approval.account !== production.account ||
    approval.database !== production.database ||
    approval.schemaHash !== schemaHash ||
    !approval.operator?.trim() ||
    approval.schemaVerified !== true
  )
    throw Error(
      "Explicit operator capture authorization and schema verification required",
    );
  const issued = Date.parse(approval.issuedAt),
    expires = Date.parse(approval.expiresAt);
  if (
    !Number.isFinite(issued) ||
    !Number.isFinite(expires) ||
    issued > now ||
    expires <= now ||
    expires - issued > 7 * 86400000
  )
    throw Error("Capture authorization missing, expired or exceeds seven days");
}
export function loadApproval(path) {
  outsideRepository(path);
  return JSON.parse(readFileSync(path, "utf8"));
}
