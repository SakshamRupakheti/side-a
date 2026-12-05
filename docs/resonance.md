# Resonance V1

Open **Explore → Choose interests** on the local feature branch. Guests and listeners who skip see a diverse publisher selection. Enabling personalization uses the selected topics, languages, shows, duration and eligible first-party activity. **Edit interests → Turn off and reset** deletes the recommendation profile. An account export includes it, and account deletion cascades to it.

## Catalog and permissions

The versioned snapshot contains 110 real episodes from five shows. NASA's own WordPress podcast API supplied 100 episode records. Hacker Public Radio's publisher feed supplied ten. The local snapshot script keeps episode facts, derives topic tags from publisher titles/descriptions, and discards descriptions, email addresses and transcripts. Publisher source links accompany every episode. NASA and the named shows/hosts are the sources. HPR-derived metadata and topic adaptations retain CC BY-SA 4.0 attribution. No endorsement is implied. [NASA podcast archive](https://www.nasa.gov/podcasts/) · [NASA usage guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/) · [HPR attribution and license](https://hackerpublicradio.org/about.html) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

97 candidates have an exact NASA-hosted MP3 and use the existing playback engine. The other 13 link to their publisher. All 110 native audio URLs or external pages returned success in a bounded availability check on December 4, 2026. This is a snapshot. Run `node scripts/snapshot-resonance.mjs` to refresh from both publishers and review the diff before shipping. Trending and general directory searches remain separate because their metadata has different usage permissions.

Personalization uses exact catalog URLs and controlled content features. It never tokenizes a user's notes, raw history, account identity or provider-supplied titles. Spotify/YouTube exports and cross-provider playback mappings are excluded. After a third-party import, users can opt into explicit interests. The separate suni. export import checks the account and native source on-device, previews eligible evidence and submits only catalog IDs, level and date after confirmation. [Spotify developer policy](https://developer.spotify.com/policy) · [Spotify terms](https://developer.spotify.com/terms) · [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies)

## Ranking and persistence

The browser ranks a maximum of 200 eligible episodes. Sparse, IDF-weighted cosine similarity contributes 40%, creator/show affinity 25%, language and duration fit 15%, eligible popularity 10% and novelty 10%. Missing components are removed and the remaining weights normalized. Real popularity data is unavailable in this snapshot. Publisher dates and stable IDs break ties. A small playable preference and show/creator repetition penalties rerank the results, with a stronger diversity preference in slot five. The show links come from the selected episodes. A typed similarity hook leaves room for a later item-item model.

The private D1 row stores preferences, deduplicated per-item evidence and two sparse vectors. Signals update the vectors by delta with 90- and 365-day half-lives. The heuristic levels are +5 for positive feedback, −5 for dismissal, +2 for a save or meaningful native listen, +4 for substantial completion and at most +1 for a diary replay. Playback uses unioned played intervals. A restored session overlapping native progress contributes at most once. Skips and interruptions have no negative weight. Dismissed and finished episodes are excluded. Only the existing playback sync can create an automatic playback signal. Indexed collection reconciliation happens on opt-in and after a diary change.

A normal signed-in Discover visit adds one authenticated Worker request and one indexed D1 profile lookup. A feedback action usually adds one Worker request, one profile lookup and one profile write, plus a possible retry on concurrent changes. Initial opt-in and collection reconciliation do up to one bounded catalog pass of indexed joins. Native signal transitions reuse playback sync. Recommendation requests make zero external API calls. For example, 1,000 signed-in listeners opening Discover once and giving two reactions adds about 3,000 requests, 3,000 profile reads and 2,000 profile writes per day before auth, opt-in, listening and diary activity. These are projections. No hosted CPU or production D1 measurements were taken. Set `DISABLE_RESONANCE=true` to hide recommendations and pause personal updates. The private deletion endpoint remains available.

## Verification

`npm run check` covers TypeScript, lint, production build and tests. `npm run worker:check` verifies the dry-run bundle. The integrated Worker/D1 tests exercise opt-in, account isolation, normalized import, native progress, export and reset. Ranking fixtures cover empty and cold catalogs, Unicode, exclusions, recency, preference changes, overlapping evidence and a synthetic chronological holdout.

The local Edge smoke passed guest discovery, onboarding, positive and negative feedback, reload persistence, saving a recommended episode, a 375-pixel layout and private reset/export. Edge also advanced a recommended NASA audio stream directly from www.nasa.gov. SQLite's query plan starts with the bounded catalog and uses exact source and owner/media indexes for collection reconciliation.

Three synthetic listeners had one earlier training event and one held-out future target each. The popularity baseline used fixed synthetic prior counts. In the full suite, Recall@10 / NDCG@10 were 1.000 / 0.877 for Resonance and 0.667 / 0.462 for the baseline. Both returned four distinct creators per ten items. One local cold ranking of the 110-item production-format catalog took 2.55 ms. These small synthetic results are a regression check. Real recommendation quality needs consented chronological evaluation.

To run with a separate local database, use the project's Node 24 setup, then run:

```sh
npm run setup:local
npm run build
npx wrangler d1 migrations apply side-a --local --persist-to .wrangler/resonance-lab
npx wrangler dev --ip 127.0.0.1 --port 8793 --persist-to .wrangler/resonance-lab --var BETTER_AUTH_URL:http://127.0.0.1:8793 --var LOCAL_PASSWORD_AUTH:true
```

The next coverage priority is independently licensed Hindi and Nepali podcast catalogs. The current controls support both languages, but the initial snapshot contains no verified Hindi or Nepali language matches. HPR language remains unknown where episode-level evidence is absent.
