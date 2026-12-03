# Architecture

suni. serves a Vite-built React client and a same-origin Hono API from one Cloudflare Worker. Static files and SPA deep links use Workers Static Assets. API requests use a D1 binding. Better Auth uses Drizzle's SQLite adapter. Parameterized D1 batches handle multi-table diary writes atomically. See [service limits](services.md) and the [deployment runbook](deployment.md).

## Storage and ownership

| Table | Purpose and invariants |
| --- | --- |
| user, session, account, verification | Better Auth identity, sessions, provider associations and expiring verification state. Session and account rows cascade on user deletion. |
| profile | One profile per account. Unique lowercase username. Publication, statistics and badge switches default to private. |
| media | Canonical media identity, independent of URLs. |
| source | Provider plus external identifier is unique. Many sources may point to one canonical item. |
| entry | One listener and canonical item per row. Stores the listener's editable metadata, status, first completion, absolute replay count, rating, private note, public takeaway, visibility, revision and provenance. |
 
Migration 0004 projects ordered favorite moments from the private entry document inside the same statement. Public queries require profile, entry and individual moment consent. Migration 0005 maintains owner and public totals with counted show memberships. Archive pages use a 25-entry keyset cursor.

Titles and corrections belong to the listener. No editable shared catalog field can reveal another listener's input. Entries always reference a chosen source. Records without a publisher URL have a randomly generated manual source. A manual title alone cannot reliably identify an existing edition.

A finished podcast episode contributes once to episode milestones even if subsequently revisited. Audiobooks are supported and excluded from episode milestones. Shows explored are distinct normalized show names for podcasts started or finished. The show field is separate from the creator because a channel can publish multiple shows. Replays count additional full listens across both formats. Editing the absolute replay count avoids double increments on retry. Badges are calculated from surviving completed entries at 1, 5, 10, 50 and 100. Deleting an entry removes its contribution.

Only explicitly shared entries feed public aggregates and public history. The public response uses a dedicated projection with no private note, email or internal user ID. Authentication comes from the server session. Mutations scope records to its owner. Revision checks prevent stale edits. Account deletion cascades to diary data and prunes unused media and source rows. Responses with account or profile data disable caching.

## Provenance and future imports

A future importer can attach additional source links to a canonical item, submit a source kind and a stable per-owner import key, and repeat an import idempotently. The MVP only writes manual entries. Automatic cross-provider matching would need a user-confirmed reconciliation step. The system does not read provider histories or retrieve audio.

## Deployment shape

One workers.dev hostname serves the site and authentication callbacks. Local Wrangler uses a separate SQLite-backed D1 database. Production uses OAuth without an email delivery service. Email/password sign-up is available only in local development on loopback for end-to-end testing. Third-party timeouts allow manual metadata entry, and directory search can switch providers independently of saving an entry.


## Regional podcast discovery

The public Trending page reads the top 25 shows in the US, UK, India or Nepal from Apple's storefront RSS charts. The Worker validates the country before fetching a fixed URL. It requests an hour of upstream edge caching and shares results in each warm isolate for an hour. Provider failures have a 30-second cooldown. Reading charts requires no database access, scheduled jobs, API keys or paid calls. [Apple US feed](https://itunes.apple.com/us/rss/toppodcasts/limit=25/json)

Positions follow the order supplied by Apple, including when visitors narrow the list to a category. The time displayed comes from the feed. These are regional show charts. Spotify publishes its own charts and Podcast Index offers credentialed discovery, but neither is required by this feature. Show links use a storefront-independent Apple ID. Saving opens the existing Liner Notes composer with a private, saved-for-later draft. The existing unique owner/media constraint protects repeated saves of the chart link. Other providers' editions are separate records.

Discovery was verified with live feeds, the local Worker and isolated D1 in Edge at 375px and 1440px, including regional filtering, decoded covers, a private save, duplicate rejection and retry after a failed chart request. Unit tests cover source position preservation and cache behavior.

## Operational metrics

D1 persists authentication, profiles and diary records. Additional tables project favorite moments, collection sizes and show statistics. Social tables store postcards, follows, blocks, likes, bookmarks and reports. Search indexes, timeline and wall projections support public discovery. The cover-provider table coordinates metadata requests. Access to private entries follows the authenticated owner. Public queries apply visibility and sharing rules.

Workers request/error analytics and D1 row metrics measure infrastructure usage. They cannot measure unique readers or page views. The app ships without a browser analytics beacon. Cloudflare Web Analytics supports a free privacy-focused beacon with a per-site configuration. On workers.dev it can be installed manually after site setup with narrowly scoped CSP changes. It starts collecting after installation. Review tracking scope for private and user-specific routes first. [Analytics setup](https://developers.cloudflare.com/web-analytics/get-started/) · [Free-tier limits](cost-guardrails.md)
