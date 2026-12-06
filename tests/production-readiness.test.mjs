import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  authorizeProduction,
  production,
} from "../scripts/production-backup-policy.mjs";
import { schemaHash, database } from "../scripts/backup-format.mjs";
import {
  encryptJournal,
  decryptJournal,
  validateJournal,
  reconciliationSql,
} from "../scripts/reconciliation.mjs";
test("production capture requires matching unexpired operator authorization", () => {
  const now = Date.now(),
    config = {
      account_id: production.account,
      d1_databases: [
        { database_id: production.database, database_name: "side-a" },
      ],
    };
  const approval = {
    action: "capture-production-read-only",
    account: production.account,
    database: production.database,
    schemaHash,
    operator: "Synthetic operator",
    schemaVerified: true,
    issuedAt: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60000).toISOString(),
  };
  assert.doesNotThrow(() => authorizeProduction(config, approval, now));
  for (const bad of [
    { ...approval, action: "deploy" },
    { ...approval, schemaVerified: false },
    { ...approval, schemaHash: "old" },
    { ...approval, expiresAt: new Date(now - 1).toISOString() },
    { ...approval, expiresAt: new Date(now + 8 * 86400000).toISOString() },
  ])
    assert.throws(() => authorizeProduction(config, bad, now));
  assert.throws(() =>
    authorizeProduction({ ...config, account_id: "other" }, approval, now),
  );
});
test("reconciliation authenticates coverage and safely applies privacy events", () => {
  const from = "2026-01-01T00:00:00.000Z",
    through = "2026-01-03T00:00:00.000Z",
    at = "2026-01-02T00:00:00.000Z";
  const journal = {
    version: 1,
    database: production.database,
    from,
    through,
    operator: "Synthetic",
    complete: true,
    events: [
      { action: "unlink", owner: "a", account: "credential", at },
      { action: "withdraw-consent", owner: "a", at },
      { action: "reset-resonance", owner: "a", at },
      { action: "unpublish-profile", owner: "a", at },
      { action: "unpublish-entry", owner: "a", entry: "missing", at },
      { action: "unpublish-post", owner: "a", post: "missing", at },
      { action: "block", owner: "a", target: "b", active: true, at },
      { action: "block", owner: "a", target: "b", active: false, at },
      { action: "delete-account", owner: "b", at },
    ],
  };
  const key = randomBytes(32),
    sealed = encryptJournal(journal, key);
  assert.deepEqual(decryptJournal(sealed, key, from, through), journal);
  assert.throws(() => decryptJournal(sealed, randomBytes(32), from, through));
  assert.throws(() =>
    validateJournal({ ...journal, complete: false }, from, through),
  );
  assert.throws(() =>
    validateJournal(journal, "2025-01-01T00:00:00Z", through),
  );
  assert.throws(() => validateJournal(journal, from, "2027-01-01T00:00:00Z"));
  assert.throws(() =>
    validateJournal(
      {
        ...journal,
        events: [{ ...journal.events[0], note: "forbidden private text" }],
      },
      from,
      through,
    ),
  );
  const db = database();
  try {
    db.exec(
      "INSERT INTO user(id,name,email,email_verified,created_at,updated_at) VALUES('a','A','a@example.invalid',1,0,0),('b','B','b@example.invalid',1,0,0); INSERT INTO account(id,user_id,account_id,provider_id,created_at,updated_at) VALUES('credential','a','x','google',0,0); INSERT INTO profile(user_id,username,display_name,published) VALUES('a','aaa','AAA',1); INSERT INTO resonance_profile(owner,payload) VALUES('a','{}');",
    );
    db.exec(reconciliationSql(journal));
    assert.equal(db.prepare("SELECT count(*) n FROM account").get().n, 0);
    assert.equal(
      db.prepare("SELECT count(*) n FROM resonance_profile").get().n,
      0,
    );
    assert.equal(
      db.prepare("SELECT published FROM profile").get().published,
      0,
    );
    assert.equal(db.prepare("SELECT count(*) n FROM user").get().n, 1);
    assert.equal(db.prepare("SELECT count(*) n FROM social_block").get().n, 0);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
  } finally {
    db.close();
  }
});
