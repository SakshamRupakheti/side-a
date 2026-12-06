# Operating suni. on Free

## Local setup

Use Node 24.14 or newer in the 24 series. Run these commands from the directory containing package.json. Wrangler's ordinary local state lives in .wrangler/state/v3/d1. Keep .dev.vars, OAuth client files, local state, session exports and SQL snapshots outside version control. Only dist/ is served as static content. public/_headers constrains frames, scripts, connections, fonts and image origins.

~~~powershell
npm.cmd ci
npm.cmd run setup:local
npm.cmd run db:local
npm.cmd run check
npm.cmd run worker:check
npm.cmd run dev
~~~

The local site uses http://127.0.0.1:8787. Local password auth requires HTTP loopback and LOCAL_PASSWORD_AUTH=true. The production auth origin must be the exact HTTPS origin. Session cookies are host-scoped, HttpOnly, SameSite=Lax and Secure on HTTPS. Sessions have a seven-day rolling lifetime. Account deletion requires a session created within ten minutes. Local and production clients use separate OAuth secrets and redirect registrations.

## API and database behavior

- POST /api/me/entries supports an optional UUID import_key. Identical retries by the owner return the original id. Reusing that key with changed validated data returns 409. An independent canonical duplicate also returns 409. PUT and DELETE require the current revision.
- The owner document stores the private description, publisher summary, reflection, duration and ordered moments. A missing legacy duration_origin means unknown. Positive seconds can carry manual or provider provenance. Manual input can correct duration before saving.
- Migration 0004 adds an ordered favorite_moment projection and a request fingerprint. Database triggers replace the projection atomically with the owner document. Failed edits roll back both. The public query sees only explicitly shared moments on shared entries under a published profile. Owner exports include private fields. Changing a username or unpublishing takes effect on the next request.
- Migration 0005 backfills separate owner/public totals and qualifying show counts. Entry writes update only the affected listener and scopes. Switching visibility, deleting and logging replays adjust totals. Historical completions remain completions. Source duration never counts as hours listened.
- GET /api/me/diary and GET /api/u/{username} return 25 entries and next_cursor. Send the returned value as a URL-encoded cursor. Ordering is updated_at and entry id descending. Page boundaries are deterministic for unchanged data. Refresh to see concurrent edits at the head. The optional bounded featured query on the owner route resolves shelf actions beyond the first page. Owner export currently materializes the complete diary. Test with representative archive sizes before opening large imports.
- Every /api/me/* route and directory lookup needs a real same-origin session. The public profile has a dedicated SQL projection. Authenticated responses are never shared-cacheable. Lookup inputs are size-bounded and upstreams have finite deadlines. Rich metadata credentials are optional. Unapproved publishers are saveable as manual links. DISABLE_LOOKUPS=true pauses discovery and metadata traffic.
- Public reads are limited to 60 per IP/minute per isolate. Signed-in metadata and search share 10 per listener/minute, with a directory ceiling of 18 per isolate/minute. Mutations allow 180 per listener/minute. Better Auth limits auth traffic separately. [Quota monitoring and limitations](cost-guardrails.md)

## Encrypted snapshots and recovery

Use the verified table-filtered encrypted recovery procedure in [security-recovery.md](security-recovery.md). The former full-database export fails with the social FTS5 tables. The local tools preserve all ordinary application tables in one export and rebuild search after restoration. Any production maintenance requires owner approval and reconciliation of changes newer than the snapshot.
