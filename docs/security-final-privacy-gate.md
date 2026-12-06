# Final privacy and recovery gate

## Authorized release preparation — December 6, 2026

The owner authorized pushing and deployment. The Sentinel branch was pushed and combined release PR #8 opened. Read-only production checks confirmed Worker `suni`, database `side-a` (`ef1a1e2b-8007-4ad0-8549-55ca0bf49dd5`), and pending additive migrations 0013 and 0014. The existing Worker version is `503ffbcb-aabd-4e25-a8f8-1be5a73a8274`. No production migration, capture, secret change, schedule activation or deployment has occurred during this release preparation.

Pre-migration backup compatibility now supports an explicitly selected, authenticated migration prefix. The synthetic schema-0012 capture, encrypted verification, isolated restore, token scrubbing and migration to the candidate schema passed. Older snapshots have no journal anchor and remain ineligible for automatic traffic approval. See [recovery procedure](security-recovery.md).

The final release rerun passed 55 tests with zero failures or skips in 163.1 seconds. Typecheck, lint, production build and Wrangler dry-run passed. The new drill needed a longer timeout under concurrent load; an interrupted earlier run also left generated nested Wrangler bundles, which are now correctly excluded from lint. No application source checks were suppressed. GitHub CI passed for the preceding four Sentinel commits.

The deployment gate is pending verification of an owner-controlled encrypted storage location and the resulting production capture/restore rehearsal. Windows denied the programmatic BitLocker query. A later read-only inspection of Windows Settings confirmed Device encryption is On, with "Encryption is in progress" still displayed. Wait for completion before production capture. Existing key custody, journal collection and hosted acceptance requirements below remain applicable. Keep the current production release until these prerequisites are satisfied.

**Status — local implementation complete; production recovery remains conditional on independent coverage.** The owner confirmed that only their laptop is available. No always-on independent machine or approved external storage service exists in the supplied environment. Laptop collection cannot guarantee zero loss of unreplicated privacy events. No production operation or scheduled task activation was performed.

## Collection and acknowledgements

Migration 0014 adds a stream epoch and monotonically sequenced outbox. SQLite triggers write identifiers in the same transaction as privacy mutations. Rollback removes both mutation and event. There are no account foreign keys on tombstones, so deletion cannot remove its evidence. Recorded fields are sequence, action, internal owner/resource IDs, optional block state and time. No notes, titles, descriptions, emails, OAuth tokens or imported activity are copied into events.

The triggers cover account and credential deletion, entry deletion (including imported entries), private note/moment changes, recommendation reset/deletion, profile/entry/post publication withdrawals and both block directions. Editing authored entry fields discards the corresponding older entry during recovery. Edited profile text is cleared and unpublished; withdrawn or edited postcards are removed. This intentionally sacrifices stale records instead of reconstructing information the owner removed. Moment projection replacement can produce redundant entry tombstones; reconciliation is idempotent for these deletes.

A successful normal privacy API response acknowledges the primary D1 transaction. It does not acknowledge independent replication. The independently acknowledged prefix is the sequence persisted by collect-privacy.mjs after AES-GCM encryption, file flush, atomic replacement and authenticated reread. A crash before receipt completion causes retry from the last readable prefix. Sequence gaps, stream changes, rollback and reordered batches stop collection. The collector uses a process lock and retries on its next invocation. Duplicate delivery resumes from the persisted sequence. File system or power failure can still destroy the independent device; encrypted offline copies and tested disk recovery remain necessary.

The authenticated read-only /api/ops/privacy-journal endpoint returns at most 250 events per batch and a transactional head watermark. A separate random token enables it. Without a configured token it returns 404. It remains accessible while RECOVERY_LOCKED=true, while ordinary data routes return 503. The collector makes at most 100 requests per invocation and stores only encrypted replica files. Repeated exports never alter the primary outbox.

A terminal checkpoint requires the source to remain locked, all old Worker versions and in-flight mutations to drain, and administrative writes to stop. The collector must reach the exact head after that barrier. Freeze verification is an operator action. A historical sealed checkpoint from a previous maintenance interval is insufficient for a later incident. Automatic reconciliation requires a matching snapshot epoch, continuous sequences and a sealed checkpoint covering the explicitly supplied incident cutoff. Manual completeness assertions are rejected by reconcile-d1.mjs.

If D1 is lost while the laptop is offline, the known prefix cannot prove the absent tail. Even a primary-acknowledged deletion can be in that tail. Keep the recovered application locked. Retain live privacy controls during collector outages. No architecture here claims that asynchronous delivery makes those acknowledgements independently durable.

## Retention and capacity

Outbox rows and replica history are retained in this version. There is no automatic pruning that could destroy evidence required by an older snapshot. Monitor D1 storage, replica size, collector errors and replication lag. The collector rewrites its encrypted accumulated history; its current implementation is intended for this small service and requires a capacity review before large volumes.

Retain evidence for every unexpired backup in every location. With seven-day snapshots, plan at least fourteen days of independent records, extending for offline copies and incident holds. A future compaction must use a verified new baseline and retain all tombstones needed by older snapshots. Until such a procedure is tested, do not manually delete sequence prefixes. These minimal internal IDs remain sensitive and need encrypted storage. No deleted private text is retained as evidence.

After an authorized recovery, establish a new stream epoch, new independent replica and fresh verified baseline before reopening writes. Preserve the old stream and snapshots for the approved retention period. Reusing the old epoch against a rolled-back head is rejected.

## Owner-operated acceptance runbook

1. Verify GitHub, Cloudflare and OAuth administrator MFA, membership and offline recovery codes. Review least-privilege tokens and separate deployment credentials from the journal-read token.
2. Use the existing generate-backup-key.mjs procedure on an owner-only encrypted volume outside the checkout. Keep separate offline encrypted recovery copies of backup and journal keys. Test recovery on a trusted second device. Generate a separate random 32-byte journal API token locally, save it in a restricted file and supply it as PRIVACY_JOURNAL_TOKEN only during an explicitly approved release. Never paste it into chat or source control.
3. Review migration 0014, target account/database and schema. Approve deployment and secret configuration separately. Before any live mutation test, capture the independently encrypted backup using the expiring production authorization described in security-production-readiness.md. Verify the saved backup immediately.
4. Create an external collector configuration with origin (the exact HTTPS origin), key (the reconciliation-key file), token (the separate token file), and replica (an encrypted output file on the private volume). Use a dedicated directory with owner-only ACLs. Run node scripts/collect-privacy.mjs --config C:/private/privacy-collector.json after explicit approval. The process uses the configured token solely for the same-origin read endpoint.
5. To collect periodically on the laptop, prepare a disabled Windows task invoking that command every minute, with overlapping runs disabled. Approve task installation/activation separately. Confirm the private volume is mounted, the laptop is awake and online, and encrypted receipts advance. After an interrupted process, verify no collector is running before removing its stale .lock file. A lost or corrupt replica must be investigated and rebuilt from an intact full outbox; do not discard its history.
6. For a recovery checkpoint, obtain approval to lock the source, verify deployment propagation and drain writes, then collect through the final head. Record the incident cutoff and keep the source locked. Copy the encrypted replica independently of Cloudflare and separately from the working laptop when available.
7. Restore the chosen backup into a new disposable local target. It remains RECOVERY_LOCKED=true. Run prepare-automatic-reconciliation.mjs with --backup, --backup-key, --replica, --journal-key, --output and --cutoff. This produces the existing encrypted reconciliation format from automatically collected events. Run reconcile-d1.mjs against the local target with that journal and the same cutoff. If epoch, sequence or terminal coverage fails, keep it locked.
8. Verify deleted accounts and entries, removed text, imports, unlinked credentials, consent, publication gates and blocks. Historical sessions must fail. Check foreign keys, search, exports and account deletion. Review the local verification markers; they never authorize traffic.
9. Verify hosted CSP, HSTS without preload, Permissions-Policy, frame/referrer/nosniff headers and private no-store responses. Use disposable authorized identities for real OAuth, returning login, playback and social smoke tests.
10. Record a compatible prior Worker and migration state. Roll back code only with explicit approval and retain user data. Keep Resonance paused when rolling back generation-aware code. Approve traffic only after reconciliation and operational acceptance. If complete coverage is unavailable, recovery stays offline.

## Feasibility and pending actions

Example external collector configuration, containing paths only:

~~~json
{
  "origin": "https://suni.ngo-social-studio.workers.dev",
  "key": "C:/private/suni/keys/reconciliation.key",
  "token": "C:/private/suni/keys/journal-token.txt",
  "replica": "C:/private/suni/replicas/privacy.suni"
}
~~~

Create the replicas directory with the same owner-only ACL as the key directory. Generate the separate token on the owner's machine, with no console output:

~~~powershell
node -e "require('node:fs').writeFileSync('C:/private/suni/keys/journal-token.txt',require('node:crypto').randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})"
~~~

During the approved deployment, supply this token through Wrangler's secret input facility as PRIVACY_JOURNAL_TOKEN. The collector's Windows task action is the installed node.exe path, with arguments scripts/collect-privacy.mjs --config C:/private/privacy-collector.json and Start in set to the verified checkout. Set a one-minute repeating trigger, do not start a second instance, and leave the task disabled until activation is explicitly approved. Check its latest result and encrypted receipt sequence after each outage.

The local laptop and existing D1/Workers can run this design without a new paid service. The laptop is outside Cloudflare's failure domain but is not continuously available or protected from its own device failure. Independent online storage, off-device replica custody, production token setup, migration/deployment, schedule activation and a real controlled freeze/capture rehearsal remain unverified operator actions.

No public repository, email, analytics service or AI provider is used as journal storage. No new cloud infrastructure was provisioned. Production readiness is withheld because current infrastructure cannot guarantee receipt of every primary-acknowledged privacy mutation before a primary database loss.

## Verification

Focused tests verify transactional rollback, identifier-only payloads, stale-text removal, concurrent D1 mutations, unavailable independent storage, duplicate retry, out-of-order/missing sequences, wrong keys and incomplete disaster coverage. The final existing regression suite includes automated capture of synthetic post-snapshot deletions and consent/publication withdrawals followed by disposable D1 reconciliation.

The full suite passed 54 tests, with zero failed or skipped, in 124.0 seconds. Typecheck, ESLint and production build passed. Wrangler dry-run passed. Existing Vite HMR-port and Wrangler multi-environment warnings were nonfatal. The additional locked-source checkpoint assertion was checked in a focused rerun. The synthetic caption-edit probe now reads 9 rows and writes 5, compared with the preceding 7 reads and 3 writes. Cascades and moment edits can emit several minimal tombstones, so monitor quota headroom and retained outbox size.

An initial typecheck caught an untyped D1 batch result, which was corrected before the successful full run. All operational results above came from synthetic local data.

