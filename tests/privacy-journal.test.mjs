import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { database, describe } from "../scripts/backup-format.mjs";
import {
  advance,
  durableReplica,
  readReplica,
  recoveryJournal,
} from "../scripts/privacy-replication.mjs";
import { reconciliationSql } from "../scripts/reconciliation.mjs";
import { createTestHarness } from "wrangler";
import { client, account, listen } from "./social-fixtures.mjs";
test("transactional tombstones contain only identifiers and discard stale private edits", () => {
  const db = database();
  try {
    db.exec(
      "INSERT INTO user(id,name,email,email_verified,created_at,updated_at) VALUES('u','U','u@example.invalid',1,0,0); INSERT INTO profile(user_id,username,display_name,bio,published) VALUES('u','uuu','U','old private bio',1); INSERT INTO media VALUES('m'); INSERT INTO source(provider,external_id,url,media_id) VALUES('manual','s','','m'); INSERT INTO entry(id,owner,media_id,provider,external_id,kind,title,creator,show_name,artwork,status,note,created_at,updated_at) VALUES('e','u','m','manual','s','podcast','private title','','','','want','private text','x','x');",
    );
    const before = describe(db);
    db.exec("BEGIN; DELETE FROM entry WHERE id='e'; ROLLBACK;");
    assert.deepEqual(describe(db), before);
    db.exec("UPDATE entry SET note='' WHERE id='e'");
    const rows = db.prepare("SELECT * FROM privacy_outbox").all();
    assert(rows.some((e) => e.action === "delete-entry"));
    assert.doesNotMatch(
      JSON.stringify(rows),
      /private text|private title|old private bio|example.invalid/,
    );
    const journal = {
      events: rows.map((e) => ({
        action: e.action,
        owner: e.owner,
        entry: e.target,
        at: e.at,
      })),
    };
    db.exec(reconciliationSql(journal));
    assert.equal(db.prepare("SELECT count(*) n FROM entry").get().n, 0);
    db.exec("DELETE FROM user WHERE id='u'");
    assert(
      db
        .prepare("SELECT * FROM privacy_outbox WHERE action='delete-account'")
        .get(),
    );
  } finally {
    db.close();
  }
});
test("independent receipts reject gaps, rollback and incomplete disaster coverage", () => {
  const stream = "a".repeat(32),
    at = "2026-12-06T12:00:00.000Z";
  const e = {
    seq: 1,
    action: "delete-account",
    owner: "u",
    target: null,
    active: null,
    at,
  };
  const batch = { stream, head: 1, after: 0, events: [e], sealed: false, at };
  let state = advance(null, batch);
  const manifest = {
    privacy: { stream, seq: 0 },
    createdAt: "2026-12-06T11:00:00.000Z",
  };
  assert.throws(() => recoveryJournal(state, manifest));
  assert.throws(() =>
    advance(null, { ...batch, events: [{ ...e, seq: 2 }], head: 2 }),
  );
  assert.throws(() => advance(state, batch));
  assert.throws(() =>
    advance(state, { ...batch, after: 1, head: 0, events: [] }),
  );
  const root = mkdtempSync(join(tmpdir(), "privacy-test-")),
    path = join(root, "replica"),
    key = randomBytes(32);
  try {
    assert.throws(() =>
      durableReplica(join(root, "missing", "replica"), state, key),
    );
    assert.equal(readReplica(path, key), null);
    durableReplica(path, state, key);
    // A retry after losing a response reads the durable receipt, not the stale cursor.
    const loaded = readReplica(path, key);
    assert.equal(loaded.seq, 1);
    state = advance(loaded, {
      stream,
      head: 1,
      after: 1,
      events: [],
      sealed: true,
      at,
    });
    durableReplica(path, state, key);
    assert.equal(
      recoveryJournal(readReplica(path, key), manifest).events[0].action,
      "delete-account",
    );
    assert.throws(() => readReplica(path, randomBytes(32)));
    assert.doesNotMatch(readFileSync(path, "utf8"), /delete-account/);
    assert.throws(() => recoveryJournal({ ...state, events: [] }, manifest));
    assert.throws(() =>
      recoveryJournal({ ...state, stream: "b".repeat(32) }, manifest),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("D1 concurrent privacy commits survive replication outage; sealed collection remains available under lock", async (t) => {
  const token = randomBytes(32).toString("hex"),
    origin = "http://127.0.0.1:8787";
  const h = createTestHarness({
    workers: [
      {
        configPath: "wrangler.jsonc",
        secrets: {
          BETTER_AUTH_URL: origin,
          BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
          LOCAL_PASSWORD_AUTH: "true",
          PRIVACY_JOURNAL_TOKEN: token,
          DISABLE_LOOKUPS: "true",
        },
      },
    ],
  });
  await h.listen();
  await h.getWorker().applyD1Migrations("DB");
  t.after(() => h.close());
  const req = client((u, o) => h.fetch(u, o), origin),
    cookie = await account(req, "journaluser", randomBytes(20).toString("hex"));
  const ids = [];
  for (let i = 0; i < 3; i++)
    ids.push(
      (
        await req(
          "/me/entries",
          cookie,
          "POST",
          { ...listen, url: "", title: "Private " + i },
          201,
        )
      ).data.id,
    );
  await Promise.all(
    ids.map((id) =>
      req("/me/entries/" + id, cookie, "DELETE", { revision: 1 }),
    ),
  );
  assert.equal((await req("/me/diary", cookie)).data.entries.length, 0);
  const url = origin + "/api/ops/privacy-journal";
  assert.equal((await h.fetch(url)).status, 404);
  const response = await h.fetch(url, {
    headers: { Authorization: "Bearer " + token },
  });
  const batch = await response.json(),
    state = advance(null, batch);
  assert.equal(
    batch.events.filter((e) => e.action === "delete-entry").length,
    3,
  );
  assert.equal(state.seq, batch.head);
  assert.equal(batch.sealed, false);
  const locked = createTestHarness({
    workers: [
      {
        configPath: "wrangler.jsonc",
        secrets: {
          BETTER_AUTH_URL: origin,
          BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
          PRIVACY_JOURNAL_TOKEN: token,
          RECOVERY_LOCKED: "true",
        },
      },
    ],
  });
  await locked.listen();
  await locked.getWorker().applyD1Migrations("DB");
  t.after(() => locked.close());
  assert.equal((await locked.fetch(origin + "/api/session")).status, 503);
  const terminal = await (
    await locked.fetch(url, { headers: { Authorization: "Bearer " + token } })
  ).json();
  assert.equal(terminal.sealed, true);
  assert.equal(advance(null, terminal).checkpoint.seq, terminal.head);
  assert.throws(() =>
    recoveryJournal(state, {
      privacy: { stream: batch.stream, seq: 0 },
      createdAt: "2026-01-01T00:00:00.000Z",
    }),
  );
});
