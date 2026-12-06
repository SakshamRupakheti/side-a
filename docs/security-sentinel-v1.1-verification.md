# Sentinel V1.1 verification

Recovery candidate on security/suni-sentinel-v1, based on e7734a1e2841. The independent encrypted recovery drill now succeeds on disposable D1. Production approval still requires owner key custody, deletion reconciliation and hosted acceptance.

## Recovery evidence

The source contains three synthetic accounts, authentication sessions and password hashes, public and private profiles, Unicode, entries and private writing, history evidence, moments, playback, personalization, published and unpublished posts, follows, bookmarks and blocks. One table-filtered D1 export captures every ordinary application table in one operation. Tables are derived from the exact checked migrations. Generated columns are recomputed by SQLite. All ordinary tables, including summaries, are covered by per-table sorted-content SHA-256 digests.

social_search contains title/creator/show/kind projected from social_public with social_listing rowids. social_names contains published profile usernames/display names with profile rowids. Their shadow tables hold indexing machinery. Neither FTS index holds unique user records. Recovery recreates both from their ordinary sources and reinstalls all migration-defined triggers after loading the rows.

The encrypted envelope uses Node's AES-256-GCM implementation, a fresh random 96-bit nonce and an independent 32-byte key. The authenticated payload includes schema hash, migration names, creation time, SQL digest and table counts/digests. Corruption, wrong keys, incompatible envelope versions and incompatible schema hashes fail before a target is created.

The restored database is checked against expected sanitized content for every ordinary table, followed by a foreign-key check. Only then is verified.json written. Existing targets, including partial targets, are refused. Keep interrupted targets offline and restart into a new directory. The scripts accept only synthetic local configuration and a newly created local restore directory. No production identifier is accepted as a restore target.

Sessions, temporary authentication state and provider bearer tokens are erased on recovery. Provider account associations survive so the legitimate owner can sign in again. All taste profiles are erased and consent generations advance. A recovery from an older snapshot also requires reconciliation of account deletions, credential unlinking, blocks and publication withdrawals before reopening access. The tool cannot discover changes newer than its snapshot.

## Privacy and headers

The paused recommendation API supplies the current consent generation without reconciling or updating the profile. Signed-in Discover retains a privacy section with reset and export. PUT remains paused, DELETE remains available and stale reset generations fail. The existing generation guard protects reset against in-flight writes.

The V1 header implementation already covers static documents, Worker responses and errors. This phase retains HSTS without preload, restricted Permissions-Policy, CSP, clickjacking protection, referrer policy and sensitive no-store controls. Hosted acceptance must check documents, private responses, postcards and errors after an authorized deployment.

## Checks and scope

The focused recovery drill passed, including encrypted export and verification, CLI D1 restore and full table comparison, a second Worker-backed D1 restore, public search, private-entry denial, fresh authentication, historical-session rejection, paused reset, account deletion, search removal and foreign keys. Initial focused run took 67 seconds including fixture preparation, CLI processes and both restores. This is local wall time. Production RTO requires rehearsal at actual database size. Achievable RPO is the age of the newest independently stored verified snapshot plus any unreconciled writes. No backup schedule is installed.

Final npm run check passed typecheck, lint, production build and all 48 tests (47 existing plus recovery). Zero tests failed or were skipped. Total test wall time was 104.5 seconds. Wrangler dry-run passed. Edge passed paused reset/export and the existing two-account shared-device smoke. Vite emitted its existing HMR port warning; Wrangler warned that multiple configured environments exist. Both completed successfully. The final operation-log confinement change also passed focused ESLint.

Production capture and hosted headers remain owner acceptance requirements. The provided scripts deliberately support local sources and local targets only. Backup key custody, encrypted-volume configuration and post-snapshot deletion reconciliation require an operator rehearsal before authorizing production recovery.

## Owner checklist

- Saksham verifies MFA and offline recovery codes for GitHub, Cloudflare and OAuth project administrators.
- Review administrator membership and scope Cloudflare tokens to the required account, Worker and D1 operations.
- Store the backup key separately from snapshots, with a second recoverable offline copy. Test access after device loss.
- Use a private encrypted volume with owner-only access, outside the checkout, shared folders and CI artifacts.
- Store encrypted snapshots independently of Cloudflare. Rotate snapshots after seven days unless an incident hold has a documented custodian and expiry.
- Verify development/production bindings, hosted security headers and real OAuth on disposable accounts at cutover.
- Reconcile post-snapshot deletions and visibility withdrawals before any restored database serves traffic.

No additional dependency or recurring service was introduced. Follow [the tested local procedure](security-recovery.md) and [incident response](security-incident-response.md).
