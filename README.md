# suni.

**Keep what you heard.** suni. is a free, open-source listening diary for podcasts, audiobooks and documentaries. Save a link, write down what stayed with you, and choose whether to share a listening postcard.

Try the [public beta](https://suni.ngo-social-studio.workers.dev/) or explore the code below. Your diary starts empty. Imported activity stays private, and a watch or stream is never treated as proof that you finished an episode.

## What works

- Regional Apple Podcasts charts in **Trending** with category filtering and private saves. See the [discovery architecture](docs/architecture.md#regional-podcast-discovery).
- A personal collection with a swipeable cover deck, private Liner Notes, reflections and timestamped favorite moments.
- Spotify and YouTube history import from supported local ZIP, JSON, HTML and CSV exports. The browser reads raw files locally and sends selected normalized episodes only after review.
- Automatic YouTube artwork, bounded Spotify and approved-publisher metadata lookup, and a resumable **Restore missing covers** action.
- Public postcards, Discover and Following feeds, listener search, likes, bookmarks, follows and blocks. Public sharing requires explicit choices.
- A Listening Wall with opt-in ranking, badges and Fresh Voices. Account export and deletion are available in profile settings.

Google sign-in works on the hosted beta. Other OAuth buttons appear only when their credentials are configured. The site runs on Cloudflare Workers and D1; the local setup uses a separate database and local password accounts.

## Run locally

Use Node.js 24.14 or later in the 24.x line and npm:

```sh
npm ci
npm run setup:local
npm run db:local
npm run dev
```

Open http://127.0.0.1:8787, select **Sign in** → **Create a new diary**, and choose a username. The setup script writes a fresh secret to ignored `.dev.vars`. Local data stays under ignored `.wrangler/state`. Rebuild with `npm run build` after changing client files.

Run `npm run check` for typecheck, lint, build and tests, then `npm run worker:check` for a Worker dry run. The [swipe lab](http://127.0.0.1:8787/swipe-lab) lets contributors tune gesture physics without changing saved settings.

## Contribute

Bug reports, accessibility findings, provider fixture cases, documentation fixes and focused pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and review expectations, and [SECURITY.md](SECURITY.md) for private vulnerability reporting. A good first issue includes steps to reproduce, expected behavior and the browser or export format involved. Never attach your real listening-history export or credentials to a public issue.

The [architecture](docs/architecture.md), [history import design](docs/history-import.md), [local playback guide](docs/unified-playback.md), [Resonance recommendations](docs/resonance.md), [deployment runbook](docs/deployment.md) and [cost guardrails](docs/cost-guardrails.md) explain the current code and operations. Deployment requires your own Cloudflare account, D1 database and OAuth client; the repository contains no production secrets.

## License and media

Application code and original suni. visuals are licensed under [MIT](LICENSE). Bundled fonts have their own [license notices](public/licenses). Podcast names, episode metadata and provider cover images belong to their respective owners and are used as references to the original sources. Do not include someone else's private history, tokens or copyrighted episode media in contributions.
