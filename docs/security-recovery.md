# Encrypted independent recovery

For guarded production capture and mandatory reconciliation after local restore, follow [Sentinel V1.2 production readiness](security-production-readiness.md). Restore targets remain local and locked.

The procedure below was exercised with synthetic local D1 data. Use the exact code and migrations that created the snapshot. The manifest schema hash rejects mismatched migration files. Capture accepts a dedicated local source or explicitly authorized production configuration. Restore creates local targets only. Production capture and maintenance require the operator checks in the V1.2 readiness report.

## Pre-migration release captures

Production can have an older schema than the release checkout. Before capture, inspect its applied migration ledger and schema. Set `SUNI_BACKUP_THROUGH` to the exact last applied migration filename (supported: `0012_resonance.sql` onward). Leave it unset for the current schema. Unknown boundaries are rejected. Use the same setting for capture, verification, and disposable restoration. The expiring capture authorization must contain the schema hash for that selected prefix, not the candidate's newer schema hash.

~~~powershell
$env:SUNI_BACKUP_THROUGH = '0012_resonance.sql'
# Run the approved capture, verification and local restoration commands below.
# Clear this setting before normal current-schema operations:
Remove-Item Env:SUNI_BACKUP_THROUGH
~~~

The restore copies only the authenticated migration prefix into its isolated target. An older snapshot has no privacy-stream anchor; this is recorded as null, never fabricated. Automatic privacy reconciliation refuses that snapshot. Integrity verification does not authorize serving it. Apply pending additive migrations to the disposable copy for release preflight and inspect row counts, foreign keys and token/session scrubbing. Keep its recovery lock in place. Establish a new, current-schema baseline after the authorized production upgrade; older snapshots cannot claim complete privacy recovery coverage.

## Prepare private storage

Use an owner-controlled encrypted volume outside the checkout, cloud sync and CI artifacts. Restrict the directory to the operator. backup-d1 creates its temporary directory with owner-only permissions (Windows ACL or Unix mode 0700), then removes the plaintext export on success or failure. An interrupted process may leave a private temporary directory. Inspect and remove it before releasing the encrypted volume. Disk encryption is required because deleting a file cannot guarantee physical erasure on SSDs.

Create a cryptographically random 32-byte key in that volume using Node crypto.randomBytes. Store a separate recovery copy in an owner-controlled offline key store. Never reuse BETTER_AUTH_SECRET. The scripts read the key file directly. Preserve it across device replacement and rotate keys only with a tested decrypt/re-encrypt procedure.

The source config must be a dedicated JSON file with one D1 binding, database_name side-a, and synthetic database_id 00000000-0000-4000-8000-000000000001. It must have no account_id or environment blocks. Point migrations_dir to this checkout's migrations. Its default Wrangler local state contains the synthetic source. The regression test creates the complete example.

## Capture and restore

From the repository root, with absolute private paths substituted, execute these scripts. Restore target must not exist.

~~~powershell
node scripts/backup-d1.mjs --config C:/private/source/wrangler.json --key C:/private/backup.key --output C:/private/snapshot.suni
node scripts/verify-backup.mjs --backup C:/private/snapshot.suni --key C:/private/backup.key
node scripts/restore-d1.mjs --backup C:/private/snapshot.suni --key C:/private/backup.key --target C:/private/restored-new
~~~

The manifest is inside the authenticated ciphertext. verify-backup decrypts into memory and verifies SQL, schema, table content and foreign keys. Its output contains aggregate counts and digests. backup-d1 performs one data-only export with all ordinary table names in one invocation, avoiding separately timed table exports. Freeze schema changes during capture. This local trial used a quiescent source. An authorized production rehearsal must pause all application and administrative writes throughout capture and record the maintenance boundary before claiming its recovery point.

restore-d1 creates migration-defined tables, temporarily removes triggers, inserts captured ordinary rows, revokes sessions and bearer tokens, clears personalization and advances consent generations. It rebuilds both FTS indexes from their source records and reinstalls the original triggers. Full ordinary-table count and content comparisons use the expected sanitized dataset. A verified.json marker is written only after verification. A partial target is never reused. Keep it offline and retry in a new directory.

## Release after disaster recovery

Run private/public API checks, fresh authentication, consent reset, search, exports and account deletion using disposable users. Old sessions must return 401. The automated recovery test covers these operations and verifies search removal after deletion.

Before serving any real recovered data, reconcile user deletions, unlinked credentials, blocks and unpublished content recorded after the snapshot. If that evidence is unavailable, keep the recovered service private. A pre-deletion snapshot can contain a deleted account even though current sessions and consent have been invalidated. Worker rollback alone does not perform reconciliation.

Keep encrypted snapshots outside Cloudflare's failure domain with the key held separately. Rotate manual snapshots after seven days under the published operations policy, including copied snapshots. Delete temporary recovery databases and plaintext after the drill. Incident holds require an explicit custodian and expiry.

RPO is the time since the latest verified independent snapshot. The local synthetic drill measured approximately 67 seconds for preparation, backup, verification and two restore paths. Production recovery time depends on data volume and the reconciliation work. D1 Time Travel remains an additional recovery mechanism.

The complete reproducible local drill is `node --test tests/recovery.test.mjs`. It tests tamper rejection, a wrong key, an incompatible schema, occupied/partial target refusal and recovery after suspected credential compromise. Restricted operation logs stay beside the dedicated source/target configuration and can contain query results. Include them in private storage and cleanup.
