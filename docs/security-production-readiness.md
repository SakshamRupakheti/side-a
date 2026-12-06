# Production security readiness — Sentinel V1.2

The [final privacy gate](security-final-privacy-gate.md) supersedes the manual event-ledger procedure below with transactional automatic collection. Operator infrastructure and complete independent recovery coverage remain release requirements.

**Release remains blocked on operator controls.** Local implementation adds guarded production capture, an inactive Windows schedule definition, and an independent encrypted reconciliation journal. No production capture, schedule installation, deployment or production mutation was performed in this phase.

## Production capture

backup-d1.mjs accepts --authorization only when a dedicated external JSON configuration matches the production account and side-a database. Authorization must identify the operator, action capture-production-read-only, issuedAt, expiresAt, account, database, schemaHash and schemaVerified true. It expires within seven days. The account is 9b7f1994b7c8b773698af29212d85c77 and database is ef1a1e2b-8007-4ad0-8549-55ca0bf49dd5. Use the schema hash printed by a locally verified backup manifest after reviewing the deployed schema. Never use an authorization file prepared by an untrusted party.

Config, authorization, key and destination directory must be outside the checkout. Config has one d1_databases entry with binding DB, database_name side-a and the verified production database_id, plus account_id. No environment blocks are accepted. The existing Wrangler credential store supplies authentication. Keep API tokens in that external credential store and out of task arguments.

The capture command below requires explicit operator approval of the actual target and time window.

~~~powershell
node scripts/backup-d1.mjs --config C:/private/source.json --key C:/private/keys/backup.key --output C:/private/snapshot.suni --authorization C:/private/capture-authorization.json
~~~

A single table-filtered export captures all ordinary application tables together. FTS tables are rebuilt during recovery. Schema changes must be frozen and the deployed schema verified against the checked migrations before authorizing capture. D1 export can temporarily block queries. Obtain approval for that operational impact. There is no series of independently timed per-table exports. Production snapshot consistency and runtime behavior still require the controlled production capture acceptance.

AES-256-GCM encryption runs locally. The complete encrypted payload is decrypted and verified both before writing and after rereading the saved file. Temporary plaintext resides in an owner-only directory on the operator's encrypted volume and is removed in finally cleanup. Retain independent encrypted copies outside Cloudflare. Restore tools always generate a synthetic local binding and reject occupied targets.

## Daily scheduling

scripts/prepare-backup-task.ps1 generates a disabled Task Scheduler XML with a daily 09:00 local trigger, StartWhenAvailable and IgnoreNew overlapping runs. Generation was tested without registering a task. scripts/daily-backup.ps1 reads a private settings JSON with checkout, node, vault, config, key and authorization paths. Each run chooses a timestamped destination and requires an unexpired capture authorization. Authorization renewal is deliberate. Failure stops the task without deleting snapshots.

An owner may prepare the definition using PowerShell parameters -SettingsPath and -OutputXml. Installation and enabling require separate approval. Use an owner account with access to the encrypted volume and the existing Wrangler credentials. Inspect Last Run Result, the newest verified snapshot and failure logs daily.

This schedule requires the laptop, network and encrypted volume to be available. StartWhenAvailable can catch up after downtime. It provides no laptop-independent execution. An existing owner-managed always-on machine could host the same process after separate setup and approval. No cloud scheduler or paid service is provisioned.

## Independent reconciliation

Restore writes verified.json with trafficAllowed false and requiresReconciliation true and generates RECOVERY_LOCKED=true in the local configuration. The Worker returns 503 for all its API and postcard routes under this lock. Reconciliation requires the lock and leaves it enabled. Static assets may render, while data access remains blocked. An operator must retain the lock in any recovery hosting configuration until reconciliation and acceptance succeed. A separately held journal covers every privacy change from at least the snapshot timestamp through the agreed traffic-freeze cutoff. Capture records the export start time so the coverage window includes changes while the snapshot is being produced.

The journal contains version 1, database ID, from and through UTC timestamps, operator, complete true and ordered events. Each event includes action, at and the minimum internal owner/resource IDs. Supported actions are delete-account, unlink (internal account row ID), withdraw-consent, reset-resonance, unpublish-profile, unpublish-entry, unpublish-post and block (target ID and final active state). Names, email, notes, history and arbitrary fields are rejected. Identifier fields remain sensitive and the journal is encrypted with a separate key and distinct authenticated context.

The operator maintains the event ledger outside D1 and separately from snapshot storage. Seal each complete coverage interval using scripts/seal-reconciliation.mjs --input, --key and --output. Use an owner-only encrypted volume for the input, restrict access, then remove the temporary input. Missing coverage, unknown versions, invalid ordering, wrong keys and tampered ciphertext fail before mutation.

~~~powershell
node scripts/reconcile-d1.mjs --target C:/private/restored-new --journal C:/private/reconciliation.suni --key C:/private/keys/reconciliation.key --cutoff 2026-12-06T12:00:00.000Z
~~~

The target must be a verified local recovery database. Reconciliation applies deletes and privacy changes through the existing triggers, clears sessions/provider bearer tokens and resets all taste profiles again. Foreign keys must pass before reconciled.json is written. Its trafficAllowed stays false. Operator acceptance and separate traffic approval are required. An interrupted operation has no acceptance marker and remains offline.

**Operational blocker.** The app does not yet durably stream privacy events to an independent store. The journal currently relies on a complete operator-maintained change ledger and coverage attestation. Cryptography detects journal tampering, but cannot prove that omitted events never happened. Approve and rehearse an independent collection process before treating production recovery as safe. If coverage is uncertain after database loss, keep the restored service offline. Do not reconstruct missing deletion decisions from the old snapshot.

Retain events until every snapshot predating the event, including remote/offline copies, has expired or been destroyed, plus the reconciliation window. With seven-day snapshots, keep a minimum fourteen-day journal window and extend it for retained backups or explicit incident holds. Only prune after inventory confirms obsolete snapshots are gone. Delete journal and key copies under the same process. Never retain deleted private content as reconciliation evidence.

## Key custody

1. On an owner-controlled encrypted volume outside the checkout, execute node scripts/generate-backup-key.mjs --directory C:/private/new-key-directory. It creates independent 32-byte keys from the operating system CSPRNG, restricts directory permissions and never outputs key bytes. Use a new nonexistent directory.
2. Keep working keys on that encrypted volume. Make a separately encrypted offline recovery copy on a second device or owner-controlled password manager. Store its recovery credentials separately. Verify that the owner can unlock it without this laptop.
3. Rehearse device loss using the recovery copy on a trusted machine. Decrypt and verify a synthetic backup and journal, then restore into a fresh disposable target. Record success and key version without recording secret bytes.
4. Rotate by generating new independent keys for future captures and journals. Retain old keys until every backup/journal encrypted with them expires. Record the key version in the external private inventory. Never overwrite the only key capable of opening existing snapshots.
5. Expire manual snapshots after seven days unless a documented hold applies. Inventory all copies. Destroy obsolete snapshots before deleting their keys. SSD plaintext deletion cannot guarantee physical erasure, so use encrypted storage throughout.

## Controlled rollout acceptance

- Verify GitHub, Cloudflare and OAuth administrator MFA, offline recovery codes and current membership.
- Review least-privilege API tokens for the named account and D1 export operation. Restrict Worker deployment credentials separately.
- Compare production account, Worker version, database ID, migration ledger and schema with the reviewed candidate. Keep local bindings isolated.
- Obtain approval for one production capture, independently store the encrypted result, restore it offline, and reconcile changes through the maintenance cutoff. Record evidence without exposing contents.
- Verify real OAuth with disposable authorized accounts, secure host-only cookies, fresh login, revocation and return navigation.
- Check HTTPS documents, API, postcard and error headers for CSP, HSTS without preload, Permissions-Policy, no-store where private, nosniff, frame protection and referrer policy.
- Exercise playback, private/public diary boundaries, social posting, blocking, unpublishing, export, paused reset and account deletion.
- Record previous and candidate Worker versions and compatible migrations. Prefer a forward correction. During rollback to code without consent generations, pause Resonance. Keep restored data offline until deletion reconciliation passes and revoke historical sessions.
- Approve traffic only after all mandatory checks. A local reconciled marker grants no deployment permission.

## Verification and cost

Final npm run check passed typecheck, ESLint, production build and all 51 tests, with zero failures or skips. This preserves the 48 previous tests and adds authorization, journal and recovery-lock coverage. The complete suite took 140.4 seconds. The recovery and reconciliation drill took 122.4 seconds and verified that an older snapshot no longer contained the synthetically deleted account, retained no taste profile, and exposed no withdrawn postcard after reconciliation. Fresh authentication, private/public boundaries, search and deletion checks also passed.

Wrangler dry-run passed. Disabled Windows task XML generation and its Enabled=false value were verified without installing a task. Focused ESLint passed for the key utility and final capture timestamp change. Existing HMR-port and multi-environment Wrangler warnings remained nonfatal. An initial run hit a disconnected idle source fixture after synchronous CLI operations; the fixture now takes its identifier from the already captured synthetic snapshot, and the final full run passed.

No production capture, production credentials, actual user histories, remote restoration or schedule execution were used to obtain these results. The required pending actions are independent privacy-event collection and custody, production schema/capture acceptance, owner MFA/roles/key recovery checks, and hosted rollout acceptance. Local tests do not establish those controls.

Existing infrastructure is sufficient for the prepared laptop schedule. Added recurring service cost is zero. Actual production export frequency, D1 quotas, storage headroom and laptop availability remain operator acceptance checks. No paid service is enabled.

