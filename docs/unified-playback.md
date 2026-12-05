# Unified playback

Local milestone on `feature/suni-universal-playback`, based on `666cc5b`. Open **Explore → From the publisher** for recent episodes, or choose **Listen** on the existing On Being shelf card. Listening works signed out. Signing in adds private progress sync, export, and diary editing.

## What plays

| Public fixture | Local verification |
|---|---|
| Figuring Out with Raj Shamani | Edge advanced through the start of a 9,039-second public RSS recording served through Anchor. |
| The Ranveer Show | Edge played a 580-second publisher video-blog audio edition through Chartable and Simplecast. This verifies that recording only. |
| Sushant Pradhan Podcast | Edge played a 10,940-second episode from Podbean. |
| ON AIR with Sanjay Silwal Gupta | Edge played a 5,653-second episode from Megaphone. |
| Lex Fridman Podcast #506 | Edge played the 13,681-second Blubrry enclosure. The Worker independently matched Apple episode ID `1000805143809` and Spotify episode ID `7Cc2IgwpnRm2OS32OWIPqX` to this recording. |
| On Being, “The Intelligence of Plants” | Edge played the original publisher’s linked Simplecast recording, measured 2,972.32 seconds, stayed on the same audio element through internal navigation, and saved a private Liner Note at 00:00:31. |

These were brief real streaming checks in Windows Edge on December 4, 2026. Feed contents, ad insertion, geographic availability, duration and CDN redirects can change. Testing used public episodes and synthetic local accounts.

## Playback and data

- `shared/playback.ts` identifies sources, normalizes multilingual text, validates local storage and unions played intervals. The saved source URL and the selected publisher URL are distinct. Loading a collection makes no per-entry resolution requests.
- `server/playback.ts` serves a small vetted catalog and accepts Apple show IDs through a fixed directory endpoint. An Apple show opens an episode picker. An Apple episode requires a unique matching publisher GUID for automatic selection. An exact normalized title within the verified show can suggest candidates for listener confirmation. Duplicate canonical matches never autoplay. Clips, translations and similarly titled episodes keep their own identifiers.
- The Spotify adapter uses an episode URL explicitly labeled by Lex's publisher. YouTube can match an explicit full-episode reference in a vetted publisher feed, or show a visible privacy-enhanced iframe with official controls. A listener can also choose a publisher recording. Unverified episode editions, geographically restricted playback and unsupported enclosures retain an external source action. General archive-wide matching and publisher identity verification for arbitrary feeds remain outside this milestone.
- `src/playback-engine.ts` owns one audio element, handles stale resolutions and rejected play promises, saves a queue of up to 32 tracks and uses Media Session controls where available. Browser-reported played ranges distinguish a seek from actual coverage. The engine retains up to 64 intervals per recording. A native end event plus at least 90% observed coverage makes “Finished” available in the save flow. Existing diary milestones update through that explicit save. The YouTube iframe has no progress or achievement integration.
- `src/Playback.tsx` and `src/playback.css` provide the bottom player, expanded transport, queue, Continue Listening and publisher picker. Collection, deck, record, shelf, public postcard and Trending actions use the same player. The drawer uses the existing native dialog. The carousel motion implementation is unchanged. Internal application links retain the player. Full document reloads, static privacy pages and OAuth redirects stop audio. Local progress supports resume after returning.
- `src/main.tsx` and `src/EntryComposer.tsx` open the existing editor with the private timestamped moment prefilled. Sharing is a separate user decision. Direct Simplecast download links with stable paths can carry a media time fragment. Fragment support depends on the destination browser.
- `migrations/0011_playback_progress.sql` adds one owner-scoped table and recent-activity index. `server/playback-progress.ts` merges concurrent listened ranges with optimistic concurrency. Only the authenticated private API can read and write progress. The server checks a session-bound account scope on writes. Recent reads are limited to 32. Full export includes saved progress and deleting the account cascades to its rows. Existing diary records and sources require no backfill. A code rollback can leave the additive table in place.

## Provider and infrastructure boundaries

The Worker fetches directory JSON and publisher RSS. The browser requests media from the publisher and follows CDN redirects within the media CSP. The Worker never follows a server-side redirect or accepts an arbitrary fetch destination. Feed discovery accepts fixed HTTPS origins and curated path shapes on managed hosts. Feed input is bounded to 256 KiB, 512 chunks, 24 complete items, 48 levels of nesting and a 6.5-second timeout. Directory requests are limited to 256 KiB and 4.5 seconds. DTDs and entity declarations are rejected. Feed text is rendered with React text nodes. Blocked feeds/items, unknown audio MIME types and unapproved enclosure hosts yield no playable result.

A per-isolate cache holds up to 24 public feed results for 15 minutes. In-flight requests for the same feed are shared, with at most four simultaneous feed fetches per isolate. Resolution is rate-limited by IP and upstream service. `DISABLE_LOOKUPS=true` pauses new lookups. Multiple isolates can collectively exceed a single isolate's rate limits. No D1 lookup cache, audio storage, audio proxy, new API credential or paid job is required.

Apple lookup identifies the publisher and episode. New playback artwork comes from the publisher or existing local artwork. Apple promotional previews and Spotify stream URLs are excluded. Spotify developer terms are a separate constraint from a publisher's decision to distribute an episode through RSS. Directory inclusion alone does not establish rights to redistribute media. Check publisher restrictions before expanding the vetted integrations. [Apple directory](https://performance-partners.apple.com/search-api) · [Apple RSS requirements](https://podcasters.apple.com/support/823-podcast-requirements) · [Spotify policy](https://developer.spotify.com/policy) · [Spotify widget terms](https://developer.spotify.com/documentation/embeds/terms)

The visible YouTube iframe keeps official controls and a minimum 200 × 200 area. Closing the drawer, switching to the queue, scrolling the frame substantially out of view or hiding the document removes it. Browser restrictions, publisher embed settings and referrer requirements can prevent playback. The original YouTube link remains available. Podcast Index stays optional for the existing directory search. Playback itself requires no Podcast Index keys. [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies) · [YouTube embed reference](https://developers.google.com/youtube/iframe_api_reference) · [Podcast Index API](https://podcastindex-org.github.io/docs-api/)

## Free-tier budget

Planning example per signed-in daily listener: one application start, two resolutions and 16 progress syncs over about 30 minutes. Local snapshots happen at most about every 10 seconds during steady playback. Remote checkpoints run approximately every two minutes, with earlier writes on meaningful events. Different pausing and switching patterns change the totals. Model 32 recent rows read on start, two progress-row reads per sync, and two rows written per changed sync including the updated-time index.

| Daily listeners | Additional Worker requests/day | Playback D1 rows read/day | Playback D1 rows written/day |
|---:|---:|---:|---:|
| 100 | 1,900 | 6,400 | 3,200 |
| 1,000 | 19,000 | 64,000 | 32,000 |
| 10,000 | 190,000 | 640,000 | 320,000 |

The figures exclude existing diary and social traffic, auth lookups, retries and export. They are estimates, not hosted measurements. Under these assumptions D1's 100,000 daily write allowance runs out at roughly 3,125 listeners even before baseline traffic. Workers Free allows 100,000 requests/day and 10 ms CPU per invocation. Ten thousand signed-in daily listeners exceed both the modeled request and write budgets. Local development added $0 in infrastructure. Before a public rollout measure cold RSS parse CPU, actual D1 row metrics and database growth. A longer sync interval or local-only operation at high usage is preferable to enabling billing. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

## Verification on the feature branch

The baseline suite passed 38 tests. The finished branch passed 43, plus typecheck, ESLint, Vite production build and the Wrangler dry run. The final Edge run restored the queue and resumed at 31.80 seconds, displayed 24 Lex episodes, played an existing diary record, removed the visible YouTube iframe on dismissal and ignored a delayed superseded provider response. Screenshots were reviewed at 375 and 1440 pixels. YouTube service-side video delivery and physical iOS lock-screen behavior were outside this run.

## Reproduce locally

Use the repository's Node 24 version and run from its root. Use the current checkout's local secrets or create local-only settings with the setup script. The commands below use a separate local D1 directory.

```sh
npm ci
npm run setup:local
npm run check
npm run worker:check
npx wrangler d1 migrations apply side-a --local --persist-to .wrangler/playback-lab
npx wrangler dev --ip 127.0.0.1 --port 8792 --persist-to .wrangler/playback-lab --var BETTER_AUTH_URL:http://127.0.0.1:8792 --var LOCAL_PASSWORD_AUTH:true
```

Open [local Explore](http://127.0.0.1:8792/discover). Select a publisher episode, play it, navigate to Trending, expand the player and capture a moment. Refresh and reopen Continue Listening. On another account the first account's private queue and history should be absent.

For the opt-in real-browser smoke, run `node scripts/check-playback-browser.mjs` in a second terminal with the Worker running. The script uses an existing Playwright Core installation and Edge. Set `PLAYWRIGHT_CORE` to an absolute module path and `PLAYBACK_BROWSER` to an installed Chromium channel when needed. It only targets loopback and creates a disposable local account. Screenshots default to `.wrangler/playback-review/`. Unit fixtures cover controlled timeouts, rejected play promises, late responses, queue advance and seeks. The Worker integration suite verifies cross-account rejection, export and idempotent resume writes.

## Next milestone

Prioritize publisher-approved back-catalog coverage. A listener could confirm an older edition once and return to it from any explicitly linked source. A second useful experiment is a private “Return to this thought” action that reopens a native recording at a saved Liner Note. Validate real iOS Safari backgrounding, lock-screen controls, and provider-disabled embeds before expanding the rollout.
