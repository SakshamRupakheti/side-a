import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test(
  "pre-Sentinel capture restores at its exact schema and survives additive migrations",
  { timeout: 240000 },
  () => {
    const root = mkdtempSync(join(tmpdir(), "suni-legacy-backup-"));
    const code = `
    import assert from 'node:assert/strict';
    import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
    import { resolve, join } from 'node:path';
    import { execFileSync } from 'node:child_process';
    import { randomBytes } from 'node:crypto';
    import { migrationFiles, wrangler, openBackup, schemaHash } from './scripts/backup-format.mjs';
    import { recoveryJournal } from './scripts/privacy-replication.mjs';
    import { authorizeProduction, production } from './scripts/production-backup-policy.mjs';
    const root = process.env.SUNI_TEST_DIRECTORY;
    const migrations = join(root, 'migrations'); mkdirSync(migrations);
    for (const name of migrationFiles) writeFileSync(join(migrations,name),readFileSync(join('migrations',name)));
    const config = join(root,'source.json');
    const binding = {binding:'DB',database_name:'side-a',database_id:'00000000-0000-4000-8000-000000000001',migrations_dir:migrations};
    writeFileSync(config,JSON.stringify({name:'synthetic-legacy',compatibility_date:'2026-05-01',d1_databases:[binding]}));
    wrangler(['d1','migrations','apply','side-a','--config',config,'--local']);
    wrangler(['d1','execute','side-a','--config',config,'--local','--command',"INSERT INTO user(id,name,email,email_verified,created_at,updated_at) VALUES('legacy','Synthetic','legacy@example.invalid',1,0,0); INSERT INTO account(id,user_id,account_id,provider_id,access_token,created_at,updated_at) VALUES('legacy-oauth','legacy','synthetic','google','synthetic-token',0,0); INSERT INTO resonance_profile(owner,payload) VALUES('legacy','{}');"]);
    const key=join(root,'key'), backup=join(root,'snapshot.suni'), target=join(root,'restored');
    writeFileSync(key,randomBytes(32));
    const run=(script,args,env=process.env)=>execFileSync(process.execPath,[script,...args],{env,stdio:'pipe',timeout:90000});
    run('scripts/backup-d1.mjs',['--config',config,'--key',key,'--output',backup]);
    const payload=openBackup(readFileSync(backup,'utf8'),readFileSync(key));
    assert.equal(payload.manifest.privacy,null);
    assert.equal(payload.manifest.migrations.at(-1),'0012_resonance.sql');
    assert.equal(payload.manifest.tables.user.count,1);
    assert.throws(()=>recoveryJournal(null,payload.manifest),/coverage unavailable/);
    const now=Date.now();
    const approval={action:'capture-production-read-only',account:production.account,database:production.database,schemaHash,operator:'Synthetic',schemaVerified:true,issuedAt:new Date(now-1000).toISOString(),expiresAt:new Date(now+60000).toISOString()};
    authorizeProduction({account_id:production.account,d1_databases:[{database_id:production.database,database_name:'side-a'}]},approval,now);
    assert.throws(()=>run('scripts/verify-backup.mjs',['--backup',backup,'--key',key],{...process.env,SUNI_BACKUP_THROUGH:''}));
    run('scripts/restore-d1.mjs',['--backup',backup,'--key',key,'--target',target]);
    const verified=JSON.parse(readFileSync(join(target,'verified.json'),'utf8'));
    assert.equal(verified.trafficAllowed,false); assert.equal(verified.requiresReconciliation,true);
    assert.equal(verified.tables.user.count,1);
    const restoredConfig=join(target,'wrangler.json');
    const restored=JSON.parse(readFileSync(restoredConfig,'utf8'));
    assert.equal(restored.vars.RECOVERY_LOCKED,'true');
    restored.d1_databases[0].migrations_dir=resolve('migrations');
    writeFileSync(restoredConfig,JSON.stringify(restored));
    wrangler(['d1','migrations','apply','side-a','--config',restoredConfig,'--local']);
    const result=JSON.parse(wrangler(['d1','execute','side-a','--config',restoredConfig,'--local','--json','--command','SELECT resonance_generation FROM user; SELECT access_token FROM account; SELECT count(*) n FROM resonance_profile; SELECT count(*) n FROM privacy_stream; PRAGMA foreign_key_check;']));
    assert.equal(result[0].results[0].resonance_generation,0);
    assert.equal(result[1].results[0].access_token,null);
    assert.equal(result[2].results[0].n,0);
    assert.equal(result[3].results[0].n,1);
    assert.deepEqual(result[4].results,[]);
  `;
    try {
      assert.doesNotThrow(() =>
        execFileSync(process.execPath, ["--input-type=module", "-e", code], {
          env: {
            ...process.env,
            SUNI_TEST_DIRECTORY: root,
            SUNI_BACKUP_THROUGH: "0012_resonance.sql",
          },
          stdio: "pipe",
            timeout: 235000,
        }),
      );
      assert.throws(() =>
        execFileSync(
          process.execPath,
          ["--input-type=module", "-e", "import './scripts/backup-format.mjs'"],
          {
            env: { ...process.env, SUNI_BACKUP_THROUGH: "unknown.sql" },
            stdio: "pipe",
          },
        ),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);
