# Contributing to suni.

Thanks for helping people keep what they heard. Small, focused changes are easiest to review.

1. Open an issue for a bug or proposed change, or comment on an existing one. For a bug, include reproduction steps, expected and actual behavior, relevant browser and source format. Remove personal listening data and account details.
2. Create a branch from `main`. Run `npm ci`, `npm run setup:local`, `npm run db:local` and `npm run dev`. The local database and secrets stay in ignored files.
3. Preserve private-by-default behavior, explicit sharing controls, source URL validation, and the existing carousel motion. Use synthetic fixtures for importer and social tests.
4. Run `npm run check` and `npm run worker:check`. Include the results and a short before/after description in your pull request. Test responsive UI changes on a narrow and wide viewport.
5. For schema changes, add an ordered, additive migration and a restore or preservation test. Never reset or write to the project's production D1 database.

Please keep dependencies small and compatible with Cloudflare Workers Free and D1 Free. Do not commit `.dev.vars`, OAuth credentials, exported history, local D1 state, session cookies or private screenshots.

By submitting a contribution, you agree that your contribution may be distributed under this repository's MIT license.

