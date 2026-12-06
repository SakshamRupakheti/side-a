import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createCipheriv } from "node:crypto";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createTestHarness, unstable_splitSqlQuery } from "wrangler";
import {
  database,
  tables,
  quote,
  seal,
  openBackup,
  restoreSql,
  wrangler,
  privateDirectory,
} from "../scripts/backup-format.mjs";
import {
  client,
  account,
  profile,
  listen,
  postcard,
} from "./social-fixtures.mjs";
import { freshTaste } from "../shared/resonance.ts";
import { encryptJournal } from "../scripts/reconciliation.mjs";
import { advance, recoveryJournal } from "../scripts/privacy-replication.mjs";

test(
  "encrypted independent D1 recovery, corruption, privacy and incident rehearsal",
  { timeout: 180000 },
  async (t) => {
    const start = performance.now(),
      origin = "http://127.0.0.1:8787";
    const secrets = {
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      LOCAL_PASSWORD_AUTH: "true",
      DISABLE_LOOKUPS: "true",
      DISABLE_RESONANCE: "true",
    };
    const harness = createTestHarness({
      workers: [{ configPath: "wrangler.jsonc", secrets }],
    });
    await harness.listen();
    await harness.getWorker().applyD1Migrations("DB");
    t.after(() => harness.close());
    const db = (await harness.getWorker().getEnv()).DB,
      req = client((u, o) => harness.fetch(u, o), origin);
    const password = randomBytes(24).toString("hex");
    const a = await account(req, "alice", password),
      b = await account(req, "bob", password),
      c = await account(req, "carol", password);
    await req("/me/profile", a, "PUT", {
      ...profile("alice", true),
      display_name: "Alice नेपाली 日本語",
    });
    const entry = (
      await req("/me/entries", a, "POST", { ...listen, shared: true }, 201)
    ).data.id;
    const post = (
      await req("/me/posts/" + entry, a, "PUT", postcard(1, 0, true))
    ).data.id;
    const privateEntry = (
      await req(
        "/me/entries",
        b,
        "POST",
        { ...listen, title: "Private नेपाली history" },
        201,
      )
    ).data.id;
    await req("/me/posts/" + privateEntry, b, "PUT", postcard());
    await req("/me/social/follow/alice", b, "PUT", { active: true });
    await req("/me/social/bookmark/" + post, b, "PUT", { active: true });
    await req("/me/profile", c, "PUT", profile("carol", true));
    await req("/me/social/block/carol", b, "PUT", { active: true });
    const { scope } = (await req("/me/playback", a)).data;
    await req("/me/playback", a, "PUT", {
      scope,
      progress: {
        item: {
          url: listen.url,
          title: listen.title,
          creator: "Fixture",
          artwork: "",
        },
        duration: 120,
        position: 100,
        spans: [[0, 100]],
        complete: false,
        updated: Date.now(),
      },
    });
    const owner = await db
      .prepare("SELECT id FROM user WHERE name='alice'")
      .first("id");
    const taste = freshTaste();
    taste.enabled = true;
    await db
      .prepare("INSERT INTO resonance_profile(owner,payload) VALUES(?,?)")
      .bind(owner, JSON.stringify(taste))
      .run();
    await db
      .prepare("UPDATE entry SET history_evidence=? WHERE id=?")
      .bind(JSON.stringify({ activity: 2, first: "2026-01-01" }), privateEntry)
      .run();
    const mem = database(),
      names = tables(mem);
    const rows = await db.batch(
      names.map((n) =>
        db.prepare(
          "SELECT " +
            mem
              .prepare("PRAGMA table_info(" + quote(n) + ")")
              .all()
              .map((c) => quote(c.name))
              .join(",") +
            " FROM " +
            quote(n),
        ),
      ),
    );
    mem.close();
    const literal = (v) =>
      v === null
        ? "NULL"
        : typeof v === "number"
          ? String(v)
          : "'" + String(v).replaceAll("'", "''") + "'";
    const sql = names
      .flatMap((name, i) =>
        rows[i].results.map(
          (r) =>
            "INSERT INTO " +
            quote(name) +
            "(" +
            Object.keys(r).map(quote).join(",") +
            ") VALUES(" +
            Object.values(r).map(literal).join(",") +
            ");",
        ),
      )
      .join("\n");
    const key = randomBytes(32),
      encrypted = seal(sql, key);
    assert.throws(() => openBackup(encrypted, randomBytes(32)));
    const corrupt = JSON.parse(encrypted);
    corrupt.data = Buffer.from("corrupted").toString("base64");
    assert.throws(() => openBackup(JSON.stringify(corrupt), key));
    assert.throws(() =>
      openBackup(JSON.stringify({ ...JSON.parse(encrypted), version: 2 }), key),
    );
    const incompatible = openBackup(encrypted, key);
    incompatible.manifest.schemaHash = "unknown-schema";
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, nonce);
    cipher.setAAD(Buffer.from("suni-backup-v1"));
    const wrongSchema = Buffer.concat([
      cipher.update(JSON.stringify(incompatible)),
      cipher.final(),
    ]);
    assert.throws(
      () =>
        openBackup(
          JSON.stringify({
            version: 1,
            nonce: nonce.toString("base64"),
            tag: cipher.getAuthTag().toString("base64"),
            data: wrongSchema.toString("base64"),
          }),
          key,
        ),
      /schema/,
    );
    const root = mkdtempSync(join(tmpdir(), "suni-drill-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const vault = join(root, "vault");
    privateDirectory(vault);
    const keyPath = join(vault, "backup.key");
    writeFileSync(keyPath, key, { mode: 0o600 });
    const config = join(vault, "wrangler.json");
    writeFileSync(
      config,
      JSON.stringify({
        name: "drill",
        compatibility_date: "2026-05-01",
        d1_databases: [
          {
            binding: "DB",
            database_name: "side-a",
            database_id: "00000000-0000-4000-8000-000000000001",
            migrations_dir: resolve("migrations"),
          },
        ],
      }),
    );
    wrangler([
      "d1",
      "migrations",
      "apply",
      "side-a",
      "--config",
      config,
      "--local",
    ]);
    // Seed the source without sanitizing it, so the backup includes the historical sessions.
    const seed = join(vault, "seed.sql"),
      plan = restoreSql(openBackup(encrypted, key));
    const { scrub } = await import("../scripts/backup-format.mjs");
    writeFileSync(seed, plan.replace(scrub, ""));
    wrangler([
      "d1",
      "execute",
      "side-a",
      "--config",
      config,
      "--local",
      "--file",
      seed,
    ]);
    rmSync(seed);
    const backup = join(vault, "snapshot.suni"),
      target = join(root, "restored");
    const run = (script, args) =>
      execFileSync(process.execPath, ["scripts/" + script, ...args], {
        encoding: "utf8",
        stdio: "pipe",
      });
    run("backup-d1.mjs", [
      "--config",
      config,
      "--key",
      keyPath,
      "--output",
      backup,
    ]);
    run("verify-backup.mjs", ["--backup", backup, "--key", keyPath]);
    const saved = openBackup(readFileSync(backup, "utf8"), key);
    assert.deepEqual(
      saved.manifest.tables,
      openBackup(encrypted, key).manifest.tables,
    );
    run("restore-d1.mjs", [
      "--backup",
      backup,
      "--key",
      keyPath,
      "--target",
      target,
    ]);
    assert(existsSync(join(target, "verified.json")));
    assert.equal(
      JSON.parse(readFileSync(join(target, "verified.json"), "utf8"))
        .trafficAllowed,
      false,
    );
    wrangler([
      "d1",
      "execute",
      "side-a",
      "--config",
      config,
      "--local",
      "--command",
      "DELETE FROM user WHERE name='bob'; UPDATE user SET resonance_generation=resonance_generation+1 WHERE name='alice'; UPDATE entry SET shared=0 WHERE shared=1",
    ]);
    const automatic = JSON.parse(
      wrangler([
        "d1",
        "execute",
        "side-a",
        "--config",
        config,
        "--local",
        "--command",
        "SELECT seq,action,owner,target,active,at FROM privacy_outbox ORDER BY seq",
        "--json",
      ]),
    )[0].results;
    const at = new Date().toISOString();
    const replica = advance(null, {
      stream: saved.manifest.privacy.stream,
      head: automatic.at(-1)?.seq ?? 0,
      after: 0,
      events: automatic,
      sealed: true,
      at,
    });
    const journal = recoveryJournal(replica, saved.manifest);
    const journalKey = randomBytes(32),
      journalKeyPath = join(vault, "journal.key"),
      journalPath = join(vault, "journal.suni");
    writeFileSync(journalKeyPath, journalKey);
    writeFileSync(journalPath, encryptJournal(journal, journalKey));
    run("reconcile-d1.mjs", [
      "--target",
      target,
      "--journal",
      journalPath,
      "--key",
      journalKeyPath,
      "--cutoff",
      at,
    ]);
    assert(existsSync(join(target, "reconciled.json")));
    const reconciled = JSON.parse(
      wrangler([
        "d1",
        "execute",
        "side-a",
        "--config",
        join(target, "wrangler.json"),
        "--local",
        "--command",
        "SELECT (SELECT count(*) FROM user WHERE name='bob') deleted,(SELECT count(*) FROM resonance_profile) taste,(SELECT count(*) FROM social_public) published",
        "--json",
      ]),
    )[0].results[0];
    assert.deepEqual(reconciled, { deleted: 0, taste: 0, published: 0 });
    assert.throws(() =>
      run("restore-d1.mjs", [
        "--backup",
        backup,
        "--key",
        keyPath,
        "--target",
        target,
      ]),
    );
    const interrupted = join(root, "interrupted");
    privateDirectory(interrupted);
    assert.throws(() =>
      run("restore-d1.mjs", [
        "--backup",
        backup,
        "--key",
        keyPath,
        "--target",
        interrupted,
      ]),
    );
    const restored = createTestHarness({
      workers: [{ configPath: "wrangler.jsonc", secrets }],
    });
    await restored.listen();
    await restored.getWorker().applyD1Migrations("DB");
    t.after(() => restored.close());
    const rdb = (await restored.getWorker().getEnv()).DB;
    await rdb.batch(
      unstable_splitSqlQuery(restoreSql(saved)).map((s) => rdb.prepare(s)),
    );
    const call = client((u, o) => restored.fetch(u, o), origin);
    await call("/me/diary", a, "GET", undefined, 401);
    const fresh = (
      await call("/auth/sign-in/email", "", "POST", {
        email: "alice@social-preview.invalid",
        password,
      })
    ).cookie;
    const other = (
      await call("/auth/sign-in/email", "", "POST", {
        email: "bob@social-preview.invalid",
        password,
      })
    ).cookie;
    await call("/me/entries/" + entry, other, "GET", undefined, 404);
    assert.equal(
      (await call("/me/entries/" + entry, fresh)).data.note,
      listen.note,
    );
    assert.equal((await call("/people?q=Alice")).data.people.length, 1);
    assert.equal((await call("/feed?q=Thousand")).data.posts.length, 1);
    assert.equal(
      (await call("/u/bob", "", "GET", undefined, 404)).data.error.length > 0,
      true,
    );
    assert.equal((await call("/me/export", fresh)).data.resonance, null);
    const paused = (await call("/me/resonance", fresh)).data;
    await rdb
      .prepare("INSERT INTO resonance_profile(owner,payload) VALUES(?,?)")
      .bind(owner, JSON.stringify(taste))
      .run();
    assert.equal(paused.available, false);
    await call("/me/resonance", fresh, "DELETE", {
      scope,
      generation: paused.generation,
    });
    assert.equal((await call("/me/export", fresh)).data.resonance, null);
    await call(
      "/me/resonance",
      fresh,
      "DELETE",
      { scope, generation: paused.generation },
      409,
    );
    await call(
      "/me/resonance",
      fresh,
      "PUT",
      { scope, update: { action: "enable" } },
      503,
    );
    await call("/me/account", fresh, "DELETE", { confirmation: "DELETE" });
    assert.equal(
      (await rdb.prepare("PRAGMA foreign_key_check").all()).results.length,
      0,
    );
    assert.equal((await call("/feed?q=Thousand")).data.posts.length, 0);
    await call("/me/diary", fresh, "GET", undefined, 401);
    assert(c);
    t.diagnostic(
      "Complete encrypted backup and two disposable D1 restores verified in " +
        Math.round(performance.now() - start) +
        " ms",
    );
  },
);
