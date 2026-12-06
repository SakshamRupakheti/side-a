# SECURITY

For every change, consider authentication, owner-scoped authorization, public/private boundaries, external requests, dependency security, bounded resource consumption and recoverability. Keep private data and credentials out of logs, fixtures and Git.

Changes to authentication, private storage, imports, publication, provider fetches or recovery require focused security regression tests covering the affected boundary. Preserve existing passing tests. Routine UI changes need proportionate checks, without repeating the full historical audit.

Before release, verify the exact candidate, pending migrations, encrypted backup recovery, post-snapshot reconciliation, session invalidation and hosted headers. A local restore stays offline until reconciliation and operator acceptance succeed. Production backup capture requires explicit, valid operator authorization. Production writes, deployment, schedule activation and restoration require separate approval.

Use synthetic accounts and disposable local databases during development. Record tested results and operational gaps honestly. Keep security changes reviewable and within the existing free infrastructure budget.

